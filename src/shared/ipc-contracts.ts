import type { EngineResult, PulseBatch } from "../core/types";
import { validatePulseBatch } from "../core/validation";

export const EVENT_INPUT_PULSE_BATCH = "input-pulse://batch" as const;
export const EVENT_INPUT_PULSE_STATUS = "input-pulse://status" as const;
export const EVENT_OVERLAY_VISIBILITY = "overlay://visibility" as const;
export const EVENT_OVERLAY_PANEL_VISIBILITY = "overlay://panel-visibility" as const;
export const EVENT_OVERLAY_CYCLE_DISGUISE = "overlay://cycle-disguise" as const;
export const EVENT_OVERLAY_POSITION_CHANGED = "overlay://position-changed" as const;
export const EVENT_OVERLAY_REQUEST_QUIT = "overlay://request-quit" as const;

export const CMD_GET_LISTENER_STATUS = "get_listener_status" as const;
export const CMD_SET_LISTENER_PAUSED = "set_listener_paused" as const;
export const CMD_REQUEST_INPUT_PERMISSION = "request_input_permission" as const;
export const CMD_SET_HUD_HITBOXES = "set_hud_hitboxes" as const;
export const CMD_SET_CLICK_THROUGH_LOCKED = "set_click_through_locked" as const;
export const CMD_SET_AUTO_HIDE_FULLSCREEN = "set_auto_hide_fullscreen" as const;
export const CMD_GET_OVERLAY_STATUS = "get_overlay_status" as const;
export const CMD_RESET_HUD_POSITION = "reset_hud_position" as const;
export const CMD_RESTORE_HUD_POSITION = "restore_hud_position" as const;
export const CMD_OPEN_RELEASE_URL = "open_release_url" as const;
export const CMD_UPDATE_BOSS_SHORTCUT = "update_boss_shortcut" as const;
export const CMD_TOGGLE_CAVE_PANEL = "toggle_cave_panel" as const;
export const CMD_QUIT_APP = "quit_app" as const;

/** Read-only pulse batch emitted by Rust `input-pulse`; structurally identical to `PulseBatch`. */
export type CounterBatch = PulseBatch;

export type ListenerState = "ACTIVE" | "PERMISSION_REQUIRED" | "DEGRADED" | "PAUSED";
export type ListenerPlatform = "windows" | "macos" | "linux" | "unknown";

export interface ListenerStatus {
  readonly state: ListenerState;
  readonly platform: ListenerPlatform;
  readonly reason?: string;
}

export interface LogicalRect {
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
}

export interface HudPosition {
  readonly x: number;
  readonly y: number;
}

export interface PanelVisibility {
  readonly visible: boolean;
}

export interface OverlayVisibility {
  readonly visible: boolean;
  readonly bossHidden: boolean;
  readonly fullscreenHidden: boolean;
}

export interface OverlayStatus extends OverlayVisibility {
  readonly autoHideFullscreen: boolean;
  readonly clickThroughLocked: boolean;
  readonly bossShortcut: string;
}

const VALID_LISTENER_STATES: ReadonlySet<string> = new Set<string>([
  "ACTIVE",
  "PERMISSION_REQUIRED",
  "DEGRADED",
  "PAUSED",
]);

const VALID_PLATFORMS: ReadonlySet<string> = new Set<string>([
  "windows",
  "macos",
  "linux",
  "unknown",
]);

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

/** Validate and strip any untrusted IPC counter batch down to the strict 5-field allowlist. */
export function parseCounterBatch(raw: unknown): EngineResult<CounterBatch> {
  return validatePulseBatch(raw);
}

/** Validate an untrusted IPC `ListenerStatus` payload, stripping unexpected fields. */
export function parseListenerStatus(raw: unknown): ListenerStatus | null {
  if (!isRecord(raw)) {
    return null;
  }
  const { state, platform, reason } = raw;
  if (
    typeof state !== "string" ||
    !VALID_LISTENER_STATES.has(state) ||
    typeof platform !== "string" ||
    !VALID_PLATFORMS.has(platform)
  ) {
    return null;
  }
  if (reason !== undefined && typeof reason !== "string") {
    return null;
  }
  if (reason !== undefined) {
    return {
      state: state as ListenerState,
      platform: platform as ListenerPlatform,
      reason,
    };
  }
  return {
    state: state as ListenerState,
    platform: platform as ListenerPlatform,
  };
}

/** Validate an untrusted IPC `OverlayVisibility` payload. */
export function parseOverlayVisibility(raw: unknown): OverlayVisibility | null {
  if (!isRecord(raw)) {
    return null;
  }
  const { visible, bossHidden, fullscreenHidden } = raw;
  if (
    typeof visible !== "boolean" ||
    typeof bossHidden !== "boolean" ||
    typeof fullscreenHidden !== "boolean"
  ) {
    return null;
  }
  return { visible, bossHidden, fullscreenHidden };
}

/** Validate an untrusted IPC `PanelVisibility` payload. */
export function parsePanelVisibility(raw: unknown): PanelVisibility | null {
  if (!isRecord(raw) || typeof raw.visible !== "boolean") {
    return null;
  }
  return { visible: raw.visible };
}

/** Validate an untrusted IPC `HudPosition | null` payload emitted after drag settle or reset. */
export function parseHudPositionPayload(
  raw: unknown,
): { readonly valid: true; readonly position: HudPosition | null } | { readonly valid: false } {
  if (raw === null) {
    return { valid: true, position: null };
  }
  if (!isRecord(raw)) {
    return { valid: false };
  }
  const { x, y } = raw;
  if (
    typeof x !== "number" ||
    !Number.isSafeInteger(x) ||
    typeof y !== "number" ||
    !Number.isSafeInteger(y)
  ) {
    return { valid: false };
  }
  return { valid: true, position: { x, y } };
}
