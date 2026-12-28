import {
  ARTIFACT_IDS,
  ARTIFACTS_BY_ID,
  BASE_IDLE_QI_PER_SEC,
  BASE_KEY_CAP_PER_SEC,
  BASE_MEDITATION_THRESHOLD_SEC,
  FORMLESS_SWORD_KEY_CAP_PER_SEC,
  LEGENDARY_MIN_SUBSTAT_TIER,
  ORB_BASE_QI_REWARD,
  ORB_BASE_STONE_REWARD,
  ORB_LIFETIME_SEC,
  ORB_MAX_INTERVAL_SEC,
  ORB_MIN_INTERVAL_SEC,
  REINCARNATION_QI_BONUS_PER_CYCLE,
  REROLL_STONE_COST,
  SUBSTAT_COUNT_BY_RARITY,
  SUBSTAT_KINDS,
  SUBSTAT_POOL,
  TURTLE_JADE_MEDITATION_THRESHOLD_SEC,
} from "./constants";
import { randomInt, randomRange } from "./rng";
import type {
  ActiveOrb,
  ArtifactId,
  ArtifactSlot,
  ArtifactSubstat,
  EngineEvent,
  EngineResult,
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

export const WARM_JADE_BARRIER_BONUS = 0.2;
export const TURTLE_JADE_IDLE_BONUS = 0.6;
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

export const HEAVENLY_MERIT_GLOBAL_QI_BONUS = 0.2;
export const BASE_BREAKTHROUGH_REFORGE_STONES = 1;
export const HEAVENLY_MERIT_BONUS_REFORGE_STONES = 2;

export interface ArtifactModifiers {
  readonly keyCapPerSec: number;
  readonly meditationThresholdSec: number;
  readonly keyQiMultiplier: number;
  readonly clickScrollQiMultiplier: number;
  readonly idleQiMultiplier: number;
  readonly globalQiMultiplier: number;
  readonly barrierMultiplier: number;
  readonly critChance: number;
  readonly critQiBonus: number;
  readonly critRewardMultiplier: number;
  readonly hasLightningWard: boolean;
  readonly hasCrimsonFurnace: boolean;
  readonly hasFortunePendant: boolean;
  readonly hasHeavenlyMerit: boolean;
  readonly orbFrequencyMultiplier: number;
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
): ArtifactModifiers {
  const { sword, jade, pendant } = state.equipped;
  const subs = sumEquippedSubstats(state);

  const hasBamboo = sword === ARTIFACT_IDS.bambooSword;
  const hasGale = sword === ARTIFACT_IDS.galeSword;
  const hasThunder = sword === ARTIFACT_IDS.thunderKeySword;
  const hasFormless = sword === ARTIFACT_IDS.formlessKeyboardSword;

  const hasWarmJade = jade === ARTIFACT_IDS.warmWhiteJade;
  const hasTurtleJade = jade === ARTIFACT_IDS.turtleBreathJade;
  const hasLightningWard = jade === ARTIFACT_IDS.lightningWardJade;
  const hasTaixuSeal = jade === ARTIFACT_IDS.taixuSlackerSeal;

  const hasSpiritGrass = pendant === ARTIFACT_IDS.spiritGrassPendant;
  const hasCrimsonFurnace = pendant === ARTIFACT_IDS.crimsonFurnacePendant;
  const hasFortunePendant = pendant === ARTIFACT_IDS.fortuneSpiritPendant;
  const hasHeavenlyMerit = pendant === ARTIFACT_IDS.heavenlyMeritPendant;

  const keyQiMultiplier =
    1 +
    (hasBamboo ? BAMBOO_KEY_QI_BONUS : 0) +
    (hasGale && isSwordIntentActive ? GALE_KEY_QI_BONUS : 0) +
    subs.keyQiPct;

  const clickScrollQiMultiplier = 1 + (hasSpiritGrass ? SPIRIT_GRASS_CLICK_SCROLL_BONUS : 0);

  const idleQiMultiplier =
    1 +
    (hasTurtleJade ? TURTLE_JADE_IDLE_BONUS : 0) +
    (hasTaixuSeal ? TAIXU_IDLE_BONUS : 0) +
    subs.idleQiPct;

  const globalQiMultiplier =
    (1 + (hasHeavenlyMerit ? HEAVENLY_MERIT_GLOBAL_QI_BONUS : 0)) *
    (1 + state.reincarnationCycle * REINCARNATION_QI_BONUS_PER_CYCLE);

  const barrierMultiplier =
    1 +
    (hasWarmJade ? WARM_JADE_BARRIER_BONUS : 0) +
    (hasTaixuSeal ? TAIXU_BARRIER_BONUS : 0) +
    subs.barrierPct;

  return {
    keyCapPerSec: hasFormless ? FORMLESS_SWORD_KEY_CAP_PER_SEC : BASE_KEY_CAP_PER_SEC,
    meditationThresholdSec: hasTurtleJade
      ? TURTLE_JADE_MEDITATION_THRESHOLD_SEC
      : BASE_MEDITATION_THRESHOLD_SEC,
    keyQiMultiplier,
    clickScrollQiMultiplier,
    idleQiMultiplier,
    globalQiMultiplier,
    barrierMultiplier,
    critChance: (hasThunder ? THUNDER_CRIT_CHANCE : 0) + subs.critStoneChance,
    critQiBonus: hasThunder ? THUNDER_CRIT_QI : 0,
    critRewardMultiplier: hasFormless ? FORMLESS_CRIT_MULTIPLIER : 1,
    hasLightningWard,
    hasCrimsonFurnace,
    hasFortunePendant,
    hasHeavenlyMerit,
    orbFrequencyMultiplier: hasFortunePendant ? FORTUNE_ORB_FREQ_MULT : 1,
  };
}

export function getKeyCapPerSec(state: GameState): number {
  return state.equipped.sword === ARTIFACT_IDS.formlessKeyboardSword
    ? FORMLESS_SWORD_KEY_CAP_PER_SEC
    : BASE_KEY_CAP_PER_SEC;
}

export function getMeditationThresholdSec(state: GameState): number {
  return state.equipped.jade === ARTIFACT_IDS.turtleBreathJade
    ? TURTLE_JADE_MEDITATION_THRESHOLD_SEC
    : BASE_MEDITATION_THRESHOLD_SEC;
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

/** Roll distinct substats matching rarity count and legendary tier floor. */
export function rollSubstatsForRarity(
  rngState: number,
  rarity: Rarity,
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
    const tierRoll = randomInt(cursor, minTier, 2);
    cursor = tierRoll.nextState;
    const value = SUBSTAT_POOL[picked][tierRoll.value] ?? SUBSTAT_POOL[picked][2];
    substats.push({ kind: picked, value });
  }

  return { substats, nextRngState: cursor };
}

function unownedIdsByRarities(
  owned: Readonly<Record<string, unknown>>,
  rarities: readonly Rarity[],
): ArtifactId[] {
  const result: ArtifactId[] = [];
  for (const def of Object.values(ARTIFACTS_BY_ID)) {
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
    BASE_BREAKTHROUGH_REFORGE_STONES +
    (mods.hasHeavenlyMerit ? HEAVENLY_MERIT_BONUS_REFORGE_STONES : 0);

  let rngCursor = state.rngState;
  let shouldDrop = false;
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
    shouldDrop =
      dropRoll.value < 0.5 ||
      clearedStageIndex === 2 ||
      clearedStageIndex === 5 ||
      clearedStageIndex === 7;
  } else if (clearedStage.tier === "zhuji") {
    preferred = ["epic", "rare", "legendary"];
    const dropRoll = randomRange(rngCursor, 0, 1);
    rngCursor = dropRoll.nextState;
    shouldDrop = dropRoll.value < 0.7 || clearedStageIndex === 11;
  } else {
    preferred = ["legendary", "epic", "rare"];
    shouldDrop = true;
  }

  if (!shouldDrop) {
    return {
      state: {
        ...state,
        rngState: rngCursor,
        reforgeStones: state.reforgeStones + bonusBreakthroughStones,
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
    // All 12 artifacts collected: convert duplicate drop into bonus reforge stones.
    return {
      state: {
        ...state,
        rngState: rngCursor,
        reforgeStones: state.reforgeStones + bonusBreakthroughStones + 2,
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
        reforgeStones: state.reforgeStones + bonusBreakthroughStones,
      },
    };
  }

  const rolled = rollSubstatsForRarity(rngCursor, def.rarity);
  return {
    state: {
      ...state,
      rngState: rolled.nextRngState,
      reforgeStones: state.reforgeStones + bonusBreakthroughStones,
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
  if (SUBSTAT_COUNT_BY_RARITY[def.rarity] === 0) {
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

  const rolled = rollSubstatsForRarity(state.rngState, def.rarity);
  return {
    ok: true,
    value: {
      state: {
        ...state,
        rngState: rolled.nextRngState,
        reforgeStones: state.reforgeStones - REROLL_STONE_COST,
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
    stones: ORB_BASE_STONE_REWARD * fortuneMult,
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
        recentKeyTimestampsMs: [],
        furnaceScrollCharge: 0,
        tribulation: null,
        activeOrb: null,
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
