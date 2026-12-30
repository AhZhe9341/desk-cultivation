import { invoke } from "@tauri-apps/api/core";
import { emitTo, listen } from "@tauri-apps/api/event";
import {
  disable as disableAutostart,
  enable as enableAutostart,
  isEnabled as isAutostartEnabled,
} from "@tauri-apps/plugin-autostart";
import type {
  AppSnapshot,
  PanelCommand,
  PanelCommandAck,
  PanelCommandEnvelope,
} from "../shared/bridge-contracts";
import {
  EVENT_HUD_SNAPSHOT,
  EVENT_PANEL_ACK,
  EVENT_PANEL_COMMAND,
  parsePanelCommandAck,
  WINDOW_FLOAT_HUD,
} from "../shared/bridge-contracts";
import type { ListenerStatus } from "../shared/ipc-contracts";
import {
  CMD_OPEN_RELEASE_URL,
  CMD_REQUEST_INPUT_PERMISSION,
  CMD_RESET_HUD_POSITION,
  CMD_SET_LISTENER_PAUSED,
  CMD_TOGGLE_CAVE_PANEL,
  CMD_UPDATE_BOSS_SHORTCUT,
  parseListenerStatus,
} from "../shared/ipc-contracts";

const BROWSER_BRIDGE_CHANNEL = "desk-cultivation-bridge";
const COMMAND_TIMEOUT_MS = 4000;

export function isTauriRuntime(): boolean {
  return "__TAURI_INTERNALS__" in globalThis;
}

export type ShortcutUpdateOutcome =
  { readonly ok: true; readonly shortcut: string } | { readonly ok: false; readonly error: string };

export interface PanelBridgeClient {
  readonly start: () => Promise<void>;
  readonly dispose: () => void;
  readonly sendCommand: (command: PanelCommand) => Promise<PanelCommandAck>;
  readonly hidePanel: () => Promise<void>;
  readonly resetHudPosition: () => Promise<void>;
  readonly requestInputPermission: () => Promise<ListenerStatus | null>;
  readonly setListenerPaused: (paused: boolean) => Promise<ListenerStatus | null>;
  readonly updateBossShortcut: (shortcut: string) => Promise<ShortcutUpdateOutcome>;
  readonly getAutostartEnabled: () => Promise<boolean | null>;
  readonly setAutostartEnabled: (enabled: boolean) => Promise<boolean>;
  readonly openReleaseUrl: (url: string) => Promise<boolean>;
}

export function createPanelBridge(onSnapshot: (snapshot: AppSnapshot) => void): PanelBridgeClient {
  const tauri = isTauriRuntime();
  let reqSeq = 0;
  const pending = new Map<string, (ack: PanelCommandAck) => void>();
  const cleanups: Array<() => void> = [];
  let browserChannel: BroadcastChannel | null = null;

  const resolveAck = (raw: unknown) => {
    const parsed = parsePanelCommandAck(raw);
    if (parsed === null) return;
    const resolver = pending.get(parsed.requestId);
    if (resolver !== undefined) {
      pending.delete(parsed.requestId);
      resolver(parsed);
    }
  };

  const sendCommand = async (command: PanelCommand): Promise<PanelCommandAck> => {
    reqSeq += 1;
    const requestId = `panel-${Date.now()}-${reqSeq}`;
    const envelope: PanelCommandEnvelope = { requestId, command };

    const ackPromise = new Promise<PanelCommandAck>((resolve) => {
      const timer = globalThis.setTimeout(() => {
        if (pending.has(requestId)) {
          pending.delete(requestId);
          resolve({
            requestId,
            ok: false,
            error: { code: "INVALID_ACTION", message: "等待主浮窗响应超时" },
          });
        }
      }, COMMAND_TIMEOUT_MS);

      pending.set(requestId, (ack) => {
        globalThis.clearTimeout(timer);
        resolve(ack);
      });
    });

    if (tauri) {
      try {
        await emitTo(WINDOW_FLOAT_HUD, EVENT_PANEL_COMMAND, envelope);
      } catch (err) {
        pending.delete(requestId);
        return {
          requestId,
          ok: false,
          error: {
            code: "INVALID_ACTION",
            message: err instanceof Error ? err.message : String(err),
          },
        };
      }
    } else if (browserChannel !== null) {
      browserChannel.postMessage({ type: EVENT_PANEL_COMMAND, payload: envelope });
    } else {
      pending.delete(requestId);
      return {
        requestId,
        ok: false,
        error: { code: "INVALID_ACTION", message: "未连接到主浮窗通信通道" },
      };
    }

    return ackPromise;
  };

  const requestSnapshot = () => {
    void sendCommand({ type: "REQUEST_SNAPSHOT" });
  };

  const start = async () => {
    if (tauri) {
      const unlistenSnap = await listen<AppSnapshot>(EVENT_HUD_SNAPSHOT, (ev) => {
        if (ev.payload !== null && typeof ev.payload === "object") {
          onSnapshot(ev.payload);
        }
      });
      cleanups.push(unlistenSnap);

      const unlistenAck = await listen<unknown>(EVENT_PANEL_ACK, (ev) => {
        resolveAck(ev.payload);
      });
      cleanups.push(unlistenAck);
    } else if (typeof BroadcastChannel !== "undefined") {
      browserChannel = new BroadcastChannel(BROWSER_BRIDGE_CHANNEL);
      const onMsg = (ev: MessageEvent) => {
        const data = ev.data as { readonly type?: unknown; readonly payload?: unknown } | null;
        if (data?.type === EVENT_HUD_SNAPSHOT && data.payload !== null) {
          onSnapshot(data.payload as AppSnapshot);
        } else if (data?.type === EVENT_PANEL_ACK) {
          resolveAck(data.payload);
        }
      };
      browserChannel.addEventListener("message", onMsg);
      cleanups.push(() => browserChannel?.removeEventListener("message", onMsg));
    }

    const onFocus = () => requestSnapshot();
    const onVisibility = () => {
      if (typeof document !== "undefined" && document.visibilityState === "visible") {
        requestSnapshot();
      }
    };
    globalThis.addEventListener("focus", onFocus);
    if (typeof document !== "undefined") {
      document.addEventListener("visibilitychange", onVisibility);
    }
    cleanups.push(() => {
      globalThis.removeEventListener("focus", onFocus);
      if (typeof document !== "undefined") {
        document.removeEventListener("visibilitychange", onVisibility);
      }
    });

    requestSnapshot();
  };

  const dispose = () => {
    for (const fn of cleanups) {
      fn();
    }
    cleanups.length = 0;
    pending.clear();
    browserChannel?.close();
    browserChannel = null;
  };

  const hidePanel = async () => {
    if (!tauri) {
      if (typeof globalThis.close === "function") {
        globalThis.close();
      }
      return;
    }
    await invoke(CMD_TOGGLE_CAVE_PANEL, { show: false }).catch(() => undefined);
  };

  const resetHudPosition = async () => {
    if (!tauri) return;
    await invoke(CMD_RESET_HUD_POSITION).catch(() => undefined);
  };

  const requestInputPermission = async (): Promise<ListenerStatus | null> => {
    if (!tauri) return null;
    try {
      const raw = await invoke<unknown>(CMD_REQUEST_INPUT_PERMISSION);
      return parseListenerStatus(raw);
    } catch {
      return null;
    }
  };

  const setListenerPaused = async (paused: boolean): Promise<ListenerStatus | null> => {
    if (!tauri) return null;
    try {
      const raw = await invoke<unknown>(CMD_SET_LISTENER_PAUSED, { paused });
      return parseListenerStatus(raw);
    } catch {
      return null;
    }
  };

  const updateBossShortcut = async (shortcut: string): Promise<ShortcutUpdateOutcome> => {
    if (!tauri) {
      return { ok: true, shortcut };
    }
    try {
      const applied = await invoke<string>(CMD_UPDATE_BOSS_SHORTCUT, { shortcut });
      return { ok: true, shortcut: applied };
    } catch (err) {
      return { ok: false, error: err instanceof Error ? err.message : String(err) };
    }
  };

  const getAutostartEnabled = async (): Promise<boolean | null> => {
    if (!tauri) return null;
    try {
      return await isAutostartEnabled();
    } catch {
      return null;
    }
  };

  const setAutostartEnabled = async (enabled: boolean): Promise<boolean> => {
    if (!tauri) return false;
    try {
      if (enabled) {
        await enableAutostart();
      } else {
        await disableAutostart();
      }
      return await isAutostartEnabled();
    } catch {
      return false;
    }
  };

  const openReleaseUrl = async (url: string): Promise<boolean> => {
    if (!tauri) {
      if (typeof globalThis.open === "function") {
        globalThis.open(url, "_blank", "noopener,noreferrer");
        return true;
      }
      return false;
    }
    try {
      await invoke(CMD_OPEN_RELEASE_URL, { url });
      return true;
    } catch {
      return false;
    }
  };

  return {
    start,
    dispose,
    sendCommand,
    hidePanel,
    resetHudPosition,
    requestInputPermission,
    setListenerPaused,
    updateBossShortcut,
    getAutostartEnabled,
    setAutostartEnabled,
    openReleaseUrl,
  };
}
