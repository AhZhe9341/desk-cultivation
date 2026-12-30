import { evaluateAchievements, selectMeritSeal } from "./achievements";
import {
  advanceOrbLifecycle,
  CRIT_BASE_STONES,
  computeArtifactModifiers,
  computeOrbRewards,
  equipArtifact,
  getMeditationThresholdSec,
  processFurnaceScrolls,
  RETURN_HEART_FOCUS_DURATION_SEC,
  reincarnateState,
  rerollArtifactSubstats,
  updateSwordIntentState,
} from "./artifacts";
import {
  AGITATED_CLEAR_SEC,
  ARTIFACT_IDS,
  BASE_IDLE_QI_PER_SEC,
  BASE_KEY_CAP_PER_SEC,
  CLICK_CAP_PER_SEC,
  ENCOUNTER_MIN_INTERVAL_SEC,
  INJURY_QI_MULTIPLIER,
  MAX_MERIT_HISTORY_DAYS,
  ORB_MAX_INTERVAL_SEC,
  ORB_MIN_INTERVAL_SEC,
  OVERFLOW_QI_MULTIPLIER,
  QI_PER_CLICK,
  QI_PER_KEY,
  QI_PER_SCROLL,
  SCROLL_COOLDOWN_SEC,
  STARTER_EQUIPPED,
  TRIBULATION_QI_BUFFER_RATIO,
} from "./constants";
import { advanceEncounterLifecycle, computeEncounterOutcome } from "./encounters";
import { nextRandom, randomRange } from "./rng";
import { buyShopItem } from "./shop";
import { allocateDaoTalent, createDefaultTalents, resetDaoTalents } from "./talents";
import {
  activateShield,
  addTribulationKeyBarrier,
  advanceTribulation,
  bufferTribulationQi,
  getCurrentStage,
  retryTribulation,
  startTribulation,
} from "./tribulation";
import type {
  DailyMerit,
  EncounterChoice,
  EngineAction,
  EngineEvent,
  EngineResult,
  GameState,
  LifetimeStats,
  MeritHistoryEntry,
  StepOutput,
  TickOptions,
  TokenBuckets,
} from "./types";
import { validatePulseBatch } from "./validation";

const DATE_KEY_PATTERN = /^\d{4}-\d{2}-\d{2}$/;
const DEFAULT_SEED = 0x5f3759df;

interface QiCredit {
  readonly source: "key" | "click" | "scroll" | "orb" | "encounter";
  readonly amount: number;
  readonly isCrit: boolean;
}

export interface CreateInitialStateInput {
  readonly nowMs: number;
  readonly dateKey: string;
  readonly seed?: number;
}

function emptyDailyMerit(dateKey: string): DailyMerit {
  return {
    dateKey,
    keys: 0,
    clicks: 0,
    scrolls: 0,
    qiGained: 0,
    stonesGained: 0,
    tribulationsPassed: 0,
    tribulationsFailed: 0,
  };
}

function emptyLifetimeStats(startedAtMs: number): LifetimeStats {
  return {
    totalKeys: 0,
    totalClicks: 0,
    totalScrolls: 0,
    totalQiGained: 0,
    totalTribulationsPassed: 0,
    totalTribulationsFailed: 0,
    encountersResolved: 0,
    fastestAscensionMs: null,
    currentCycleStartedAtMs: startedAtMs,
  };
}

function resolveDailyMeritRollover(
  current: DailyMerit,
  history: readonly MeritHistoryEntry[],
  dateKey?: string,
): { readonly dailyMerit: DailyMerit; readonly meritHistory: readonly MeritHistoryEntry[] } {
  if (dateKey !== undefined && dateKey !== current.dateKey && DATE_KEY_PATTERN.test(dateKey)) {
    const filtered = history.filter((item) => item.dateKey !== current.dateKey);
    const appended = [...filtered, current];
    const trimmed =
      appended.length > MAX_MERIT_HISTORY_DAYS
        ? appended.slice(appended.length - MAX_MERIT_HISTORY_DAYS)
        : appended;
    return {
      dailyMerit: emptyDailyMerit(dateKey),
      meritHistory: trimmed,
    };
  }
  return { dailyMerit: current, meritHistory: history };
}

function computeDtSec(lastTickMs: number, nowMs: number, maxOfflineSec: number): number {
  if (!Number.isFinite(nowMs) || nowMs <= lastTickMs) {
    return 0;
  }
  return Math.min(maxOfflineSec, (nowMs - lastTickMs) / 1000);
}

function refillTokenBuckets(buckets: TokenBuckets, dtSec: number, keyCap: number): TokenBuckets {
  if (dtSec <= 0) {
    return buckets;
  }
  return {
    key: Math.min(keyCap, buckets.key + dtSec * keyCap),
    click: Math.min(CLICK_CAP_PER_SEC, buckets.click + dtSec * CLICK_CAP_PER_SEC),
    scroll: Math.min(1, buckets.scroll + dtSec / SCROLL_COOLDOWN_SEC),
  };
}

function computeIdleQiGain(state: GameState, dtSec: number, isOffline: boolean): number {
  if (dtSec <= 0) {
    return 0;
  }
  const mods = computeArtifactModifiers(state);
  const timeUntilMeditate = state.isMeditating
    ? 0
    : Math.max(0, mods.meditationThresholdSec - state.idleElapsedSec);
  const meditatingSec = Math.max(0, dtSec - timeUntilMeditate);
  if (meditatingSec <= 0) {
    return 0;
  }
  const offlineMult = isOffline ? mods.offlineQiMultiplier : 1;
  const effectiveIdleRate =
    BASE_IDLE_QI_PER_SEC * mods.idleQiMultiplier * mods.globalQiMultiplier * offlineMult;
  const injuredEndSec = Math.min(dtSec, state.injuryRemainingSec);
  const injuredMeditateSec = Math.max(0, injuredEndSec - timeUntilMeditate);
  const healthyMeditateSec = meditatingSec - injuredMeditateSec;
  return (
    injuredMeditateSec * effectiveIdleRate * INJURY_QI_MULTIPLIER +
    healthyMeditateSec * effectiveIdleRate
  );
}

function advanceTimeInternal(
  state: GameState,
  nowMs: number,
  dateKey?: string,
  options?: TickOptions,
): { readonly state: GameState; readonly events: EngineEvent[]; readonly dtSec: number } {
  const isOffline = options?.isOffline === true;
  const mods = computeArtifactModifiers(state);
  const dtSec = computeDtSec(state.lastTickMs, nowMs, mods.offlineMaxSec);
  const nextLastTickMs = Number.isFinite(nowMs)
    ? Math.max(state.lastTickMs, nowMs)
    : state.lastTickMs;
  const events: EngineEvent[] = [];

  const rollover = resolveDailyMeritRollover(state.dailyMerit, state.meritHistory, dateKey);
  let dailyMerit = rollover.dailyMerit;
  const meritHistory = rollover.meritHistory;

  if (dtSec <= 0) {
    if (dailyMerit === state.dailyMerit && nextLastTickMs === state.lastTickMs) {
      return { state, events, dtSec: 0 };
    }
    return {
      state: { ...state, lastTickMs: nextLastTickMs, dailyMerit, meritHistory },
      events,
      dtSec: 0,
    };
  }

  const nextAgitatedRemainingSec = Math.max(0, state.agitatedRemainingSec - dtSec);
  const nextIsAgitated = state.isAgitated && nextAgitatedRemainingSec > 0;
  if (state.isAgitated && !nextIsAgitated) {
    events.push({ type: "agitatedChanged", isAgitated: false });
  }

  const orbStep = advanceOrbLifecycle(
    state,
    dtSec,
    nextLastTickMs,
    mods.orbFrequencyMultiplier,
    !isOffline,
  );
  events.push(...orbStep.events);

  const encStep = advanceEncounterLifecycle(
    { ...state, rngState: orbStep.rngState },
    dtSec,
    nextLastTickMs,
    !isOffline,
  );
  events.push(...encStep.events);

  const sharedBuckets = refillTokenBuckets(state.tokenBuckets, dtSec, mods.keyCapPerSec);
  const nextReturnFocusRemainingSec = Math.max(0, state.returnFocusRemainingSec - dtSec);
  const nextIncenseRemainingSec = Math.max(0, state.incenseRemainingSec - dtSec);

  if (state.tribulation !== null) {
    const preTribState: GameState = {
      ...state,
      lastTickMs: nextLastTickMs,
      rngState: encStep.rngState,
      activeOrb: orbStep.activeOrb,
      nextOrbCountdownSec: orbStep.nextOrbCountdownSec,
      activeEncounter: encStep.activeEncounter,
      nextEncounterCountdownSec: encStep.nextEncounterCountdownSec,
      isAgitated: nextIsAgitated,
      agitatedRemainingSec: nextIsAgitated ? nextAgitatedRemainingSec : 0,
      shieldCooldownSec: Math.max(0, state.shieldCooldownSec - dtSec),
      swordIntentRemainingSec: Math.max(0, state.swordIntentRemainingSec - dtSec),
      returnFocusRemainingSec: nextReturnFocusRemainingSec,
      incenseRemainingSec: nextIncenseRemainingSec,
      tokenBuckets: sharedBuckets,
      dailyMerit,
      meritHistory,
    };
    const tribStep = advanceTribulation(preTribState, dtSec);
    events.push(...tribStep.events);
    return { state: tribStep.state, events, dtSec };
  }

  const idleQi = computeIdleQiGain(state, dtSec, isOffline);
  const nextIdleElapsedSec = state.idleElapsedSec + dtSec;
  const nextIsMeditating =
    state.isMeditating || nextIdleElapsedSec >= getMeditationThresholdSec(state);

  let nextState: GameState = {
    ...state,
    lastTickMs: nextLastTickMs,
    rngState: encStep.rngState,
    activeOrb: orbStep.activeOrb,
    nextOrbCountdownSec: orbStep.nextOrbCountdownSec,
    activeEncounter: encStep.activeEncounter,
    nextEncounterCountdownSec: encStep.nextEncounterCountdownSec,
    isMeditating: nextIsMeditating,
    idleElapsedSec: nextIdleElapsedSec,
    isAgitated: nextIsAgitated,
    agitatedRemainingSec: nextIsAgitated ? nextAgitatedRemainingSec : 0,
    injuryRemainingSec: Math.max(0, state.injuryRemainingSec - dtSec),
    shieldCooldownSec: Math.max(0, state.shieldCooldownSec - dtSec),
    shieldActiveSec: Math.max(0, state.shieldActiveSec - dtSec),
    swordIntentRemainingSec: Math.max(0, state.swordIntentRemainingSec - dtSec),
    returnFocusRemainingSec: nextReturnFocusRemainingSec,
    incenseRemainingSec: nextIncenseRemainingSec,
    tokenBuckets: sharedBuckets,
    dailyMerit,
    meritHistory,
  };

  if (idleQi > 0) {
    const stage = getCurrentStage(nextState);
    const maxAllowedTotal = stage.qiRequired * (1 + TRIBULATION_QI_BUFFER_RATIO);
    const canAutoStart =
      !state.isAscensionReady && state.injuryRemainingSec === 0 && state.qi < stage.qiRequired;
    const rawNextQi = state.qi + idleQi;
    if (canAutoStart && rawNextQi >= stage.qiRequired) {
      const overflow = rawNextQi - stage.qiRequired;
      const credited =
        stage.qiRequired -
        state.qi +
        Math.min(stage.qiRequired * TRIBULATION_QI_BUFFER_RATIO, overflow);
      dailyMerit = { ...dailyMerit, qiGained: dailyMerit.qiGained + credited };
      const nextLifetime: LifetimeStats = {
        ...nextState.lifetimeStats,
        totalQiGained: nextState.lifetimeStats.totalQiGained + credited,
      };
      events.push({ type: "qiGained", amount: credited, source: "idle", isCrit: false });
      const started = startTribulation(
        { ...nextState, dailyMerit, lifetimeStats: nextLifetime },
        overflow,
      );
      events.push(...started.events);
      nextState = started.state;
    } else if (!state.isAscensionReady) {
      // Clamp pre-ascension Qi at 1.1x (injured or awaiting retry) so retry never drops Qi.
      const credited = Math.min(Math.max(0, maxAllowedTotal - state.qi), idleQi);
      if (credited > 0) {
        dailyMerit = { ...dailyMerit, qiGained: dailyMerit.qiGained + credited };
        nextState = {
          ...nextState,
          qi: state.qi + credited,
          dailyMerit,
          lifetimeStats: {
            ...nextState.lifetimeStats,
            totalQiGained: nextState.lifetimeStats.totalQiGained + credited,
          },
        };
        events.push({ type: "qiGained", amount: credited, source: "idle", isCrit: false });
      }
    } else {
      dailyMerit = { ...dailyMerit, qiGained: dailyMerit.qiGained + idleQi };
      events.push({ type: "qiGained", amount: idleQi, source: "idle", isCrit: false });
      nextState = {
        ...nextState,
        qi: rawNextQi,
        dailyMerit,
        lifetimeStats: {
          ...nextState.lifetimeStats,
          totalQiGained: nextState.lifetimeStats.totalQiGained + idleQi,
        },
      };
    }
  }

  return { state: nextState, events, dtSec };
}

/** Create a fresh new-game state with starter common artifacts and deterministic PRNG seed. */
export function createInitialState(input: CreateInitialStateInput): GameState {
  const safeNowMs = Number.isFinite(input.nowMs) && input.nowMs >= 0 ? input.nowMs : 0;
  const seed = (input.seed ?? DEFAULT_SEED) >>> 0;
  const orbRoll = randomRange(seed, ORB_MIN_INTERVAL_SEC, ORB_MAX_INTERVAL_SEC);

  return {
    stageIndex: 0,
    isAscensionReady: false,
    qi: 0,
    spiritStones: 0,
    reforgeStones: 0,
    wardTalismans: 0,
    incenseRemainingSec: 0,
    reincarnationCycle: 0,
    lastBatchId: 0,
    lastTickMs: safeNowMs,
    rngState: orbRoll.nextState,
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
    reforgePityCount: 0,
    nextOrbCountdownSec: orbRoll.value,
    nextEncounterCountdownSec: ENCOUNTER_MIN_INTERVAL_SEC,
    tokenBuckets: {
      key: BASE_KEY_CAP_PER_SEC,
      click: CLICK_CAP_PER_SEC,
      scroll: 1,
    },
    equipped: { ...STARTER_EQUIPPED },
    ownedArtifacts: {
      [ARTIFACT_IDS.bambooSword]: { id: ARTIFACT_IDS.bambooSword, substats: [] },
      [ARTIFACT_IDS.warmWhiteJade]: { id: ARTIFACT_IDS.warmWhiteJade, substats: [] },
      [ARTIFACT_IDS.spiritGrassPendant]: { id: ARTIFACT_IDS.spiritGrassPendant, substats: [] },
    },
    tribulation: null,
    activeOrb: null,
    activeEncounter: null,
    talents: createDefaultTalents(),
    unlockedAchievements: [],
    selectedSealId: null,
    dailyMerit: emptyDailyMerit(input.dateKey),
    meritHistory: [],
    lifetimeStats: emptyLifetimeStats(safeNowMs),
  };
}

/** Reset batchId cursor when host restarts input-pulse numbering from 1. */
export function resetBatchCursor(state: GameState): GameState {
  if (state.lastBatchId === 0) {
    return state;
  }
  return { ...state, lastBatchId: 0 };
}

/** Advance timers, token buckets, meditation idle Qi, orbs, encounters, tribulation, and rollover. */
export function tick(
  state: GameState,
  nowMs: number,
  dateKey?: string,
  options?: TickOptions,
): StepOutput {
  const advanced = advanceTimeInternal(state, nowMs, dateKey, options);
  const achieved = evaluateAchievements(advanced.state);
  return { state: achieved.state, events: [...advanced.events, ...achieved.events] };
}

function applyQiDuringTribulation(
  state: GameState,
  sources: readonly QiCredit[],
  fullKeys: number,
): { readonly state: GameState; readonly events: EngineEvent[] } {
  let nextState = addTribulationKeyBarrier(state, fullKeys);
  const events: EngineEvent[] = [];
  for (const item of sources) {
    const buffered = bufferTribulationQi(nextState, item.amount, item.source, item.isCrit);
    nextState = buffered.state;
    events.push(...buffered.events);
  }
  return { state: nextState, events };
}

function applyQiOutsideTribulation(
  state: GameState,
  sources: readonly QiCredit[],
  hasTrigger: boolean,
): { readonly state: GameState; readonly events: EngineEvent[] } {
  const stage = getCurrentStage(state);
  const events: EngineEvent[] = [];

  if (state.isAscensionReady) {
    let totalGain = 0;
    for (const item of sources) {
      if (item.amount > 0) {
        totalGain += item.amount;
        events.push({
          type: "qiGained",
          amount: item.amount,
          source: item.source,
          isCrit: item.isCrit,
        });
      }
    }
    return {
      state: {
        ...state,
        qi: state.qi + totalGain,
        dailyMerit: { ...state.dailyMerit, qiGained: state.dailyMerit.qiGained + totalGain },
        lifetimeStats: {
          ...state.lifetimeStats,
          totalQiGained: state.lifetimeStats.totalQiGained + totalGain,
        },
      },
      events,
    };
  }

  const maxAllowedTotal = stage.qiRequired * (1 + TRIBULATION_QI_BUFFER_RATIO);
  let remainingRoom = Math.max(0, maxAllowedTotal - state.qi);
  let nextQi = state.qi;
  let totalGain = 0;

  for (const item of sources) {
    if (item.amount <= 0) {
      continue;
    }
    const credited = Math.min(remainingRoom, item.amount);
    if (credited <= 0) {
      continue;
    }
    remainingRoom -= credited;
    nextQi += credited;
    totalGain += credited;
    events.push({
      type: "qiGained",
      amount: credited,
      source: item.source,
      isCrit: item.isCrit,
    });
  }

  const updated: GameState = {
    ...state,
    qi: nextQi,
    dailyMerit: { ...state.dailyMerit, qiGained: state.dailyMerit.qiGained + totalGain },
    lifetimeStats: {
      ...state.lifetimeStats,
      totalQiGained: state.lifetimeStats.totalQiGained + totalGain,
    },
  };

  const canBreakthrough = state.injuryRemainingSec === 0;
  if (
    canBreakthrough &&
    updated.qi >= stage.qiRequired &&
    (hasTrigger || state.qi < stage.qiRequired)
  ) {
    const started = startTribulation(updated, updated.qi - stage.qiRequired);
    events.push(...started.events);
    return { state: started.state, events };
  }

  return { state: updated, events };
}

function clickActiveOrb(state: GameState, orbId: string): EngineResult<StepOutput> {
  const orb = state.activeOrb;
  if (orb === null || orb.orbId !== orbId || state.lastTickMs >= orb.expiresAtMs) {
    return {
      ok: false,
      error: {
        code: "INVALID_ACTION",
        message: "Spirit orb is missing, mismatched, or expired.",
        details: { orbId },
      },
    };
  }

  const reward = computeOrbRewards(state);
  const injuryMult = state.injuryRemainingSec > 0 ? INJURY_QI_MULTIPLIER : 1;
  const qiAmount = reward.qi * injuryMult;

  const clearedState: GameState = {
    ...state,
    activeOrb: null,
    spiritStones: state.spiritStones + reward.stones,
    dailyMerit: {
      ...state.dailyMerit,
      stonesGained: state.dailyMerit.stonesGained + reward.stones,
    },
  };

  const credit: QiCredit = { source: "orb", amount: qiAmount, isCrit: false };
  const applied =
    clearedState.tribulation !== null
      ? applyQiDuringTribulation(clearedState, [credit], 0)
      : applyQiOutsideTribulation(clearedState, [credit], true);

  return { ok: true, value: applied };
}

function resolveEncounterAction(
  state: GameState,
  encounterId: string,
  choice: EncounterChoice,
): EngineResult<StepOutput> {
  const mods = computeArtifactModifiers(state);
  const outcomeRes = computeEncounterOutcome(
    state,
    encounterId,
    choice,
    mods.globalQiMultiplier,
    mods.idleQiMultiplier,
    mods.stoneRewardMultiplier,
  );
  if (!outcomeRes.ok) {
    return outcomeRes;
  }

  const outcome = outcomeRes.value;
  const events: EngineEvent[] = [];
  const shouldClearAgitation = outcome.clearAgitation && state.isAgitated;
  if (shouldClearAgitation) {
    events.push({ type: "agitatedChanged", isAgitated: false });
  }

  const nextBase: GameState = {
    ...state,
    activeEncounter: null,
    spiritStones: state.spiritStones + outcome.stonesGained,
    reforgeStones: state.reforgeStones + outcome.reforgeStonesGained,
    reforgePityCount: state.reforgePityCount + outcome.pityGain,
    isAgitated: shouldClearAgitation ? false : state.isAgitated,
    agitatedRemainingSec: shouldClearAgitation ? 0 : state.agitatedRemainingSec,
    dailyMerit: {
      ...state.dailyMerit,
      stonesGained: state.dailyMerit.stonesGained + outcome.stonesGained,
    },
    lifetimeStats: {
      ...state.lifetimeStats,
      encountersResolved: state.lifetimeStats.encountersResolved + 1,
    },
  };

  const credits: QiCredit[] =
    outcome.qiAmount > 0 ? [{ source: "encounter", amount: outcome.qiAmount, isCrit: false }] : [];
  const applied =
    credits.length > 0
      ? nextBase.tribulation !== null
        ? applyQiDuringTribulation(nextBase, credits, 0)
        : applyQiOutsideTribulation(nextBase, credits, true)
      : { state: nextBase, events: [] };

  const actualQi = applied.events
    .filter((ev) => ev.type === "qiGained")
    .reduce((sum, ev) => sum + ev.amount, 0);

  events.push(...applied.events);
  events.push({
    type: "encounterResolved",
    encounterId,
    kind: outcome.kind,
    choice,
    qiGained: actualQi,
    stonesGained: outcome.stonesGained,
    reforgeStonesGained: outcome.reforgeStonesGained,
  });

  return { ok: true, value: { state: applied.state, events } };
}

/** Validate and apply a read-only input pulse batch with idempotency, soft caps, and artifacts. */
export function applyPulseBatch(
  state: GameState,
  rawBatch: unknown,
  dateKey?: string,
): EngineResult<StepOutput> {
  const parsed = validatePulseBatch(rawBatch);
  if (!parsed.ok) {
    return parsed;
  }

  const batch = parsed.value;
  if (batch.batchId <= state.lastBatchId) {
    return {
      ok: false,
      error: {
        code: "DUPLICATE_BATCH",
        message: `batchId ${batch.batchId} already processed (lastBatchId=${state.lastBatchId}).`,
        details: { batchId: batch.batchId, lastBatchId: state.lastBatchId },
      },
    };
  }

  const advanced = advanceTimeInternal(state, batch.timestampMs, dateKey);
  const current = advanced.state;
  const events = advanced.events;

  const hasInput = batch.keys > 0 || batch.clicks > 0 || batch.scrolls > 0;
  const triggeredReturnFocus =
    hasInput && current.isMeditating && current.equipped.jade === ARTIFACT_IDS.returnHeartJade;
  const nextReturnFocusRemainingSec = triggeredReturnFocus
    ? RETURN_HEART_FOCUS_DURATION_SEC
    : current.returnFocusRemainingSec;

  const intentState = updateSwordIntentState(current, batch.keys, current.lastTickMs);
  const mods = computeArtifactModifiers(
    current,
    intentState.swordIntentRemainingSec > 0,
    nextReturnFocusRemainingSec > 0,
  );
  const injuryMultiplier = current.injuryRemainingSec > 0 ? INJURY_QI_MULTIPLIER : 1;

  const fullKeys = Math.min(batch.keys, current.tokenBuckets.key);
  const overflowKeys = batch.keys - fullKeys;
  const keyQi =
    (fullKeys + overflowKeys * OVERFLOW_QI_MULTIPLIER) *
    QI_PER_KEY *
    mods.keyQiMultiplier *
    mods.globalQiMultiplier *
    injuryMultiplier;

  const fullClicks = Math.min(batch.clicks, current.tokenBuckets.click);
  const overflowClicks = batch.clicks - fullClicks;
  const clickQi =
    (fullClicks + overflowClicks * OVERFLOW_QI_MULTIPLIER) *
    QI_PER_CLICK *
    mods.clickScrollQiMultiplier *
    mods.globalQiMultiplier *
    injuryMultiplier;

  // Scroll overflow beyond the 250ms cooldown period is ignored rather than credited at 10%.
  const fullScrolls = Math.min(batch.scrolls, current.tokenBuckets.scroll);
  const scrollQi =
    fullScrolls *
    QI_PER_SCROLL *
    mods.clickScrollQiMultiplier *
    mods.globalQiMultiplier *
    injuryMultiplier;

  const furnace = processFurnaceScrolls(current, fullScrolls, mods.hasCrimsonFurnace);

  let rngCursor = current.rngState;
  const critCredits: QiCredit[] = [];
  let critStones = 0;
  const critRolls = mods.critChance > 0 ? Math.floor(fullKeys) : 0;
  for (let i = 0; i < critRolls; i += 1) {
    const roll = nextRandom(rngCursor);
    rngCursor = roll.nextState;
    if (roll.value < mods.critChance) {
      const singleCritQi =
        mods.critQiBonus * mods.critRewardMultiplier * mods.globalQiMultiplier * injuryMultiplier;
      if (singleCritQi > 0) {
        critCredits.push({ source: "key", amount: singleCritQi, isCrit: true });
      }
      critStones += Math.round(CRIT_BASE_STONES * mods.critRewardMultiplier);
    }
  }

  const didOverflow = overflowKeys > 0 || overflowClicks > 0;
  const nextIsAgitated = didOverflow ? true : current.isAgitated;
  const nextAgitatedRemainingSec = didOverflow ? AGITATED_CLEAR_SEC : current.agitatedRemainingSec;
  if (didOverflow && !current.isAgitated) {
    events.push({ type: "agitatedChanged", isAgitated: true });
  }

  const bonusStones = furnace.stonesGained + critStones;
  const baseState: GameState = {
    ...current,
    lastBatchId: batch.batchId,
    rngState: rngCursor,
    spiritStones: current.spiritStones + bonusStones,
    isMeditating: hasInput ? false : current.isMeditating,
    idleElapsedSec: hasInput ? 0 : current.idleElapsedSec,
    isAgitated: nextIsAgitated,
    agitatedRemainingSec: nextAgitatedRemainingSec,
    swordIntentRemainingSec: intentState.swordIntentRemainingSec,
    returnFocusRemainingSec: nextReturnFocusRemainingSec,
    recentKeyTimestampsMs: intentState.recentKeyTimestampsMs,
    furnaceScrollCharge: furnace.nextCharge,
    tokenBuckets: {
      key: current.tokenBuckets.key - fullKeys,
      click: current.tokenBuckets.click - fullClicks,
      scroll: current.tokenBuckets.scroll - fullScrolls,
    },
    dailyMerit: {
      ...current.dailyMerit,
      keys: current.dailyMerit.keys + batch.keys,
      clicks: current.dailyMerit.clicks + batch.clicks,
      scrolls: current.dailyMerit.scrolls + batch.scrolls,
      stonesGained: current.dailyMerit.stonesGained + bonusStones,
    },
    lifetimeStats: {
      ...current.lifetimeStats,
      totalKeys: current.lifetimeStats.totalKeys + batch.keys,
      totalClicks: current.lifetimeStats.totalClicks + batch.clicks,
      totalScrolls: current.lifetimeStats.totalScrolls + batch.scrolls,
    },
  };

  const sources: QiCredit[] = [
    { source: "key", amount: keyQi, isCrit: false },
    { source: "click", amount: clickQi, isCrit: false },
    { source: "scroll", amount: scrollQi, isCrit: false },
  ];
  sources.push(...critCredits);

  const applied =
    baseState.tribulation !== null
      ? applyQiDuringTribulation(baseState, sources, fullKeys)
      : applyQiOutsideTribulation(baseState, sources, hasInput);

  const achieved = evaluateAchievements(applied.state);
  events.push(...applied.events, ...achieved.events);
  return { ok: true, value: { state: achieved.state, events } };
}

/** Dispatch player-triggered domain actions across tribulation, artifacts, shop, and cycle. */
export function dispatchAction(state: GameState, action: EngineAction): EngineResult<StepOutput> {
  let result: EngineResult<StepOutput>;
  switch (action.type) {
    case "ACTIVATE_SHIELD":
      result = activateShield(state);
      break;
    case "RETRY_TRIBULATION":
      result = retryTribulation(state);
      break;
    case "EQUIP_ARTIFACT":
      result = equipArtifact(state, action.slot, action.artifactId);
      break;
    case "CLICK_ORB":
      result = clickActiveOrb(state, action.orbId);
      break;
    case "RESOLVE_ENCOUNTER":
      result = resolveEncounterAction(state, action.encounterId, action.choice);
      break;
    case "REROLL_SUBSTATS":
      result = rerollArtifactSubstats(state, action.artifactId, action.lockedIndex);
      break;
    case "BUY_SHOP_ITEM":
      result = buyShopItem(state, action.itemId);
      break;
    case "SELECT_MERIT_SEAL":
      result = selectMeritSeal(state, action.sealId);
      break;
    case "ALLOCATE_TALENT":
      result = allocateDaoTalent(state, action.talentId);
      break;
    case "RESET_TALENTS":
      result = resetDaoTalents(state);
      break;
    case "REINCARNATE":
      result = reincarnateState(state);
      break;
  }
  if (!result.ok) {
    return result;
  }
  const achieved = evaluateAchievements(result.value.state);
  if (achieved.events.length === 0) {
    return result;
  }
  return {
    ok: true,
    value: {
      state: achieved.state,
      events: [...result.value.events, ...achieved.events],
    },
  };
}
