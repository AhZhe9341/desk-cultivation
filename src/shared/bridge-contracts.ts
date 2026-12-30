import { ACHIEVEMENT_IDS, DAO_TALENT_IDS, SHOP_ITEM_IDS } from "../core/constants";
import type {
  AchievementId,
  ArtifactId,
  ArtifactSlot,
  DaoTalentId,
  EncounterChoice,
  EngineAction,
  EngineError,
  GameState,
  ShopItemId,
} from "../core/types";
import type { HudPosition, ListenerStatus } from "./ipc-contracts";

export const WINDOW_FLOAT_HUD = "float-hud" as const;
export const WINDOW_CAVE_PANEL = "cave-panel" as const;

export const EVENT_HUD_SNAPSHOT = "hud://snapshot" as const;
export const EVENT_PANEL_COMMAND = "panel://command" as const;
export const EVENT_PANEL_ACK = "panel://ack" as const;

export type DisguiseSkinId = "monitor" | "ide" | "terminal";

export interface HudPreferences {
  readonly isMuted: boolean;
  readonly sfxKeyEventsOnly: boolean;
  readonly volume: number;
  readonly opacity: number;
  readonly isDisguised: boolean;
  readonly disguiseSkin: DisguiseSkinId;
  readonly isClickThroughLocked: boolean;
  readonly autoHideFullscreen: boolean;
  readonly bossShortcut: string;
  readonly hudPosition: HudPosition | null;
}

/** Read-only projection pushed from `float-hud` (SSOT) to `cave-panel`. */
export interface AppSnapshot {
  readonly revision: number;
  readonly game: GameState;
  readonly listenerStatus: ListenerStatus;
  readonly preferences: HudPreferences;
  readonly isBossHidden: boolean;
  readonly lastSaveError: string | null;
}

export type PanelCommand =
  | { readonly type: "ENGINE_ACTION"; readonly action: EngineAction }
  | { readonly type: "UPDATE_PREFERENCES"; readonly patch: Partial<HudPreferences> }
  | { readonly type: "REQUEST_SNAPSHOT" }
  | { readonly type: "IMPORT_SAVE_JSON"; readonly rawJson: string }
  | { readonly type: "RESET_SAVE_DATA" };

export interface PanelCommandEnvelope {
  readonly requestId: string;
  readonly command: PanelCommand;
}

export interface PanelCommandAck {
  readonly requestId: string;
  readonly ok: boolean;
  readonly error?: EngineError;
}

const VALID_SLOTS: ReadonlySet<string> = new Set<string>(["sword", "jade", "pendant"]);
const VALID_TALENTS: ReadonlySet<string> = new Set<string>(DAO_TALENT_IDS);
const VALID_SHOP_ITEMS: ReadonlySet<string> = new Set<string>(SHOP_ITEM_IDS);
const VALID_ACHIEVEMENTS: ReadonlySet<string> = new Set<string>(ACHIEVEMENT_IDS);
const VALID_CHOICES: ReadonlySet<string> = new Set<string>(["primary", "secondary"]);
const VALID_DISGUISE_SKINS: ReadonlySet<string> = new Set<string>(["monitor", "ide", "terminal"]);

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function parseEngineAction(raw: unknown): EngineAction | null {
  if (!isRecord(raw) || typeof raw.type !== "string") {
    return null;
  }
  switch (raw.type) {
    case "ACTIVATE_SHIELD":
      return { type: "ACTIVATE_SHIELD" };
    case "REINCARNATE":
      return { type: "REINCARNATE" };
    case "RETRY_TRIBULATION":
      return { type: "RETRY_TRIBULATION" };
    case "RESET_TALENTS":
      return { type: "RESET_TALENTS" };
    case "ALLOCATE_TALENT":
      if (typeof raw.talentId === "string" && VALID_TALENTS.has(raw.talentId)) {
        return { type: "ALLOCATE_TALENT", talentId: raw.talentId as DaoTalentId };
      }
      return null;
    case "RESOLVE_ENCOUNTER":
      if (
        typeof raw.encounterId === "string" &&
        raw.encounterId.length > 0 &&
        typeof raw.choice === "string" &&
        VALID_CHOICES.has(raw.choice)
      ) {
        return {
          type: "RESOLVE_ENCOUNTER",
          encounterId: raw.encounterId,
          choice: raw.choice as EncounterChoice,
        };
      }
      return null;
    case "CLICK_ORB":
      if (typeof raw.orbId === "string" && raw.orbId.length > 0) {
        return { type: "CLICK_ORB", orbId: raw.orbId };
      }
      return null;
    case "REROLL_SUBSTATS":
      if (typeof raw.artifactId === "string" && raw.artifactId.length > 0) {
        if (raw.lockedIndex === undefined) {
          return { type: "REROLL_SUBSTATS", artifactId: raw.artifactId as ArtifactId };
        }
        if (raw.lockedIndex === 0 || raw.lockedIndex === 1) {
          return {
            type: "REROLL_SUBSTATS",
            artifactId: raw.artifactId as ArtifactId,
            lockedIndex: raw.lockedIndex,
          };
        }
      }
      return null;
    case "BUY_SHOP_ITEM":
      if (typeof raw.itemId === "string" && VALID_SHOP_ITEMS.has(raw.itemId)) {
        return { type: "BUY_SHOP_ITEM", itemId: raw.itemId as ShopItemId };
      }
      return null;
    case "SELECT_MERIT_SEAL":
      if (raw.sealId === null) {
        return { type: "SELECT_MERIT_SEAL", sealId: null };
      }
      if (typeof raw.sealId === "string" && VALID_ACHIEVEMENTS.has(raw.sealId)) {
        return { type: "SELECT_MERIT_SEAL", sealId: raw.sealId as AchievementId };
      }
      return null;
    case "EQUIP_ARTIFACT":
      if (
        typeof raw.slot === "string" &&
        VALID_SLOTS.has(raw.slot) &&
        typeof raw.artifactId === "string" &&
        raw.artifactId.length > 0
      ) {
        return {
          type: "EQUIP_ARTIFACT",
          slot: raw.slot as ArtifactSlot,
          artifactId: raw.artifactId as ArtifactId,
        };
      }
      return null;
    default:
      return null;
  }
}

/** Validate and whitelist a partial preferences patch from IPC/storage. */
export function parseHudPreferencesPatch(raw: unknown): Partial<HudPreferences> | null {
  if (!isRecord(raw)) {
    return null;
  }
  const patch: {
    isMuted?: boolean;
    sfxKeyEventsOnly?: boolean;
    volume?: number;
    opacity?: number;
    isDisguised?: boolean;
    disguiseSkin?: DisguiseSkinId;
    isClickThroughLocked?: boolean;
    autoHideFullscreen?: boolean;
    bossShortcut?: string;
    hudPosition?: HudPosition | null;
  } = {};

  if (raw.isMuted !== undefined) {
    if (typeof raw.isMuted !== "boolean") return null;
    patch.isMuted = raw.isMuted;
  }
  if (raw.sfxKeyEventsOnly !== undefined) {
    if (typeof raw.sfxKeyEventsOnly !== "boolean") return null;
    patch.sfxKeyEventsOnly = raw.sfxKeyEventsOnly;
  }
  if (raw.volume !== undefined) {
    if (typeof raw.volume !== "number" || !Number.isFinite(raw.volume)) return null;
    patch.volume = raw.volume;
  }
  if (raw.opacity !== undefined) {
    if (typeof raw.opacity !== "number" || !Number.isFinite(raw.opacity)) return null;
    patch.opacity = raw.opacity;
  }
  if (raw.isDisguised !== undefined) {
    if (typeof raw.isDisguised !== "boolean") return null;
    patch.isDisguised = raw.isDisguised;
  }
  if (raw.disguiseSkin !== undefined) {
    if (typeof raw.disguiseSkin !== "string" || !VALID_DISGUISE_SKINS.has(raw.disguiseSkin)) {
      return null;
    }
    patch.disguiseSkin = raw.disguiseSkin as DisguiseSkinId;
  }
  if (raw.isClickThroughLocked !== undefined) {
    if (typeof raw.isClickThroughLocked !== "boolean") return null;
    patch.isClickThroughLocked = raw.isClickThroughLocked;
  }
  if (raw.autoHideFullscreen !== undefined) {
    if (typeof raw.autoHideFullscreen !== "boolean") return null;
    patch.autoHideFullscreen = raw.autoHideFullscreen;
  }
  if (raw.bossShortcut !== undefined) {
    if (typeof raw.bossShortcut !== "string") return null;
    patch.bossShortcut = raw.bossShortcut;
  }
  if (raw.hudPosition !== undefined) {
    if (raw.hudPosition === null) {
      patch.hudPosition = null;
    } else if (
      isRecord(raw.hudPosition) &&
      typeof raw.hudPosition.x === "number" &&
      Number.isSafeInteger(raw.hudPosition.x) &&
      typeof raw.hudPosition.y === "number" &&
      Number.isSafeInteger(raw.hudPosition.y)
    ) {
      patch.hudPosition = { x: raw.hudPosition.x, y: raw.hudPosition.y };
    } else {
      return null;
    }
  }

  return patch;
}

/** Validate an incoming `panel://command` payload at the HUD host boundary. */
export function parsePanelCommandEnvelope(raw: unknown): PanelCommandEnvelope | null {
  if (!isRecord(raw)) {
    return null;
  }
  const { requestId, command } = raw;
  if (typeof requestId !== "string" || requestId.trim().length === 0 || !isRecord(command)) {
    return null;
  }
  if (typeof command.type !== "string") {
    return null;
  }

  switch (command.type) {
    case "REQUEST_SNAPSHOT":
      return { requestId, command: { type: "REQUEST_SNAPSHOT" } };
    case "RESET_SAVE_DATA":
      return { requestId, command: { type: "RESET_SAVE_DATA" } };
    case "IMPORT_SAVE_JSON":
      if (typeof command.rawJson === "string" && command.rawJson.trim().length > 0) {
        return { requestId, command: { type: "IMPORT_SAVE_JSON", rawJson: command.rawJson } };
      }
      return null;
    case "ENGINE_ACTION": {
      const action = parseEngineAction(command.action);
      if (action === null) return null;
      return { requestId, command: { type: "ENGINE_ACTION", action } };
    }
    case "UPDATE_PREFERENCES": {
      const patch = parseHudPreferencesPatch(command.patch);
      if (patch === null) return null;
      return { requestId, command: { type: "UPDATE_PREFERENCES", patch } };
    }
    default:
      return null;
  }
}

/** Validate an incoming `panel://ack` payload. */
export function parsePanelCommandAck(raw: unknown): PanelCommandAck | null {
  if (!isRecord(raw)) {
    return null;
  }
  if (typeof raw.requestId !== "string" || typeof raw.ok !== "boolean") {
    return null;
  }
  if (raw.error !== undefined) {
    if (
      !isRecord(raw.error) ||
      typeof raw.error.code !== "string" ||
      typeof raw.error.message !== "string"
    ) {
      return null;
    }
    return {
      requestId: raw.requestId,
      ok: raw.ok,
      error: {
        code: raw.error.code as EngineError["code"],
        message: raw.error.message,
      },
    };
  }
  return { requestId: raw.requestId, ok: raw.ok };
}
