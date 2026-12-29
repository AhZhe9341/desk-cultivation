import { ACHIEVEMENT_DEFINITIONS } from "../core/achievements";
import type { ReforgePityStatus } from "../core/artifacts";
import {
  ARTIFACT_RESONANCE_DEFINITIONS,
  computeArtifactResonances,
  getReforgePityStatus,
} from "../core/artifacts";
import {
  ARTIFACTS,
  ARTIFACTS_BY_ID,
  LOCKED_REROLL_SPIRIT_STONE_COST,
  MAX_INCENSE_DURATION_SEC,
  MAX_WARD_TALISMANS,
  REROLL_STONE_COST,
  SUBSTAT_COUNT_BY_RARITY,
} from "../core/constants";
import { SHOP_ITEMS } from "../core/shop";
import {
  DAO_TALENT_DEFINITIONS,
  getAvailableTalentPoints,
  getEarnedTalentPoints,
} from "../core/talents";
import { getCurrentStage } from "../core/tribulation";
import type {
  AchievementId,
  ActiveEncounter,
  ArtifactId,
  ArtifactResonance,
  ArtifactResonanceId,
  ArtifactSlot,
  ArtifactSubstat,
  DaoTalentId,
  GameState,
  Rarity,
  ShopItemId,
  SubstatKind,
} from "../core/types";
import type { ListenerStatus } from "../shared/ipc-contracts";

export type PanelTabId = "natal" | "merit" | "settings";

export const PANEL_TABS: readonly { readonly id: PanelTabId; readonly label: string }[] = [
  { id: "natal", label: "本命" },
  { id: "merit", label: "功德簿" },
  { id: "settings", label: "设置" },
];

export type NatalCtaMode =
  "tribulation" | "injured" | "retry_ready" | "ascension_ready" | "cultivating";

export interface ArtifactSubstatView {
  readonly index: 0 | 1;
  readonly kind: SubstatKind;
  readonly label: string;
}

export interface ArtifactOptionView {
  readonly id: ArtifactId;
  readonly name: string;
  readonly rarity: Rarity;
  readonly rarityLabel: string;
  readonly summary: string;
  readonly substatLabels: readonly string[];
  readonly isEquipped: boolean;
}

export interface ArtifactSlotView {
  readonly slot: ArtifactSlot;
  readonly slotLabel: string;
  readonly equippedId: ArtifactId;
  readonly equippedName: string;
  readonly rarity: Rarity;
  readonly rarityLabel: string;
  readonly summary: string;
  readonly substats: readonly ArtifactSubstatView[];
  readonly substatLabels: readonly string[];
  readonly canLockSubstat: boolean;
  readonly canReroll: boolean;
  readonly rerollDisabledReason: string | null;
  readonly ownedOptions: readonly ArtifactOptionView[];
}

export interface DaoTalentView {
  readonly id: DaoTalentId;
  readonly name: string;
  readonly rank: number;
  readonly maxRank: number;
  readonly summary: string;
  readonly canAllocate: boolean;
}

export interface ShopItemView {
  readonly id: ShopItemId;
  readonly name: string;
  readonly costSpiritStones: number;
  readonly summary: string;
  readonly canBuy: boolean;
  readonly disabledReason: string | null;
}

export interface CodexEntryView {
  readonly id: ArtifactId;
  readonly name: string;
  readonly slot: ArtifactSlot;
  readonly slotLabel: string;
  readonly rarity: Rarity;
  readonly rarityLabel: string;
  readonly summary: string;
  readonly owned: boolean;
  readonly equipped: boolean;
}

export interface ResonanceRecipeView {
  readonly id: ArtifactResonanceId;
  readonly name: string;
  readonly condition: string;
  readonly summary: string;
  readonly active: boolean;
}

export interface AchievementSealView {
  readonly id: AchievementId;
  readonly name: string;
  readonly condition: string;
  readonly sealText: string;
  readonly unlocked: boolean;
  readonly selected: boolean;
}

export interface AchievementsViewModel {
  readonly unlockedCount: number;
  readonly totalCount: number;
  readonly selectedSealId: AchievementId | null;
  readonly items: readonly AchievementSealView[];
}

export interface NatalViewModel {
  readonly realmName: string;
  readonly cycleBadge: string | null;
  readonly qiCurrent: number;
  readonly qiRequired: number;
  readonly progressPct: number;
  readonly spiritStones: number;
  readonly reforgeStones: number;
  readonly wardTalismans: number;
  readonly incenseRemainingSec: number;
  readonly lockedRerollSpiritStoneCost: number;
  readonly reforgePity: ReforgePityStatus;
  readonly collectionOwned: number;
  readonly collectionTotal: number;
  readonly ctaMode: NatalCtaMode;
  readonly barrierRemaining: number;
  readonly shieldCooldownSec: number;
  readonly shieldActiveSec: number;
  readonly injuryRemainingSec: number;
  readonly tribulationRemainingSec: number;
  readonly activeResonances: readonly ArtifactResonance[];
  readonly resonanceRecipes: readonly ResonanceRecipeView[];
  readonly codexEntries: readonly CodexEntryView[];
  readonly shopItems: readonly ShopItemView[];
  readonly activeEncounter: ActiveEncounter | null;
  readonly encounterRemainingSec: number;
  readonly availableTalentPoints: number;
  readonly earnedTalentPoints: number;
  readonly talents: readonly DaoTalentView[];
  readonly slots: readonly ArtifactSlotView[];
}

export interface ListenerStatusPresentation {
  readonly label: string;
  readonly tone: "ok" | "warn" | "muted";
  readonly detail: string;
  readonly showPermissionBanner: boolean;
}

export interface ShortcutValidationResult {
  readonly ok: boolean;
  readonly normalized?: string;
  readonly error?: string;
}

const SLOT_LABELS: Readonly<Record<ArtifactSlot, string>> = {
  sword: "本命剑",
  jade: "护体玉",
  pendant: "聚灵佩",
};

const RARITY_LABELS: Readonly<Record<Rarity, string>> = {
  common: "凡品",
  rare: "灵品",
  epic: "玄品",
  legendary: "仙品",
};

const RARITY_ORDER: Readonly<Record<Rarity, number>> = {
  legendary: 3,
  epic: 2,
  rare: 1,
  common: 0,
};

const SUBSTAT_LABELS: Readonly<Record<SubstatKind, string>> = {
  keyQiPct: "击键灵气",
  idleQiPct: "闭关灵气",
  barrierPct: "护体罡气",
  critStoneChance: "暴击灵石",
};

const VALID_MODIFIERS: ReadonlySet<string> = new Set<string>([
  "ctrl",
  "control",
  "alt",
  "option",
  "shift",
  "super",
  "meta",
  "cmd",
  "command",
  "commandorcontrol",
  "cmdorctrl",
]);

export function clampProgressPct(qi: number, qiRequired: number): number {
  if (!Number.isFinite(qi) || !Number.isFinite(qiRequired) || qiRequired <= 0) {
    return 0;
  }
  return Math.min(100, Math.max(0, Math.round((qi / qiRequired) * 1000) / 10));
}

export function formatSubstat(sub: ArtifactSubstat): string {
  const pct = Math.round(sub.value * 100);
  return `${SUBSTAT_LABELS[sub.kind]} +${pct}%`;
}

/** WCAG AA (>= 4.5:1) rarity accent tokens for both dark and light CavePanel surfaces. */
export function getRarityAccent(rarity: Rarity, isLight: boolean): string {
  if (rarity === "legendary") return isLight ? "#94540c" : "#e5b85c";
  if (rarity === "epic") return isLight ? "#7a44a8" : "#b88be6";
  if (rarity === "rare") return isLight ? "#226c8c" : "#6ab7d6";
  return isLight ? "#595349" : "#9ea4b0";
}

/** Concise rarity delta tag comparing a candidate artifact against the currently equipped one. */
export function describeRarityComparison(equippedRarity: Rarity, candidateRarity: Rarity): string {
  const diff = RARITY_ORDER[candidateRarity] - RARITY_ORDER[equippedRarity];
  if (diff > 0) return "品质更高";
  if (diff < 0) return "品质较低";
  return "同阶备选";
}

function buildSlotView(game: GameState, slot: ArtifactSlot): ArtifactSlotView {
  const equippedId = game.equipped[slot];
  const equippedDef = ARTIFACTS_BY_ID[equippedId];
  const ownedRecord = game.ownedArtifacts[equippedId];
  const rarity: Rarity = equippedDef?.rarity ?? "common";

  const ownedOptions: ArtifactOptionView[] = ARTIFACTS.filter(
    (def) => def.slot === slot && Object.hasOwn(game.ownedArtifacts, def.id),
  )
    .sort((a, b) => RARITY_ORDER[b.rarity] - RARITY_ORDER[a.rarity])
    .map((def) => ({
      id: def.id,
      name: def.name,
      rarity: def.rarity,
      rarityLabel: RARITY_LABELS[def.rarity],
      summary: def.summary,
      substatLabels: (game.ownedArtifacts[def.id]?.substats ?? []).map(formatSubstat),
      isEquipped: def.id === equippedId,
    }));

  const rawSubstats = ownedRecord?.substats ?? [];
  const substats: ArtifactSubstatView[] = rawSubstats.slice(0, 2).map((sub, i) => ({
    index: i === 0 ? 0 : 1,
    kind: sub.kind,
    label: formatSubstat(sub),
  }));

  const substatCount = SUBSTAT_COUNT_BY_RARITY[rarity];
  let canReroll = true;
  let rerollDisabledReason: string | null = null;
  if (substatCount === 0) {
    canReroll = false;
    rerollDisabledReason = "凡品法宝无副词条可洗练";
  } else if (game.reforgeStones < REROLL_STONE_COST) {
    canReroll = false;
    rerollDisabledReason = `重铸石不足（需 ${REROLL_STONE_COST} 枚）`;
  }

  return {
    slot,
    slotLabel: SLOT_LABELS[slot],
    equippedId,
    equippedName: equippedDef?.name ?? equippedId,
    rarity,
    rarityLabel: RARITY_LABELS[rarity],
    summary: equippedDef?.summary ?? "",
    substats,
    substatLabels: substats.map((item) => item.label),
    canLockSubstat: substats.length >= 2,
    canReroll,
    rerollDisabledReason,
    ownedOptions,
  };
}

function buildShopItemsView(game: GameState): readonly ShopItemView[] {
  return SHOP_ITEMS.map((item) => {
    let disabledReason: string | null = null;
    if (item.id === "ward_talisman" && game.wardTalismans >= MAX_WARD_TALISMANS) {
      disabledReason = `护劫灵符已满（${MAX_WARD_TALISMANS} 张）`;
    } else if (
      item.id === "incense_stick" &&
      game.incenseRemainingSec >= MAX_INCENSE_DURATION_SEC
    ) {
      disabledReason = "聚气香时长已达上限";
    } else if (game.spiritStones < item.costSpiritStones) {
      disabledReason = `灵石不足（需 ${item.costSpiritStones}）`;
    }
    return {
      id: item.id,
      name: item.name,
      costSpiritStones: item.costSpiritStones,
      summary: item.summary,
      canBuy: disabledReason === null,
      disabledReason,
    };
  });
}

/** Project read-only `GameState` into `MeritTab` achievements & custom seal selector data. */
export function buildAchievementsViewModel(game: GameState): AchievementsViewModel {
  const unlockedSet = new Set<AchievementId>(game.unlockedAchievements);
  const items: AchievementSealView[] = ACHIEVEMENT_DEFINITIONS.map((def) => ({
    id: def.id,
    name: def.name,
    condition: def.condition,
    sealText: def.sealText,
    unlocked: unlockedSet.has(def.id),
    selected: game.selectedSealId === def.id && unlockedSet.has(def.id),
  }));
  return {
    unlockedCount: items.filter((item) => item.unlocked).length,
    totalCount: items.length,
    selectedSealId: game.selectedSealId,
    items,
  };
}

/** Project read-only `GameState` into `NatalTab` display data. */
export function buildNatalViewModel(game: GameState): NatalViewModel {
  const stage = getCurrentStage(game);
  const progressPct = game.isAscensionReady ? 100 : clampProgressPct(game.qi, stage.qiRequired);

  let ctaMode: NatalCtaMode = "cultivating";
  if (game.tribulation !== null) {
    ctaMode = "tribulation";
  } else if (game.injuryRemainingSec > 0) {
    ctaMode = "injured";
  } else if (game.isAscensionReady) {
    ctaMode = "ascension_ready";
  } else if (game.qi >= stage.qiRequired) {
    ctaMode = "retry_ready";
  }

  const slots: readonly ArtifactSlotView[] = [
    buildSlotView(game, "sword"),
    buildSlotView(game, "jade"),
    buildSlotView(game, "pendant"),
  ];

  const availableTalentPoints = getAvailableTalentPoints(game);
  const earnedTalentPoints = getEarnedTalentPoints(game.reincarnationCycle);
  const talents: readonly DaoTalentView[] = DAO_TALENT_DEFINITIONS.map((def) => {
    const rank = game.talents[def.id];
    return {
      id: def.id,
      name: def.name,
      rank,
      maxRank: def.maxRank,
      summary: def.summary,
      canAllocate: availableTalentPoints > 0 && rank < def.maxRank,
    };
  });

  const activeResonances = computeArtifactResonances(game.equipped);
  const activeResonanceIds = new Set<ArtifactResonanceId>(activeResonances.map((r) => r.id));
  const resonanceRecipes: ResonanceRecipeView[] = ARTIFACT_RESONANCE_DEFINITIONS.map((def) => ({
    id: def.id,
    name: def.name,
    condition: def.condition,
    summary: def.summary,
    active: activeResonanceIds.has(def.id),
  }));

  const equippedIds = new Set<ArtifactId>([
    game.equipped.sword,
    game.equipped.jade,
    game.equipped.pendant,
  ]);
  const codexEntries: CodexEntryView[] = ARTIFACTS.map((def) => ({
    id: def.id,
    name: def.name,
    slot: def.slot,
    slotLabel: SLOT_LABELS[def.slot],
    rarity: def.rarity,
    rarityLabel: RARITY_LABELS[def.rarity],
    summary: def.summary,
    owned: Object.hasOwn(game.ownedArtifacts, def.id),
    equipped: equippedIds.has(def.id),
  }));

  const activeEncounter = game.activeEncounter;
  const encounterRemainingSec =
    activeEncounter !== null
      ? Math.max(0, Math.ceil((activeEncounter.expiresAtMs - game.lastTickMs) / 1000))
      : 0;

  const trib = game.tribulation;
  return {
    realmName: stage.name,
    cycleBadge: game.reincarnationCycle > 0 ? `第 ${game.reincarnationCycle + 1} 世` : null,
    qiCurrent: Math.floor(game.qi),
    qiRequired: stage.qiRequired,
    progressPct,
    spiritStones: Math.floor(game.spiritStones),
    reforgeStones: Math.floor(game.reforgeStones),
    wardTalismans: game.wardTalismans,
    incenseRemainingSec: Math.ceil(game.incenseRemainingSec),
    lockedRerollSpiritStoneCost: LOCKED_REROLL_SPIRIT_STONE_COST,
    reforgePity: getReforgePityStatus(game),
    collectionOwned: Object.keys(game.ownedArtifacts).length,
    collectionTotal: ARTIFACTS.length,
    ctaMode,
    barrierRemaining: trib !== null ? Math.max(0, Math.round(trib.currentBarrier)) : 0,
    shieldCooldownSec: Math.ceil(game.shieldCooldownSec),
    shieldActiveSec: Math.ceil(game.shieldActiveSec),
    injuryRemainingSec: Math.ceil(game.injuryRemainingSec),
    tribulationRemainingSec:
      trib !== null ? Math.ceil(Math.max(0, trib.durationSec - trib.elapsedSec)) : 0,
    activeResonances,
    resonanceRecipes,
    codexEntries,
    shopItems: buildShopItemsView(game),
    activeEncounter,
    encounterRemainingSec,
    availableTalentPoints,
    earnedTalentPoints,
    talents,
    slots,
  };
}

/** Client-side pre-check mirroring Rust `validate_shortcut_format`. */
export function validateBossShortcutInput(raw: string): ShortcutValidationResult {
  const trimmed = raw.trim();
  if (trimmed.length === 0) {
    return { ok: false, error: "老板键不能为空" };
  }
  const parts = trimmed
    .split("+")
    .map((segment) => segment.trim())
    .filter((segment) => segment.length > 0);
  if (parts.length < 2) {
    return { ok: false, error: "需至少包含一个修饰键（如 Ctrl/Alt/Shift）与主键" };
  }

  let hasModifier = false;
  let hasMainKey = false;
  for (const part of parts) {
    if (VALID_MODIFIERS.has(part.toLowerCase())) {
      hasModifier = true;
    } else {
      hasMainKey = true;
    }
  }

  if (!hasModifier || !hasMainKey) {
    return { ok: false, error: "格式无效：需为修饰键 + 普通按键组合" };
  }

  return { ok: true, normalized: parts.join("+") };
}

/** Map `ListenerStatus` to user-facing status badge & permission banner visibility. */
export function presentListenerStatus(status: ListenerStatus): ListenerStatusPresentation {
  switch (status.state) {
    case "ACTIVE":
      return {
        label: "只读计数运行中",
        tone: "ok",
        detail: "仅统计按键与鼠标发生次数，不读取具体内容",
        showPermissionBanner: false,
      };
    case "PERMISSION_REQUIRED":
      return {
        label: "等待系统授权",
        tone: "warn",
        detail: status.reason ?? "请在 系统设置 → 隐私与安全性 → 输入监控 中开启授权",
        showPermissionBanner: true,
      };
    case "PAUSED":
      return {
        label: "已暂停监听",
        tone: "muted",
        detail: "仅靠闭关缓慢吐纳，可在托盘或设置中恢复",
        showPermissionBanner: false,
      };
    case "DEGRADED":
      return {
        label: "已降级闭关模式",
        tone: "warn",
        detail: status.reason ?? "全局输入监听暂不可用，当前自动转为纯闭关吐纳",
        showPermissionBanner: false,
      };
  }
}

export interface ShortcutKeyEventLike {
  readonly key: string;
  readonly ctrlKey: boolean;
  readonly metaKey: boolean;
  readonly altKey: boolean;
  readonly shiftKey: boolean;
}

const MODIFIER_ONLY_KEYS: ReadonlySet<string> = new Set<string>([
  "Control",
  "Alt",
  "Shift",
  "Meta",
]);

const IGNORED_RECORDER_KEYS: ReadonlySet<string> = new Set<string>([
  "Enter",
  "Escape",
  "Tab",
  "Dead",
  "Process",
  "Unidentified",
]);

/** Convert a keydown event into a normalized Tauri shortcut string, or `null` if incomplete. */
export function formatRecordedShortcut(ev: ShortcutKeyEventLike): string | null {
  if (IGNORED_RECORDER_KEYS.has(ev.key) || MODIFIER_ONLY_KEYS.has(ev.key)) {
    return null;
  }
  const mods: string[] = [];
  if (ev.ctrlKey || ev.metaKey) mods.push("CommandOrControl");
  if (ev.altKey) mods.push("Alt");
  if (ev.shiftKey) mods.push("Shift");
  if (mods.length === 0) {
    return null;
  }
  const trimmed = ev.key === " " ? "Space" : ev.key.trim();
  if (trimmed.length === 0) {
    return null;
  }
  const mainKey = trimmed.length === 1 ? trimmed.toUpperCase() : trimmed;
  return [...mods, mainKey].join("+");
}
