import {
  ARTIFACT_IDS,
  ARTIFACTS,
  ARTIFACTS_BY_ID,
  BASE_IDLE_QI_PER_SEC,
  BASE_KEY_CAP_PER_SEC,
  BASE_MEDITATION_THRESHOLD_SEC,
  FORMLESS_SWORD_KEY_CAP_PER_SEC,
  INCENSE_GLOBAL_QI_BONUS,
  LEGENDARY_MIN_SUBSTAT_TIER,
  LOCKED_REROLL_SPIRIT_STONE_COST,
  MAX_OFFLINE_SEC,
  MAX_SHIELD_DAMAGE_REDUCTION,
  MIN_MEDITATION_THRESHOLD_SEC,
  OFFLINE_QI_MULTIPLIER,
  ORB_BASE_QI_REWARD,
  ORB_BASE_STONE_REWARD,
  ORB_LIFETIME_SEC,
  ORB_MAX_INTERVAL_SEC,
  ORB_MIN_INTERVAL_SEC,
  REALM_STAGES,
  REINCARNATION_QI_BONUS_PER_CYCLE,
  REROLL_STONE_COST,
  SHIELD_COOLDOWN_SEC,
  SHIELD_DAMAGE_REDUCTION,
  SUBSTAT_COUNT_BY_RARITY,
  SUBSTAT_KINDS,
  SUBSTAT_POOL,
  TURTLE_JADE_MEDITATION_THRESHOLD_SEC,
} from "./constants";
import { randomInt, randomRange } from "./rng";
import { computeTalentModifiers } from "./talents";
import type {
  ActiveOrb,
  ArtifactId,
  ArtifactResonance,
  ArtifactResonanceDefinition,
  ArtifactSlot,
  ArtifactSubstat,
  EngineEvent,
  EngineResult,
  EquippedArtifacts,
  GameState,
  Rarity,
  RealmStage,
  StepOutput,
  SubstatKind,
} from "./types";

export const GALE_WINDOW_MS = 3000;
export const GALE_MIN_COMBO_KEYS = 10;
export const GALE_INTENT_DURATION_SEC = 5;
export const GALE_KEY_QI_BONUS = 0.35;
export const BAMBOO_KEY_QI_BONUS = 0.1;

export const THUNDER_CRIT_CHANCE = 0.04;
export const THUNDER_CRIT_QI = 25;
export const CRIT_BASE_STONES = 15;
export const FORMLESS_CRIT_MULTIPLIER = 1.5;
export const TRIBULATION_BREAKER_KEY_BARRIER_MULT = 1.5;
export const TRIBULATION_BREAKER_SHIELD_CD_REDUCTION = 2;

export const WARM_JADE_BARRIER_BONUS = 0.2;
export const TURTLE_JADE_IDLE_BONUS = 0.6;
export const RETURN_HEART_FOCUS_DURATION_SEC = 15;
export const RETURN_HEART_FOCUS_QI_BONUS = 0.35;
export const RETURN_HEART_BARRIER_BONUS = 0.15;
export const TAIXU_IDLE_BONUS = 1.0;
export const TAIXU_BARRIER_BONUS = 0.3;

export const LIGHTNING_WARD_REFLECT_IDLE_SEC = 20 * 60;
export const LIGHTNING_WARD_REFLECT_STONES = 30;

export const SPIRIT_GRASS_CLICK_SCROLL_BONUS = 0.15;
export const FURNACE_CHARGE_PER_PILL = 20;
export const FURNACE_BASE_STONES_PER_PILL = 1;
export const CRIMSON_FURNACE_SPEED_MULT = 1.25;
export const CRIMSON_FURNACE_BONUS_STONES = 1;

export const FORTUNE_ORB_FREQ_MULT = 1.4;
export const FORTUNE_ORB_REWARD_MULT = 2;
export const SPIRIT_PIVOT_STONE_BONUS = 0.5;
export const SPIRIT_PIVOT_PITY_STEP = 2;

export const HEAVENLY_MERIT_GLOBAL_QI_BONUS = 0.2;
export const BASE_BREAKTHROUGH_REFORGE_STONES = 1;
export const HEAVENLY_MERIT_BONUS_REFORGE_STONES = 2;

export const RESONANCE_IMMORTAL_BARRIER_BONUS = 0.12;
export const RESONANCE_IMMORTAL_STONE_BONUS = 0.3;
export const RESONANCE_IMMORTAL_BREAKTHROUGH_REFORGE = 1;
export const RESONANCE_PROFOUND_BARRIER_BONUS = 0.06;
export const RESONANCE_PROFOUND_STONE_BONUS = 0.15;
export const RESONANCE_STORM_KEY_BARRIER_BONUS = 0.2;
export const RESONANCE_STORM_SHIELD_RED_BONUS = 0.05;
export const RESONANCE_STILLNESS_MEDITATION_REDUCTION_SEC = 10;
export const RESONANCE_STILLNESS_STONE_BONUS = 0.25;

export interface ArtifactModifiers {
  readonly keyCapPerSec: number;
  readonly meditationThresholdSec: number;
  readonly keyQiMultiplier: number;
  readonly clickScrollQiMultiplier: number;
  readonly idleQiMultiplier: number;
  readonly globalQiMultiplier: number;
  readonly barrierMultiplier: number;
  readonly tribulationKeyBarrierMultiplier: number;
  readonly shieldCooldownSec: number;
  readonly shieldDamageReduction: number;
  readonly offlineMaxSec: number;
  readonly offlineQiMultiplier: number;
  readonly critChance: number;
  readonly critQiBonus: number;
  readonly critRewardMultiplier: number;
  readonly hasLightningWard: boolean;
  readonly hasCrimsonFurnace: boolean;
  readonly hasFortunePendant: boolean;
  readonly hasSpiritPivot: boolean;
  readonly hasHeavenlyMerit: boolean;
  readonly orbFrequencyMultiplier: number;
  readonly stoneRewardMultiplier: number;
  readonly breakthroughBonusStones: number;
  readonly breakthroughBonusReforgeStones: number;
  readonly reforgePityThreshold: number;
  readonly reforgePityStep: number;
  readonly activeResonances: readonly ArtifactResonance[];
}

export interface ReforgePityStatus {
  readonly current: number;
  readonly threshold: number;
  readonly step: number;
  readonly nextGuaranteed: boolean;
}

export const ARTIFACT_RESONANCE_DEFINITIONS: readonly ArtifactResonanceDefinition[] = [
  {
    id: "immortal_triad",
    name: "三才仙鸣",
    condition: "三槽同时装备仙品法宝",
    summary: "护体罡气 +12% · 破境额外 +1 重铸石 · 灵珠与奇遇灵石 +30%",
  },
  {
    id: "profound_harmony",
    name: "玄仙同辉",
    condition: "装备至少 2 件玄品/仙品法宝",
    summary: "护体罡气 +6% · 灵珠与奇遇灵石 +15%",
  },
  {
    id: "storm_ward",
    name: "雷霆镇岳",
    condition: "惊鸿断键 / 断劫青锋 + 避雷玄玉",
    summary: "渡劫击键罡气 +20% · 法宝盾减伤 +5%",
  },
  {
    id: "stillness_furnace",
    name: "静极生丹",
    condition: "龟息青玉 / 归心静玉 + 控火赤佩 / 灵枢玉佩",
    summary: "闭关触发 -10 秒 · 灵珠与奇遇灵石 +25%",
  },
];

/** Evaluate active set/rarity resonances for the currently equipped 3 artifacts. */
export function computeArtifactResonances(
  equipped: EquippedArtifacts,
): readonly ArtifactResonance[] {
  const resonances: ArtifactResonance[] = [];
  const swordDef = ARTIFACTS_BY_ID[equipped.sword];
  const jadeDef = ARTIFACTS_BY_ID[equipped.jade];
  const pendantDef = ARTIFACTS_BY_ID[equipped.pendant];
  const rarities: readonly Rarity[] = [
    swordDef?.rarity ?? "common",
    jadeDef?.rarity ?? "common",
    pendantDef?.rarity ?? "common",
  ];

  const legendaryCount = rarities.filter((r) => r === "legendary").length;
  const highRarityCount = rarities.filter((r) => r === "epic" || r === "legendary").length;

  if (legendaryCount === 3) {
    resonances.push({
      id: "immortal_triad",
      name: "三才仙鸣",
      summary: "护体罡气 +12% · 破境额外 +1 重铸石 · 灵珠与奇遇灵石 +30%",
    });
  } else if (highRarityCount >= 2) {
    resonances.push({
      id: "profound_harmony",
      name: "玄仙同辉",
      summary: "护体罡气 +6% · 灵珠与奇遇灵石 +15%",
    });
  }

  const hasStormSword =
    equipped.sword === ARTIFACT_IDS.thunderKeySword ||
    equipped.sword === ARTIFACT_IDS.tribulationBreakerSword;
  if (hasStormSword && equipped.jade === ARTIFACT_IDS.lightningWardJade) {
    resonances.push({
      id: "storm_ward",
      name: "雷霆镇岳",
      summary: "渡劫击键罡气 +20% · 法宝盾减伤 +5%",
    });
  }

  const hasCalmJade =
    equipped.jade === ARTIFACT_IDS.turtleBreathJade ||
    equipped.jade === ARTIFACT_IDS.returnHeartJade;
  const hasAlchemyPendant =
    equipped.pendant === ARTIFACT_IDS.crimsonFurnacePendant ||
    equipped.pendant === ARTIFACT_IDS.spiritPivotPendant;
  if (hasCalmJade && hasAlchemyPendant) {
    resonances.push({
      id: "stillness_furnace",
      name: "静极生丹",
      summary: "闭关触发 -10 秒 · 灵珠与奇遇灵石 +25%",
    });
  }

  return resonances;
}

function sumEquippedSubstats(state: GameState): Readonly<Record<SubstatKind, number>> {
  const totals: Record<SubstatKind, number> = {
    keyQiPct: 0,
    idleQiPct: 0,
    barrierPct: 0,
    critStoneChance: 0,
  };
  const equippedIds: readonly ArtifactId[] = [
    state.equipped.sword,
    state.equipped.jade,
    state.equipped.pendant,
  ];
  for (const id of equippedIds) {
    const owned = state.ownedArtifacts[id];
    if (owned === undefined) {
      continue;
    }
    for (const sub of owned.substats) {
      totals[sub.kind] += sub.value;
    }
  }
  return totals;
}

export function computeArtifactModifiers(
  state: GameState,
  isSwordIntentActive: boolean = state.swordIntentRemainingSec > 0,
  isReturnFocusActive: boolean = state.returnFocusRemainingSec > 0,
): ArtifactModifiers {
  const { sword, jade, pendant } = state.equipped;
  const subs = sumEquippedSubstats(state);
  const talents = computeTalentModifiers(state.talents);
  const activeResonances = computeArtifactResonances(state.equipped);

  const hasBamboo = sword === ARTIFACT_IDS.bambooSword;
  const hasGale = sword === ARTIFACT_IDS.galeSword;
  const hasThunder = sword === ARTIFACT_IDS.thunderKeySword;
  const hasBreaker = sword === ARTIFACT_IDS.tribulationBreakerSword;
  const hasFormless = sword === ARTIFACT_IDS.formlessKeyboardSword;

  const hasWarmJade = jade === ARTIFACT_IDS.warmWhiteJade;
  const hasTurtleJade = jade === ARTIFACT_IDS.turtleBreathJade;
  const hasLightningWard = jade === ARTIFACT_IDS.lightningWardJade;
  const hasReturnHeart = jade === ARTIFACT_IDS.returnHeartJade;
  const hasTaixuSeal = jade === ARTIFACT_IDS.taixuSlackerSeal;

  const hasSpiritGrass = pendant === ARTIFACT_IDS.spiritGrassPendant;
  const hasCrimsonFurnace = pendant === ARTIFACT_IDS.crimsonFurnacePendant;
  const hasFortunePendant = pendant === ARTIFACT_IDS.fortuneSpiritPendant;
  const hasSpiritPivot = pendant === ARTIFACT_IDS.spiritPivotPendant;
  const hasHeavenlyMerit = pendant === ARTIFACT_IDS.heavenlyMeritPendant;

  const hasImmortalTriad = activeResonances.some((r) => r.id === "immortal_triad");
  const hasProfoundHarmony = activeResonances.some((r) => r.id === "profound_harmony");
  const hasStormWard = activeResonances.some((r) => r.id === "storm_ward");
  const hasStillnessFurnace = activeResonances.some((r) => r.id === "stillness_furnace");

  const returnFocusBonus = hasReturnHeart && isReturnFocusActive ? RETURN_HEART_FOCUS_QI_BONUS : 0;

  const keyQiMultiplier =
    1 +
    (hasBamboo ? BAMBOO_KEY_QI_BONUS : 0) +
    (hasGale && isSwordIntentActive ? GALE_KEY_QI_BONUS : 0) +
    returnFocusBonus +
    subs.keyQiPct;

  const clickScrollQiMultiplier =
    1 + (hasSpiritGrass ? SPIRIT_GRASS_CLICK_SCROLL_BONUS : 0) + returnFocusBonus;

  const idleQiMultiplier =
    1 +
    (hasTurtleJade ? TURTLE_JADE_IDLE_BONUS : 0) +
    (hasTaixuSeal ? TAIXU_IDLE_BONUS : 0) +
    subs.idleQiPct;

  const incenseMultiplier = state.incenseRemainingSec > 0 ? 1 + INCENSE_GLOBAL_QI_BONUS : 1;
  const globalQiMultiplier =
    (1 + (hasHeavenlyMerit ? HEAVENLY_MERIT_GLOBAL_QI_BONUS : 0)) *
    (1 + state.reincarnationCycle * REINCARNATION_QI_BONUS_PER_CYCLE + talents.globalQiBonus) *
    incenseMultiplier;

  const barrierMultiplier =
    1 +
    (hasWarmJade ? WARM_JADE_BARRIER_BONUS : 0) +
    (hasReturnHeart ? RETURN_HEART_BARRIER_BONUS : 0) +
    (hasTaixuSeal ? TAIXU_BARRIER_BONUS : 0) +
    (hasImmortalTriad ? RESONANCE_IMMORTAL_BARRIER_BONUS : 0) +
    (hasProfoundHarmony ? RESONANCE_PROFOUND_BARRIER_BONUS : 0) +
    talents.barrierBonus +
    subs.barrierPct;

  const baseMedThreshold = hasTurtleJade
    ? TURTLE_JADE_MEDITATION_THRESHOLD_SEC
    : BASE_MEDITATION_THRESHOLD_SEC;
  const meditationThresholdSec = Math.max(
    MIN_MEDITATION_THRESHOLD_SEC,
    baseMedThreshold - (hasStillnessFurnace ? RESONANCE_STILLNESS_MEDITATION_REDUCTION_SEC : 0),
  );

  const tribulationKeyBarrierMultiplier =
    (hasBreaker ? TRIBULATION_BREAKER_KEY_BARRIER_MULT : 1) *
    (1 + (hasStormWard ? RESONANCE_STORM_KEY_BARRIER_BONUS : 0));

  const shieldCooldownSec = Math.max(
    4,
    SHIELD_COOLDOWN_SEC - (hasBreaker ? TRIBULATION_BREAKER_SHIELD_CD_REDUCTION : 0),
  );

  const shieldDamageReduction = Math.min(
    MAX_SHIELD_DAMAGE_REDUCTION,
    SHIELD_DAMAGE_REDUCTION +
      (hasStormWard ? RESONANCE_STORM_SHIELD_RED_BONUS : 0) +
      talents.shieldDamageReductionBonus,
  );

  const stoneRewardMultiplier =
    1 +
    (hasSpiritPivot ? SPIRIT_PIVOT_STONE_BONUS : 0) +
    (hasImmortalTriad ? RESONANCE_IMMORTAL_STONE_BONUS : 0) +
    (hasProfoundHarmony ? RESONANCE_PROFOUND_STONE_BONUS : 0) +
    (hasStillnessFurnace ? RESONANCE_STILLNESS_STONE_BONUS : 0);

  const breakthroughBonusReforgeStones =
    (hasHeavenlyMerit ? HEAVENLY_MERIT_BONUS_REFORGE_STONES : 0) +
    (hasImmortalTriad ? RESONANCE_IMMORTAL_BREAKTHROUGH_REFORGE : 0) +
    talents.breakthroughReforgeBonus;

  return {
    keyCapPerSec: hasFormless ? FORMLESS_SWORD_KEY_CAP_PER_SEC : BASE_KEY_CAP_PER_SEC,
    meditationThresholdSec,
    keyQiMultiplier,
    clickScrollQiMultiplier,
    idleQiMultiplier,
    globalQiMultiplier,
    barrierMultiplier,
    tribulationKeyBarrierMultiplier,
    shieldCooldownSec,
    shieldDamageReduction,
    offlineMaxSec: MAX_OFFLINE_SEC + talents.offlineMaxSecBonus,
    offlineQiMultiplier: Math.min(1, OFFLINE_QI_MULTIPLIER + talents.offlineMultiplierBonus),
    critChance: (hasThunder ? THUNDER_CRIT_CHANCE : 0) + subs.critStoneChance,
    critQiBonus: hasThunder ? THUNDER_CRIT_QI : 0,
    critRewardMultiplier: hasFormless ? FORMLESS_CRIT_MULTIPLIER : 1,
    hasLightningWard,
    hasCrimsonFurnace,
    hasFortunePendant,
    hasSpiritPivot,
    hasHeavenlyMerit,
    orbFrequencyMultiplier: hasFortunePendant ? FORTUNE_ORB_FREQ_MULT : 1,
    stoneRewardMultiplier,
    breakthroughBonusStones: talents.breakthroughStonesBonus,
    breakthroughBonusReforgeStones,
    reforgePityThreshold: talents.reforgePityThreshold,
    reforgePityStep: hasSpiritPivot ? SPIRIT_PIVOT_PITY_STEP : 1,
    activeResonances,
  };
}

export function getKeyCapPerSec(state: GameState): number {
  return state.equipped.sword === ARTIFACT_IDS.formlessKeyboardSword
    ? FORMLESS_SWORD_KEY_CAP_PER_SEC
    : BASE_KEY_CAP_PER_SEC;
}

export function getMeditationThresholdSec(state: GameState): number {
  return computeArtifactModifiers(state).meditationThresholdSec;
}

export function getReforgePityStatus(state: GameState): ReforgePityStatus {
  const mods = computeArtifactModifiers(state);
  const current = Math.max(0, state.reforgePityCount);
  return {
    current,
    threshold: mods.reforgePityThreshold,
    step: mods.reforgePityStep,
    nextGuaranteed: current + mods.reforgePityStep >= mods.reforgePityThreshold,
  };
}

/** Compute deterministic Lightning Ward Jade reflect reward for one survived strike. */
export function computeReflectReward(state: GameState): {
  readonly qi: number;
  readonly stones: number;
} {
  const mods = computeArtifactModifiers(state);
  if (!mods.hasLightningWard) {
    return { qi: 0, stones: 0 };
  }
  return {
    qi:
      LIGHTNING_WARD_REFLECT_IDLE_SEC *
      BASE_IDLE_QI_PER_SEC *
      mods.idleQiMultiplier *
      mods.globalQiMultiplier,
    stones: LIGHTNING_WARD_REFLECT_STONES,
  };
}

/** Roll distinct substats matching rarity count, legendary tier floor, and optional pity max-tier. */
export function rollSubstatsForRarity(
  rngState: number,
  rarity: Rarity,
  guaranteedMaxTier = false,
): { readonly substats: readonly ArtifactSubstat[]; readonly nextRngState: number } {
  const count = SUBSTAT_COUNT_BY_RARITY[rarity];
  if (count <= 0) {
    return { substats: [], nextRngState: rngState };
  }

  const minTier = rarity === "legendary" ? LEGENDARY_MIN_SUBSTAT_TIER : 0;
  const available: SubstatKind[] = [...SUBSTAT_KINDS];
  const substats: ArtifactSubstat[] = [];
  let cursor = rngState;

  for (let i = 0; i < count && available.length > 0; i += 1) {
    const kindRoll = randomInt(cursor, 0, available.length - 1);
    cursor = kindRoll.nextState;
    const picked = available.splice(kindRoll.value, 1)[0];
    if (picked === undefined) {
      continue;
    }
    let tier: number;
    if (guaranteedMaxTier && i === 0) {
      tier = 2;
    } else {
      const tierRoll = randomInt(cursor, minTier, 2);
      cursor = tierRoll.nextState;
      tier = tierRoll.value;
    }
    const value = SUBSTAT_POOL[picked][tier] ?? SUBSTAT_POOL[picked][2];
    substats.push({ kind: picked, value });
  }

  return { substats, nextRngState: cursor };
}

function unownedIdsByRarities(
  owned: Readonly<Record<string, unknown>>,
  rarities: readonly Rarity[],
): ArtifactId[] {
  const result: ArtifactId[] = [];
  for (const def of ARTIFACTS) {
    if (rarities.includes(def.rarity) && !Object.hasOwn(owned, def.id)) {
      result.push(def.id);
    }
  }
  return result;
}

/** Pick an unowned artifact reward after clearing a tribulation, or grant extra reforge stones. */
export function rollBreakthroughLoot(
  state: GameState,
  clearedStage: RealmStage,
  clearedStageIndex: number,
): {
  readonly state: GameState;
  readonly droppedArtifactId?: ArtifactId;
} {
  const mods = computeArtifactModifiers(state);
  const bonusBreakthroughStones =
    BASE_BREAKTHROUGH_REFORGE_STONES + mods.breakthroughBonusReforgeStones;
  const bonusSpiritStones = mods.breakthroughBonusStones;

  const totalUnowned = ARTIFACTS.filter(
    (def) => !Object.hasOwn(state.ownedArtifacts, def.id),
  ).length;
  const remainingStages = Math.max(1, REALM_STAGES.length - clearedStageIndex);

  let rngCursor = state.rngState;
  let shouldDrop = totalUnowned >= remainingStages;
  let preferred: readonly Rarity[] = ["rare", "epic", "legendary"];

  if (clearedStage.isMajor) {
    shouldDrop = true;
    preferred =
      clearedStage.tier === "lianqi"
        ? ["epic", "legendary", "rare"]
        : ["legendary", "epic", "rare"];
  } else if (clearedStage.tier === "lianqi") {
    preferred = ["rare", "epic", "legendary"];
    const dropRoll = randomRange(rngCursor, 0, 1);
    rngCursor = dropRoll.nextState;
    if (
      dropRoll.value < 0.5 ||
      clearedStageIndex === 2 ||
      clearedStageIndex === 5 ||
      clearedStageIndex === 7
    ) {
      shouldDrop = true;
    }
  } else if (clearedStage.tier === "zhuji") {
    preferred = ["epic", "rare", "legendary"];
    const dropRoll = randomRange(rngCursor, 0, 1);
    rngCursor = dropRoll.nextState;
    if (dropRoll.value < 0.7 || clearedStageIndex === 11) {
      shouldDrop = true;
    }
  } else {
    preferred = ["legendary", "epic", "rare"];
    shouldDrop = true;
  }

  const nextSpiritStones = state.spiritStones + bonusSpiritStones;
  const nextDailyMerit =
    bonusSpiritStones > 0
      ? { ...state.dailyMerit, stonesGained: state.dailyMerit.stonesGained + bonusSpiritStones }
      : state.dailyMerit;

  if (!shouldDrop) {
    return {
      state: {
        ...state,
        rngState: rngCursor,
        spiritStones: nextSpiritStones,
        reforgeStones: state.reforgeStones + bonusBreakthroughStones,
        dailyMerit: nextDailyMerit,
      },
    };
  }

  let pool: ArtifactId[] = [];
  for (const rarity of preferred) {
    pool = unownedIdsByRarities(state.ownedArtifacts, [rarity]);
    if (pool.length > 0) {
      break;
    }
  }

  if (pool.length === 0) {
    // All artifacts collected: convert duplicate drop into bonus reforge stones.
    return {
      state: {
        ...state,
        rngState: rngCursor,
        spiritStones: nextSpiritStones,
        reforgeStones: state.reforgeStones + bonusBreakthroughStones + 2,
        dailyMerit: nextDailyMerit,
      },
    };
  }

  const pickRoll = randomInt(rngCursor, 0, pool.length - 1);
  rngCursor = pickRoll.nextState;
  const droppedId = pool[pickRoll.value];
  const def = droppedId !== undefined ? ARTIFACTS_BY_ID[droppedId] : undefined;
  if (droppedId === undefined || def === undefined) {
    return {
      state: {
        ...state,
        rngState: rngCursor,
        spiritStones: nextSpiritStones,
        reforgeStones: state.reforgeStones + bonusBreakthroughStones,
        dailyMerit: nextDailyMerit,
      },
    };
  }

  const rolled = rollSubstatsForRarity(rngCursor, def.rarity);
  return {
    state: {
      ...state,
      rngState: rolled.nextRngState,
      spiritStones: nextSpiritStones,
      reforgeStones: state.reforgeStones + bonusBreakthroughStones,
      dailyMerit: nextDailyMerit,
      ownedArtifacts: {
        ...state.ownedArtifacts,
        [droppedId]: { id: droppedId, substats: rolled.substats },
      },
    },
    droppedArtifactId: droppedId,
  };
}

/** Update sliding 3s key timestamp log and trigger Gale Sword intent when combo hits >= 10. */
export function updateSwordIntentState(
  state: GameState,
  batchKeys: number,
  timestampMs: number,
): { readonly recentKeyTimestampsMs: readonly number[]; readonly swordIntentRemainingSec: number } {
  const cutoff = timestampMs - GALE_WINDOW_MS;
  const pruned = state.recentKeyTimestampsMs.filter((t) => t >= cutoff && t <= timestampMs);

  if (batchKeys > 0) {
    const appendCount = Math.min(batchKeys, GALE_MIN_COMBO_KEYS);
    for (let i = 0; i < appendCount; i += 1) {
      pruned.push(timestampMs);
    }
  }

  const capped =
    pruned.length > GALE_MIN_COMBO_KEYS * 2
      ? pruned.slice(pruned.length - GALE_MIN_COMBO_KEYS * 2)
      : pruned;
  const triggersIntent =
    state.equipped.sword === ARTIFACT_IDS.galeSword &&
    batchKeys > 0 &&
    capped.length >= GALE_MIN_COMBO_KEYS;

  return {
    recentKeyTimestampsMs: capped,
    swordIntentRemainingSec: triggersIntent
      ? GALE_INTENT_DURATION_SEC
      : state.swordIntentRemainingSec,
  };
}

/** Advance furnace pill charge from effective scrolls and mint spirit stones. */
export function processFurnaceScrolls(
  state: GameState,
  effectiveScrolls: number,
  hasCrimsonFurnace: boolean,
): { readonly nextCharge: number; readonly stonesGained: number } {
  if (effectiveScrolls <= 0) {
    return { nextCharge: state.furnaceScrollCharge, stonesGained: 0 };
  }
  const chargeGain = effectiveScrolls * (hasCrimsonFurnace ? CRIMSON_FURNACE_SPEED_MULT : 1);
  const totalCharge = state.furnaceScrollCharge + chargeGain;
  const pills = Math.floor(totalCharge / FURNACE_CHARGE_PER_PILL);
  const nextCharge = totalCharge - pills * FURNACE_CHARGE_PER_PILL;
  const stonesPerPill =
    FURNACE_BASE_STONES_PER_PILL + (hasCrimsonFurnace ? CRIMSON_FURNACE_BONUS_STONES : 0);
  return { nextCharge, stonesGained: pills * stonesPerPill };
}

/** Advance spirit orb / inner demon lifecycle (expire stale orb, optionally spawn fresh). */
export function advanceOrbLifecycle(
  state: GameState,
  dtSec: number,
  nowMs: number,
  orbFrequencyMultiplier: number,
  allowSpawn = true,
): {
  readonly activeOrb: ActiveOrb | null;
  readonly nextOrbCountdownSec: number;
  readonly rngState: number;
  readonly events: EngineEvent[];
} {
  const events: EngineEvent[] = [];
  let activeOrb = state.activeOrb;
  let nextOrbCountdownSec = state.nextOrbCountdownSec;
  let rngState = state.rngState;

  if (activeOrb !== null && nowMs >= activeOrb.expiresAtMs) {
    activeOrb = null;
  }

  if (allowSpawn && activeOrb === null && dtSec > 0) {
    nextOrbCountdownSec -= dtSec * orbFrequencyMultiplier;
    if (nextOrbCountdownSec <= 0) {
      const kindRoll = randomRange(rngState, 0, 1);
      rngState = kindRoll.nextState;
      const kind: ActiveOrb["kind"] = kindRoll.value < 0.5 ? "spirit_orb" : "inner_demon";
      const expiresAtMs = nowMs + ORB_LIFETIME_SEC * 1000;
      const orbId = `orb-${Math.floor(nowMs)}-${rngState.toString(16)}`;
      activeOrb = { orbId, kind, expiresAtMs };
      events.push({ type: "orbSpawned", orbId, kind, expiresAtMs });

      const intervalRoll = randomRange(rngState, ORB_MIN_INTERVAL_SEC, ORB_MAX_INTERVAL_SEC);
      rngState = intervalRoll.nextState;
      nextOrbCountdownSec = intervalRoll.value;
    }
  }

  return { activeOrb, nextOrbCountdownSec, rngState, events };
}

export function equipArtifact(
  state: GameState,
  slot: ArtifactSlot,
  artifactId: ArtifactId,
): EngineResult<StepOutput> {
  const owned = state.ownedArtifacts[artifactId];
  const def = ARTIFACTS_BY_ID[artifactId];
  if (owned === undefined || def === undefined) {
    return {
      ok: false,
      error: {
        code: "ARTIFACT_NOT_OWNED",
        message: `Artifact ${artifactId} is not owned.`,
        details: { artifactId },
      },
    };
  }
  if (def.slot !== slot) {
    return {
      ok: false,
      error: {
        code: "SLOT_MISMATCH",
        message: `Artifact ${artifactId} belongs to ${def.slot}, not ${slot}.`,
        details: { artifactId, expectedSlot: def.slot, requestedSlot: slot },
      },
    };
  }

  const nextEquipped = { ...state.equipped, [slot]: artifactId };
  const nextCap =
    nextEquipped.sword === ARTIFACT_IDS.formlessKeyboardSword
      ? FORMLESS_SWORD_KEY_CAP_PER_SEC
      : BASE_KEY_CAP_PER_SEC;

  return {
    ok: true,
    value: {
      state: {
        ...state,
        equipped: nextEquipped,
        tokenBuckets: {
          ...state.tokenBuckets,
          key: Math.min(nextCap, state.tokenBuckets.key),
        },
      },
      events: [],
    },
  };
}

export function rerollArtifactSubstats(
  state: GameState,
  artifactId: ArtifactId,
  lockedIndex?: 0 | 1,
): EngineResult<StepOutput> {
  const owned = state.ownedArtifacts[artifactId];
  const def = ARTIFACTS_BY_ID[artifactId];
  if (owned === undefined || def === undefined) {
    return {
      ok: false,
      error: {
        code: "ARTIFACT_NOT_OWNED",
        message: `Artifact ${artifactId} is not owned.`,
        details: { artifactId },
      },
    };
  }
  const substatCount = SUBSTAT_COUNT_BY_RARITY[def.rarity];
  if (substatCount === 0) {
    return {
      ok: false,
      error: {
        code: "INVALID_ACTION",
        message: "Common artifacts have no substats to reroll.",
        details: { artifactId, rarity: def.rarity },
      },
    };
  }
  if (state.reforgeStones < REROLL_STONE_COST) {
    return {
      ok: false,
      error: {
        code: "INSUFFICIENT_STONES",
        message: `Need ${REROLL_STONE_COST} reforge stone (owned=${state.reforgeStones}).`,
        details: { required: REROLL_STONE_COST, owned: state.reforgeStones },
      },
    };
  }

  const pity = getReforgePityStatus(state);
  const nextPityRaw = pity.current + pity.step;
  const triggerPity = nextPityRaw >= pity.threshold;

  if (lockedIndex !== undefined) {
    const kept = owned.substats[lockedIndex];
    if (substatCount < 2 || kept === undefined) {
      return {
        ok: false,
        error: {
          code: "INVALID_ACTION",
          message: "锁定副词条仅适用于拥有 2 条副词条的玄品或仙品法宝。",
          details: { artifactId, lockedIndex },
        },
      };
    }
    if (state.spiritStones < LOCKED_REROLL_SPIRIT_STONE_COST) {
      return {
        ok: false,
        error: {
          code: "INSUFFICIENT_STONES",
          message: `锁定洗练需额外消耗 ${LOCKED_REROLL_SPIRIT_STONE_COST} 灵石。`,
          details: {
            requiredSpiritStones: LOCKED_REROLL_SPIRIT_STONE_COST,
            ownedSpiritStones: state.spiritStones,
          },
        },
      };
    }

    const candidates = SUBSTAT_KINDS.filter((kind) => kind !== kept.kind);
    const minTier = def.rarity === "legendary" ? LEGENDARY_MIN_SUBSTAT_TIER : 0;
    const kindRoll = randomInt(state.rngState, 0, candidates.length - 1);
    let cursor = kindRoll.nextState;
    const picked = candidates[kindRoll.value] ?? candidates[0] ?? "keyQiPct";
    let tier: number;
    if (triggerPity) {
      tier = 2;
    } else {
      const tierRoll = randomInt(cursor, minTier, 2);
      cursor = tierRoll.nextState;
      tier = tierRoll.value;
    }
    const replacement: ArtifactSubstat = {
      kind: picked,
      value: SUBSTAT_POOL[picked][tier] ?? SUBSTAT_POOL[picked][2],
    };
    const nextSubstats: readonly ArtifactSubstat[] =
      lockedIndex === 0 ? [kept, replacement] : [replacement, kept];

    return {
      ok: true,
      value: {
        state: {
          ...state,
          rngState: cursor,
          spiritStones: state.spiritStones - LOCKED_REROLL_SPIRIT_STONE_COST,
          reforgeStones: state.reforgeStones - REROLL_STONE_COST,
          reforgePityCount: triggerPity ? 0 : nextPityRaw,
          ownedArtifacts: {
            ...state.ownedArtifacts,
            [artifactId]: { ...owned, substats: nextSubstats },
          },
        },
        events: [],
      },
    };
  }

  const rolled = rollSubstatsForRarity(state.rngState, def.rarity, triggerPity);

  return {
    ok: true,
    value: {
      state: {
        ...state,
        rngState: rolled.nextRngState,
        reforgeStones: state.reforgeStones - REROLL_STONE_COST,
        reforgePityCount: triggerPity ? 0 : nextPityRaw,
        ownedArtifacts: {
          ...state.ownedArtifacts,
          [artifactId]: { ...owned, substats: rolled.substats },
        },
      },
      events: [],
    },
  };
}

export function computeOrbRewards(state: GameState): {
  readonly qi: number;
  readonly stones: number;
} {
  const mods = computeArtifactModifiers(state);
  const fortuneMult = mods.hasFortunePendant ? FORTUNE_ORB_REWARD_MULT : 1;
  return {
    qi: ORB_BASE_QI_REWARD * fortuneMult * mods.globalQiMultiplier,
    stones: Math.round(ORB_BASE_STONE_REWARD * fortuneMult * mods.stoneRewardMultiplier),
  };
}

export function reincarnateState(state: GameState): EngineResult<StepOutput> {
  if (!state.isAscensionReady) {
    return {
      ok: false,
      error: {
        code: "INVALID_ACTION",
        message: "Reincarnation unlocks after clearing the final jindan-4 tribulation.",
      },
    };
  }

  const nextCycle = state.reincarnationCycle + 1;
  const bonusPct = Math.round(nextCycle * REINCARNATION_QI_BONUS_PER_CYCLE * 100);
  const keyCap = getKeyCapPerSec(state);

  return {
    ok: true,
    value: {
      state: {
        ...state,
        stageIndex: 0,
        isAscensionReady: false,
        qi: 0,
        reincarnationCycle: nextCycle,
        isMeditating: false,
        idleElapsedSec: 0,
        isAgitated: false,
        agitatedRemainingSec: 0,
        injuryRemainingSec: 0,
        tribulationRetryCount: 0,
        shieldCooldownSec: 0,
        shieldActiveSec: 0,
        swordIntentRemainingSec: 0,
        returnFocusRemainingSec: 0,
        recentKeyTimestampsMs: [],
        furnaceScrollCharge: 0,
        tribulation: null,
        activeOrb: null,
        activeEncounter: null,
        lifetimeStats: {
          ...state.lifetimeStats,
          currentCycleStartedAtMs: state.lastTickMs,
        },
        tokenBuckets: {
          key: keyCap,
          click: 3,
          scroll: 1,
        },
      },
      events: [{ type: "reincarnated", cycle: nextCycle, bonusPct }],
    },
  };
}
