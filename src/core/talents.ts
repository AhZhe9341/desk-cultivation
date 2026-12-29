import {
  ARTISAN_REDUCED_PITY_THRESHOLD,
  DAO_FRUIT_POINTS_PER_CYCLE,
  MAX_DAO_TALENT_RANK,
  REFORGE_PITY_THRESHOLD,
} from "./constants";
import type {
  DaoTalentDefinition,
  DaoTalentId,
  DaoTalentLevels,
  EngineResult,
  GameState,
  StepOutput,
} from "./types";

export const BREATHING_QI_PER_RANK = 0.04;
export const DREAM_OFFLINE_SEC_PER_RANK = 30 * 60;
export const DREAM_OFFLINE_MULT_PER_RANK = 0.05;
export const THUNDER_BARRIER_PER_RANK = 0.08;
export const THUNDER_SHIELD_RED_PER_RANK = 0.03;
export const ARTISAN_BREAKTHROUGH_STONES_PER_RANK = 20;
export const ARTISAN_PITY_DISCOUNT_RANK = 2;
export const ARTISAN_EXTRA_REFORGE_RANK = 4;

export const DAO_TALENT_DEFINITIONS: readonly DaoTalentDefinition[] = [
  {
    id: "breathingMethod",
    name: "吐纳心法",
    maxRank: MAX_DAO_TALENT_RANK,
    summary: "每级全局灵气 +4%（满级 +20%）",
  },
  {
    id: "dreamScripture",
    name: "大梦心经",
    maxRank: MAX_DAO_TALENT_RANK,
    summary: "每级离线上限 +30 分钟、离线倍率 +5%",
  },
  {
    id: "thunderBody",
    name: "雷劫金身",
    maxRank: MAX_DAO_TALENT_RANK,
    summary: "每级护体罡气 +8%、法宝盾减伤 +3%",
  },
  {
    id: "artisanMaster",
    name: "炼器大师",
    maxRank: MAX_DAO_TALENT_RANK,
    summary: "每级破境 +20 灵石；2 级保底 2 次；4 级破境 +1 重铸石",
  },
];

export interface DaoTalentModifiers {
  readonly globalQiBonus: number;
  readonly offlineMaxSecBonus: number;
  readonly offlineMultiplierBonus: number;
  readonly barrierBonus: number;
  readonly shieldDamageReductionBonus: number;
  readonly breakthroughStonesBonus: number;
  readonly breakthroughReforgeBonus: number;
  readonly reforgePityThreshold: number;
}

export function createDefaultTalents(): DaoTalentLevels {
  return {
    breathingMethod: 0,
    dreamScripture: 0,
    thunderBody: 0,
    artisanMaster: 0,
  };
}

export function getEarnedTalentPoints(reincarnationCycle: number): number {
  if (!Number.isFinite(reincarnationCycle) || reincarnationCycle <= 0) {
    return 0;
  }
  return Math.floor(reincarnationCycle) * DAO_FRUIT_POINTS_PER_CYCLE;
}

export function getSpentTalentPoints(talents: DaoTalentLevels): number {
  return (
    talents.breathingMethod + talents.dreamScripture + talents.thunderBody + talents.artisanMaster
  );
}

export function getAvailableTalentPoints(state: GameState): number {
  const earned = getEarnedTalentPoints(state.reincarnationCycle);
  const spent = getSpentTalentPoints(state.talents);
  return Math.max(0, earned - spent);
}

export function computeTalentModifiers(talents: DaoTalentLevels): DaoTalentModifiers {
  return {
    globalQiBonus: talents.breathingMethod * BREATHING_QI_PER_RANK,
    offlineMaxSecBonus: talents.dreamScripture * DREAM_OFFLINE_SEC_PER_RANK,
    offlineMultiplierBonus: talents.dreamScripture * DREAM_OFFLINE_MULT_PER_RANK,
    barrierBonus: talents.thunderBody * THUNDER_BARRIER_PER_RANK,
    shieldDamageReductionBonus: talents.thunderBody * THUNDER_SHIELD_RED_PER_RANK,
    breakthroughStonesBonus: talents.artisanMaster * ARTISAN_BREAKTHROUGH_STONES_PER_RANK,
    breakthroughReforgeBonus: talents.artisanMaster >= ARTISAN_EXTRA_REFORGE_RANK ? 1 : 0,
    reforgePityThreshold:
      talents.artisanMaster >= ARTISAN_PITY_DISCOUNT_RANK
        ? ARTISAN_REDUCED_PITY_THRESHOLD
        : REFORGE_PITY_THRESHOLD,
  };
}

export function allocateDaoTalent(
  state: GameState,
  talentId: DaoTalentId,
): EngineResult<StepOutput> {
  const currentRank = state.talents[talentId];
  if (currentRank >= MAX_DAO_TALENT_RANK) {
    return {
      ok: false,
      error: {
        code: "TALENT_MAXED",
        message: `道果天赋 ${talentId} 已达满级 (${MAX_DAO_TALENT_RANK})。`,
        details: { talentId, currentRank },
      },
    };
  }
  const available = getAvailableTalentPoints(state);
  if (available <= 0) {
    return {
      ok: false,
      error: {
        code: "INSUFFICIENT_TALENT_POINTS",
        message: "可用道果点不足，完成兵解重修可获道果点。",
        details: { available },
      },
    };
  }

  const nextTalents: DaoTalentLevels = {
    ...state.talents,
    [talentId]: currentRank + 1,
  };
  const nextState: GameState = {
    ...state,
    talents: nextTalents,
  };
  return {
    ok: true,
    value: {
      state: nextState,
      events: [
        {
          type: "talentUpdated",
          talents: nextTalents,
          availablePoints: getAvailableTalentPoints(nextState),
        },
      ],
    },
  };
}

export function resetDaoTalents(state: GameState): EngineResult<StepOutput> {
  const nextTalents = createDefaultTalents();
  const nextState: GameState = {
    ...state,
    talents: nextTalents,
  };
  return {
    ok: true,
    value: {
      state: nextState,
      events: [
        {
          type: "talentUpdated",
          talents: nextTalents,
          availablePoints: getAvailableTalentPoints(nextState),
        },
      ],
    },
  };
}
