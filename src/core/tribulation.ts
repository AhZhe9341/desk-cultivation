import { computeArtifactModifiers, computeReflectReward, rollBreakthroughLoot } from "./artifacts";
import {
  INJURY_DURATION_SEC,
  REALM_STAGES,
  RETRY_DAMAGE_REDUCTION_CAP,
  RETRY_DAMAGE_REDUCTION_PER_STACK,
  SHIELD_ACTIVE_SEC,
  TRIBULATION_DURATION_SEC,
  TRIBULATION_QI_BUFFER_RATIO,
  WARD_TALISMAN_BARRIER_BONUS,
} from "./constants";
import type { EngineEvent, EngineResult, GameState, RealmStage, StepOutput } from "./types";

const EPSILON = 1e-9;

export function getCurrentStage(state: GameState): RealmStage {
  const stage = REALM_STAGES[state.stageIndex];
  if (stage !== undefined) {
    return stage;
  }
  const fallback = REALM_STAGES[REALM_STAGES.length - 1];
  if (fallback !== undefined) {
    return fallback;
  }
  throw new Error("REALM_STAGES must not be empty.");
}

export function computeRetryDamageMultiplier(retryCount: number): number {
  const clampedStacks = Math.max(0, retryCount);
  const reduction = Math.min(
    RETRY_DAMAGE_REDUCTION_CAP,
    clampedStacks * RETRY_DAMAGE_REDUCTION_PER_STACK,
  );
  return 1 - reduction;
}

/** Begin a 30s tribulation for the current stage, applying barrier multipliers and 10% buffer. */
export function startTribulation(state: GameState, overflowQi: number): StepOutput {
  const stage = getCurrentStage(state);
  const mods = computeArtifactModifiers(state);
  const bufferCap = stage.qiRequired * TRIBULATION_QI_BUFFER_RATIO;
  const bufferedQi = Math.min(bufferCap, Math.max(0, overflowQi));
  const totalDamage = stage.totalDamage * computeRetryDamageMultiplier(state.tribulationRetryCount);
  const useTalisman = state.wardTalismans > 0;
  const talismanMult = useTalisman ? 1 + WARD_TALISMAN_BARRIER_BONUS : 1;
  const startingBarrier = stage.baseBarrier * mods.barrierMultiplier * talismanMult;

  const nextState: GameState = {
    ...state,
    qi: stage.qiRequired,
    wardTalismans: useTalisman ? state.wardTalismans - 1 : state.wardTalismans,
    shieldActiveSec: 0,
    tribulation: {
      stageId: stage.id,
      isMajor: stage.isMajor,
      totalStrikes: stage.strikes,
      strikesLanded: 0,
      totalDamage,
      elapsedSec: 0,
      durationSec: TRIBULATION_DURATION_SEC,
      currentBarrier: startingBarrier,
      bufferedQi,
    },
  };

  return {
    state: nextState,
    events: [
      {
        type: "tribulationStarted",
        stageId: stage.id,
        isMajor: stage.isMajor,
        strikes: stage.strikes,
        totalDamage,
      },
    ],
  };
}

/** Add barrier strength from effective (within soft cap) keystrokes during tribulation. */
export function addTribulationKeyBarrier(state: GameState, effectiveKeys: number): GameState {
  if (state.tribulation === null || effectiveKeys <= 0) {
    return state;
  }
  const stage = getCurrentStage(state);
  const mods = computeArtifactModifiers(state);
  const barrierGain = effectiveKeys * stage.keyBarrierGain * mods.tribulationKeyBarrierMultiplier;
  return {
    ...state,
    tribulation: {
      ...state.tribulation,
      currentBarrier: state.tribulation.currentBarrier + barrierGain,
    },
  };
}

/** Buffer Qi gained during active tribulation, enforcing the 10% stage-threshold ceiling. */
export function bufferTribulationQi(
  state: GameState,
  amount: number,
  source: "key" | "click" | "scroll" | "idle" | "orb" | "encounter",
  isCrit = false,
): { readonly state: GameState; readonly gained: number; readonly events: EngineEvent[] } {
  const trib = state.tribulation;
  if (trib === null || amount <= 0) {
    return { state, gained: 0, events: [] };
  }
  const stage = getCurrentStage(state);
  const bufferCap = stage.qiRequired * TRIBULATION_QI_BUFFER_RATIO;
  const room = Math.max(0, bufferCap - trib.bufferedQi);
  const gained = Math.min(room, amount);
  if (gained <= 0) {
    return { state, gained: 0, events: [] };
  }
  return {
    state: {
      ...state,
      tribulation: { ...trib, bufferedQi: trib.bufferedQi + gained },
      dailyMerit: { ...state.dailyMerit, qiGained: state.dailyMerit.qiGained + gained },
      lifetimeStats: {
        ...state.lifetimeStats,
        totalQiGained: state.lifetimeStats.totalQiGained + gained,
      },
    },
    gained,
    events: [{ type: "qiGained", amount: gained, source, isCrit }],
  };
}

/** Advance active tribulation timer, land due strikes, apply shield/reflect, and resolve. */
export function advanceTribulation(state: GameState, dtSec: number): StepOutput {
  const trib = state.tribulation;
  if (trib === null || dtSec <= 0) {
    return { state, events: [] };
  }

  const stage = getCurrentStage(state);
  const mods = computeArtifactModifiers(state);
  const reflectReward = computeReflectReward(state);
  const strikeInterval = trib.durationSec / trib.totalStrikes;
  const baseStrikeDamage = trib.totalDamage / trib.totalStrikes;
  const startElapsed = trib.elapsedSec;
  const targetElapsed = Math.min(trib.durationSec, startElapsed + dtSec);

  let strikesLanded = trib.strikesLanded;
  let currentBarrier = trib.currentBarrier;
  let shieldActiveSec = state.shieldActiveSec;
  let bufferedQi = trib.bufferedQi;
  let spiritStones = state.spiritStones;
  let dailyQi = state.dailyMerit.qiGained;
  let dailyStones = state.dailyMerit.stonesGained;
  let totalQiGained = state.lifetimeStats.totalQiGained;
  const events: EngineEvent[] = [];

  while (strikesLanded < trib.totalStrikes) {
    const strikeTime = (strikesLanded + 1) * strikeInterval;
    if (targetElapsed + EPSILON < strikeTime) {
      break;
    }

    const timeToStrike = Math.max(0, strikeTime - startElapsed);
    const shieldBlocked = shieldActiveSec > 0 && timeToStrike <= shieldActiveSec + EPSILON;
    const damage = shieldBlocked
      ? baseStrikeDamage * (1 - mods.shieldDamageReduction)
      : baseStrikeDamage;
    if (shieldBlocked) {
      shieldActiveSec = 0;
    }

    currentBarrier -= damage;
    strikesLanded += 1;
    events.push({
      type: "tribulationStrike",
      index: strikesLanded,
      damage,
      shieldBlocked,
      remainingBarrier: Math.max(0, currentBarrier),
    });

    if (currentBarrier < -EPSILON) {
      events.push({
        type: "tribulationResolved",
        passed: false,
        nextStageId: stage.id,
      });
      return {
        state: {
          ...state,
          qi: stage.qiRequired,
          spiritStones,
          tribulation: null,
          shieldActiveSec: 0,
          injuryRemainingSec: INJURY_DURATION_SEC,
          tribulationRetryCount: state.tribulationRetryCount + 1,
          dailyMerit: {
            ...state.dailyMerit,
            qiGained: dailyQi,
            stonesGained: dailyStones,
            tribulationsFailed: state.dailyMerit.tribulationsFailed + 1,
          },
          lifetimeStats: {
            ...state.lifetimeStats,
            totalQiGained,
            totalTribulationsFailed: state.lifetimeStats.totalTribulationsFailed + 1,
          },
        },
        events,
      };
    }

    if (reflectReward.qi > 0) {
      // Lightning Ward reflect rewards bypass the 10% pulse buffer cap on survived strikes.
      bufferedQi += reflectReward.qi;
      spiritStones += reflectReward.stones;
      dailyQi += reflectReward.qi;
      dailyStones += reflectReward.stones;
      totalQiGained += reflectReward.qi;
      events.push({ type: "qiGained", amount: reflectReward.qi, source: "reflect", isCrit: false });
    }
  }

  if (strikesLanded >= trib.totalStrikes) {
    const isFinalStage = state.stageIndex >= REALM_STAGES.length - 1;
    const nextStageIndex = isFinalStage ? state.stageIndex : state.stageIndex + 1;
    const nextStage = REALM_STAGES[nextStageIndex] ?? stage;
    const cycleDurationMs = Math.max(
      0,
      state.lastTickMs - state.lifetimeStats.currentCycleStartedAtMs,
    );
    const nextFastest =
      isFinalStage && !state.isAscensionReady
        ? state.lifetimeStats.fastestAscensionMs === null
          ? cycleDurationMs
          : Math.min(state.lifetimeStats.fastestAscensionMs, cycleDurationMs)
        : state.lifetimeStats.fastestAscensionMs;

    const preLootState: GameState = {
      ...state,
      stageIndex: nextStageIndex,
      isAscensionReady: isFinalStage ? true : state.isAscensionReady,
      qi: bufferedQi,
      spiritStones,
      tribulation: null,
      tribulationRetryCount: 0,
      shieldActiveSec: 0,
      dailyMerit: {
        ...state.dailyMerit,
        qiGained: dailyQi,
        stonesGained: dailyStones,
        tribulationsPassed: state.dailyMerit.tribulationsPassed + 1,
      },
      lifetimeStats: {
        ...state.lifetimeStats,
        totalQiGained,
        totalTribulationsPassed: state.lifetimeStats.totalTribulationsPassed + 1,
        fastestAscensionMs: nextFastest,
      },
    };
    const loot = rollBreakthroughLoot(preLootState, stage, state.stageIndex);
    events.push(
      loot.droppedArtifactId !== undefined
        ? {
            type: "tribulationResolved",
            passed: true,
            nextStageId: nextStage.id,
            droppedArtifactId: loot.droppedArtifactId,
          }
        : {
            type: "tribulationResolved",
            passed: true,
            nextStageId: nextStage.id,
          },
    );
    return { state: loot.state, events };
  }

  return {
    state: {
      ...state,
      spiritStones,
      shieldActiveSec: shieldActiveSec > 0 ? Math.max(0, shieldActiveSec - dtSec) : 0,
      tribulation: {
        ...trib,
        elapsedSec: targetElapsed,
        strikesLanded,
        currentBarrier,
        bufferedQi,
      },
      dailyMerit: {
        ...state.dailyMerit,
        qiGained: dailyQi,
        stonesGained: dailyStones,
      },
      lifetimeStats: {
        ...state.lifetimeStats,
        totalQiGained,
      },
    },
    events,
  };
}

/** Activate defensive shield during tribulation (10s base CD, 35% base reduction, 4s duration). */
export function activateShield(state: GameState): EngineResult<StepOutput> {
  if (state.tribulation === null) {
    return {
      ok: false,
      error: {
        code: "INVALID_ACTION",
        message: "Shield can only be activated during an active tribulation.",
      },
    };
  }
  if (state.shieldCooldownSec > 0) {
    return {
      ok: false,
      error: {
        code: "SHIELD_ON_COOLDOWN",
        message: `Shield is on cooldown (${state.shieldCooldownSec.toFixed(1)}s remaining).`,
        details: { remainingSec: state.shieldCooldownSec },
      },
    };
  }

  const mods = computeArtifactModifiers(state);
  return {
    ok: true,
    value: {
      state: {
        ...state,
        shieldCooldownSec: mods.shieldCooldownSec,
        shieldActiveSec: SHIELD_ACTIVE_SEC,
      },
      events: [],
    },
  };
}

/** Retry a failed tribulation once recovery injury has cleared. */
export function retryTribulation(state: GameState): EngineResult<StepOutput> {
  if (state.isAscensionReady) {
    return {
      ok: false,
      error: {
        code: "INVALID_ACTION",
        message: "Final tribulation already cleared.",
      },
    };
  }
  if (state.tribulation !== null) {
    return {
      ok: false,
      error: {
        code: "INVALID_ACTION",
        message: "A tribulation is already in progress.",
      },
    };
  }
  if (state.injuryRemainingSec > 0) {
    return {
      ok: false,
      error: {
        code: "INVALID_ACTION",
        message: `Recovering from injury (${state.injuryRemainingSec.toFixed(1)}s remaining).`,
        details: { remainingSec: state.injuryRemainingSec },
      },
    };
  }
  const stage = getCurrentStage(state);
  if (state.qi < stage.qiRequired) {
    return {
      ok: false,
      error: {
        code: "INVALID_ACTION",
        message: "Qi has not reached the current stage breakthrough threshold.",
        details: { qi: state.qi, qiRequired: stage.qiRequired },
      },
    };
  }
  return { ok: true, value: startTribulation(state, state.qi - stage.qiRequired) };
}
