import { invoke } from "@tauri-apps/api/core";
import { emitTo, listen } from "@tauri-apps/api/event";
import { load as loadTauriStore } from "@tauri-apps/plugin-store";
import { createSaveEnvelope, parseSaveEnvelope } from "../core/validation";
import type {
  AppSnapshot,
  HudPreferences,
  PanelCommandAck,
  PanelCommandEnvelope,
} from "../shared/bridge-contracts";
import {
  EVENT_HUD_SNAPSHOT,
  EVENT_PANEL_ACK,
  EVENT_PANEL_COMMAND,
  parsePanelCommandEnvelope,
  WINDOW_CAVE_PANEL,
} from "../shared/bridge-contracts";
import type { LogicalRect, PanelVisibility } from "../shared/ipc-contracts";
import {
  CMD_GET_LISTENER_STATUS,
  CMD_QUIT_APP,
  CMD_RESTORE_HUD_POSITION,
  CMD_SET_AUTO_HIDE_FULLSCREEN,
  CMD_SET_CLICK_THROUGH_LOCKED,
  CMD_SET_HUD_HITBOXES,
  CMD_TOGGLE_CAVE_PANEL,
  CMD_UPDATE_BOSS_SHORTCUT,
  EVENT_INPUT_PULSE_BATCH,
  EVENT_INPUT_PULSE_STATUS,
  EVENT_OVERLAY_CYCLE_DISGUISE,
  EVENT_OVERLAY_PANEL_VISIBILITY,
  EVENT_OVERLAY_POSITION_CHANGED,
  EVENT_OVERLAY_REQUEST_QUIT,
  EVENT_OVERLAY_VISIBILITY,
  parseHudPositionPayload,
  parseListenerStatus,
  parseOverlayVisibility,
  parsePanelVisibility,
} from "../shared/ipc-contracts";
import { DEFAULT_BOSS_SHORTCUT, getNextDisguiseCyclePatch } from "./preferences";
import type { HudRuntimeCallbacks } from "./runtime";
import { HudRuntime } from "./runtime";
import type { KeyValueStore, SaveEnvelopeCodec } from "./save-adapter";
import { createBrowserStorageKeyValueStore, ManagedSaveRepository } from "./save-adapter";

export const SAVE_STORE_FILENAME = "save.json";
export const BROWSER_BRIDGE_CHANNEL = "desk-cultivation-bridge";

export function isTauriRuntime(): boolean {
  return "__TAURI_INTERNALS__" in globalThis;
}

export function createCoreSaveCodec(): SaveEnvelopeCodec {
  return {
    encode: (state, savedAtMs) => createSaveEnvelope(state, savedAtMs),
    decode: (raw) => parseSaveEnvelope(raw),
  };
}

/** Lazy `@tauri-apps/plugin-store` adapter (`autoSave: false` for manual debounced writes). */
export function createTauriKeyValueStore(filename: string = SAVE_STORE_FILENAME): KeyValueStore {
  let storePromise: ReturnType<typeof loadTauriStore> | null = null;
  const getStore = () => {
    if (storePromise === null) {
      storePromise = loadTauriStore(filename, { autoSave: false, defaults: {} });
    }
    return storePromise;
  };

  return {
    async get<T>(key: string): Promise<T | undefined> {
      const store = await getStore();
      return store.get<T>(key);
    },
    async set(key: string, value: unknown): Promise<void> {
      const store = await getStore();
      await store.set(key, value);
    },
    async save(): Promise<void> {
      const store = await getStore();
      await store.save();
    },
  };
}

export interface HudHostHandle {
  readonly runtime: HudRuntime;
  readonly start: () => Promise<AppSnapshot>;
  readonly dispose: () => void;
  readonly reportHitboxes: (rects: readonly LogicalRect[]) => void;
  readonly togglePanel: () => Promise<void>;
  readonly updatePreferences: (patch: Partial<HudPreferences>) => Promise<void>;
}

async function syncNativePreferences(
  prev: HudPreferences | null,
  next: HudPreferences,
): Promise<void> {
  if (!isTauriRuntime()) {
    return;
  }
  if (prev === null || prev.isClickThroughLocked !== next.isClickThroughLocked) {
    await invoke(CMD_SET_CLICK_THROUGH_LOCKED, { locked: next.isClickThroughLocked }).catch(
      () => undefined,
    );
  }
  if (prev === null || prev.autoHideFullscreen !== next.autoHideFullscreen) {
    await invoke(CMD_SET_AUTO_HIDE_FULLSCREEN, { enabled: next.autoHideFullscreen }).catch(
      () => undefined,
    );
  }
  const shouldSyncShortcut =
    prev === null
      ? next.bossShortcut !== DEFAULT_BOSS_SHORTCUT
      : prev.bossShortcut !== next.bossShortcut;
  if (shouldSyncShortcut) {
    await invoke(CMD_UPDATE_BOSS_SHORTCUT, { shortcut: next.bossShortcut }).catch(() => undefined);
  }
}

export function createHudHost(callbacks: HudRuntimeCallbacks): HudHostHandle {
  const tauri = isTauriRuntime();
  const codec = createCoreSaveCodec();
  const store = tauri ? createTauriKeyValueStore() : createBrowserStorageKeyValueStore();
  const persistence = new ManagedSaveRepository({ store, codec, nowMs: () => Date.now() });

  let browserChannel: BroadcastChannel | null = null;
  if (!tauri && typeof BroadcastChannel !== "undefined") {
    browserChannel = new BroadcastChannel(BROWSER_BRIDGE_CHANNEL);
  }

  const emitSnapshot = (snapshot: AppSnapshot) => {
    if (tauri) {
      void emitTo(WINDOW_CAVE_PANEL, EVENT_HUD_SNAPSHOT, snapshot).catch(() => undefined);
    } else if (browserChannel !== null) {
      browserChannel.postMessage({ type: EVENT_HUD_SNAPSHOT, payload: snapshot });
    }
    callbacks.onEmitSnapshotToPanel?.(snapshot);
  };

  const emitAck = (ack: PanelCommandAck) => {
    if (tauri) {
      void emitTo(WINDOW_CAVE_PANEL, EVENT_PANEL_ACK, ack).catch(() => undefined);
    } else if (browserChannel !== null) {
      browserChannel.postMessage({ type: EVENT_PANEL_ACK, payload: ack });
    }
    callbacks.onEmitAckToPanel?.(ack);
  };

  const runtime = new HudRuntime({
    persistence,
    codec,
    nowMs: () => Date.now(),
    initialListenerStatus: tauri
      ? { state: "DEGRADED", platform: "windows", reason: "connecting to input-pulse" }
      : { state: "ACTIVE", platform: "unknown", reason: "browser preview mode" },
    callbacks: {
      ...(callbacks.onLocalStateChange !== undefined
        ? { onLocalStateChange: callbacks.onLocalStateChange }
        : {}),
      onEmitSnapshotToPanel: emitSnapshot,
      onEmitAckToPanel: emitAck,
    },
  });

  const cleanups: Array<() => void> = [];
  let reqSeq = 0;

  const processPanelCommand = async (envelope: PanelCommandEnvelope) => {
    const beforePrefs = runtime.getSnapshot().preferences;
    const ack = await runtime.handlePanelCommand(envelope);
    if (ack.ok && envelope.command.type === "UPDATE_PREFERENCES") {
      await syncNativePreferences(beforePrefs, runtime.getSnapshot().preferences);
    }
  };

  const start = async (): Promise<AppSnapshot> => {
    const initialSnap = await runtime.bootstrap();
    await syncNativePreferences(null, initialSnap.preferences);

    if (tauri) {
      if (initialSnap.preferences.hudPosition !== null) {
        const { x, y } = initialSnap.preferences.hudPosition;
        await invoke(CMD_RESTORE_HUD_POSITION, { x, y }).catch(() => undefined);
      }

      void invoke<unknown>(CMD_GET_LISTENER_STATUS)
        .then((raw) => {
          const parsed = parseListenerStatus(raw);
          if (parsed !== null) runtime.onListenerStatusChanged(parsed);
        })
        .catch(() => undefined);

      const unlistenBatch = await listen<unknown>(EVENT_INPUT_PULSE_BATCH, (ev) => {
        runtime.onPulseBatch(ev.payload);
      });
      cleanups.push(unlistenBatch);

      const unlistenStatus = await listen<unknown>(EVENT_INPUT_PULSE_STATUS, (ev) => {
        const parsed = parseListenerStatus(ev.payload);
        if (parsed !== null) runtime.onListenerStatusChanged(parsed);
      });
      cleanups.push(unlistenStatus);

      const unlistenVis = await listen<unknown>(EVENT_OVERLAY_VISIBILITY, (ev) => {
        const parsed = parseOverlayVisibility(ev.payload);
        if (parsed !== null) runtime.onOverlayVisibilityChanged(parsed);
      });
      cleanups.push(unlistenVis);

      const unlistenPanelVis = await listen<unknown>(EVENT_OVERLAY_PANEL_VISIBILITY, (ev) => {
        const parsed = parsePanelVisibility(ev.payload);
        if (parsed !== null) runtime.setPanelOpen(parsed.visible);
      });
      cleanups.push(unlistenPanelVis);

      const unlistenCycleDisguise = await listen<unknown>(EVENT_OVERLAY_CYCLE_DISGUISE, () => {
        const nextPatch = getNextDisguiseCyclePatch(runtime.getSnapshot().preferences);
        reqSeq += 1;
        void processPanelCommand({
          requestId: `tray-disguise-${reqSeq}`,
          command: { type: "UPDATE_PREFERENCES", patch: nextPatch },
        });
      });
      cleanups.push(unlistenCycleDisguise);

      const unlistenPosition = await listen<unknown>(EVENT_OVERLAY_POSITION_CHANGED, (ev) => {
        const parsed = parseHudPositionPayload(ev.payload);
        if (!parsed.valid) return;
        const current = runtime.getSnapshot().preferences.hudPosition;
        const unchanged =
          (current === null && parsed.position === null) ||
          (current !== null &&
            parsed.position !== null &&
            current.x === parsed.position.x &&
            current.y === parsed.position.y);
        if (unchanged) return;
        reqSeq += 1;
        void processPanelCommand({
          requestId: `hud-pos-${reqSeq}`,
          command: { type: "UPDATE_PREFERENCES", patch: { hudPosition: parsed.position } },
        });
      });
      cleanups.push(unlistenPosition);

      const unlistenQuit = await listen<unknown>(EVENT_OVERLAY_REQUEST_QUIT, () => {
        void (async () => {
          await runtime.flushSave();
          await invoke(CMD_QUIT_APP).catch(() => undefined);
        })();
      });
      cleanups.push(unlistenQuit);

      const unlistenCmd = await listen<unknown>(EVENT_PANEL_COMMAND, (ev) => {
        const parsed = parsePanelCommandEnvelope(ev.payload);
        if (parsed !== null) {
          void processPanelCommand(parsed);
        }
      });
      cleanups.push(unlistenCmd);
    } else {
      // Browser preview mode: sync via BroadcastChannel & read-only page pulses.
      if (browserChannel !== null) {
        const onMsg = (ev: MessageEvent) => {
          const data = ev.data as { readonly type?: unknown; readonly payload?: unknown } | null;
          if (data?.type === EVENT_PANEL_COMMAND) {
            const parsed = parsePanelCommandEnvelope(data.payload);
            if (parsed !== null) {
              void processPanelCommand(parsed);
            }
          }
        };
        browserChannel.addEventListener("message", onMsg);
        cleanups.push(() => browserChannel?.removeEventListener("message", onMsg));
      }

      let mockBatchId = 0;
      const emitMock = (keys: number, clicks: number, scrolls: number) => {
        mockBatchId += 1;
        runtime.onPulseBatch({
          batchId: mockBatchId,
          timestampMs: Date.now(),
          keys,
          clicks,
          scrolls,
        });
      };
      // Strictly discard key identity / coordinates even in browser preview mode.
      const onKeyDown = () => emitMock(1, 0, 0);
      const onMouseDown = () => emitMock(0, 1, 0);
      const onWheel = () => emitMock(0, 0, 1);

      globalThis.addEventListener("keydown", onKeyDown);
      globalThis.addEventListener("mousedown", onMouseDown);
      globalThis.addEventListener("wheel", onWheel, { passive: true });
      cleanups.push(() => {
        globalThis.removeEventListener("keydown", onKeyDown);
        globalThis.removeEventListener("mousedown", onMouseDown);
        globalThis.removeEventListener("wheel", onWheel);
      });
    }

    const tickId = globalThis.setInterval(() => {
      runtime.onTick(Date.now());
    }, 1000);
    cleanups.push(() => globalThis.clearInterval(tickId));

    const flushOnExit = () => {
      void runtime.flushSave();
    };
    globalThis.addEventListener("beforeunload", flushOnExit);
    globalThis.addEventListener("pagehide", flushOnExit);
    cleanups.push(() => {
      globalThis.removeEventListener("beforeunload", flushOnExit);
      globalThis.removeEventListener("pagehide", flushOnExit);
    });

    return runtime.getSnapshot();
  };

  const dispose = () => {
    void runtime.flushSave();
    for (const fn of cleanups) {
      fn();
    }
    cleanups.length = 0;
    browserChannel?.close();
    browserChannel = null;
  };

  const reportHitboxes = (rects: readonly LogicalRect[]) => {
    if (!tauri) return;
    void invoke(CMD_SET_HUD_HITBOXES, { rects }).catch(() => undefined);
  };

  const togglePanel = async () => {
    if (!tauri) {
      runtime.setPanelOpen(true);
      if (typeof globalThis.open === "function") {
        globalThis.open("/panel.html", "desk-cultivation-panel", "width=380,height=300");
      }
      return;
    }
    try {
      const res = await invoke<PanelVisibility>(CMD_TOGGLE_CAVE_PANEL, { show: null });
      runtime.setPanelOpen(res.visible);
    } catch {
      // Ignore transient window visibility errors.
    }
  };

  const updatePreferences = async (patch: Partial<HudPreferences>) => {
    reqSeq += 1;
    await processPanelCommand({
      requestId: `hud-pref-${reqSeq}`,
      command: { type: "UPDATE_PREFERENCES", patch },
    });
  };

  return {
    runtime,
    start,
    dispose,
    reportHitboxes,
    togglePanel,
    updatePreferences,
  };
}
