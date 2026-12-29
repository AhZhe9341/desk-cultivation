import type { DisguiseSkinId, HudPreferences } from "../shared/bridge-contracts";
import { parseHudPreferencesPatch } from "../shared/bridge-contracts";

export const MIN_HUD_OPACITY = 0.35;
export const MAX_HUD_OPACITY = 1;
export const MIN_SFX_VOLUME = 0;
export const MAX_SFX_VOLUME = 1;
export const DEFAULT_BOSS_SHORTCUT = "CommandOrControl+Alt+H";

export const DISGUISE_SKINS: readonly {
  readonly id: DisguiseSkinId;
  readonly label: string;
}[] = [
  { id: "monitor", label: "监控条" },
  { id: "ide", label: "IDE 状态栏" },
  { id: "terminal", label: "终端日志" },
];

/** Workplace-safe defaults: muted on cold start, high-contrast capsule, fullscreen auto-hide on. */
export const DEFAULT_HUD_PREFERENCES: HudPreferences = {
  isMuted: true,
  sfxKeyEventsOnly: false,
  volume: 0.15,
  opacity: 0.95,
  isDisguised: false,
  disguiseSkin: "monitor",
  isClickThroughLocked: false,
  autoHideFullscreen: true,
  bossShortcut: DEFAULT_BOSS_SHORTCUT,
  hudPosition: null,
};

function clamp(value: number, min: number, max: number): number {
  if (!Number.isFinite(value)) {
    return min;
  }
  return Math.min(max, Math.max(min, value));
}

function roundTwoDecimals(value: number): number {
  return Math.round(value * 100) / 100;
}

/** Merge a validated preference patch onto `current`, enforcing safe numeric/string bounds. */
export function mergeHudPreferences(
  current: HudPreferences,
  patch: Partial<HudPreferences>,
): HudPreferences {
  const nextShortcut =
    patch.bossShortcut !== undefined && patch.bossShortcut.trim().length > 0
      ? patch.bossShortcut.trim()
      : current.bossShortcut;

  return {
    isMuted: patch.isMuted ?? current.isMuted,
    sfxKeyEventsOnly: patch.sfxKeyEventsOnly ?? current.sfxKeyEventsOnly,
    volume:
      patch.volume !== undefined
        ? roundTwoDecimals(clamp(patch.volume, MIN_SFX_VOLUME, MAX_SFX_VOLUME))
        : current.volume,
    opacity:
      patch.opacity !== undefined
        ? roundTwoDecimals(clamp(patch.opacity, MIN_HUD_OPACITY, MAX_HUD_OPACITY))
        : current.opacity,
    isDisguised: patch.isDisguised ?? current.isDisguised,
    disguiseSkin: patch.disguiseSkin ?? current.disguiseSkin,
    isClickThroughLocked: patch.isClickThroughLocked ?? current.isClickThroughLocked,
    autoHideFullscreen: patch.autoHideFullscreen ?? current.autoHideFullscreen,
    bossShortcut: nextShortcut,
    hudPosition: patch.hudPosition !== undefined ? patch.hudPosition : current.hudPosition,
  };
}

/** Parse persisted preferences from untrusted storage, filling missing keys with defaults. */
export function sanitizeHudPreferences(raw: unknown): HudPreferences {
  const patch = parseHudPreferencesPatch(raw);
  if (patch === null) {
    return DEFAULT_HUD_PREFERENCES;
  }
  return mergeHudPreferences(DEFAULT_HUD_PREFERENCES, patch);
}

/** Cycle disguise mode smoothly from tray menu: cultivator -> monitor -> ide -> terminal -> off. */
export function getNextDisguiseCyclePatch(current: HudPreferences): Partial<HudPreferences> {
  if (!current.isDisguised) {
    return { isDisguised: true, disguiseSkin: "monitor" };
  }
  if (current.disguiseSkin === "monitor") {
    return { isDisguised: true, disguiseSkin: "ide" };
  }
  if (current.disguiseSkin === "ide") {
    return { isDisguised: true, disguiseSkin: "terminal" };
  }
  return { isDisguised: false, disguiseSkin: "monitor" };
}
