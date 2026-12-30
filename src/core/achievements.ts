import { ARTIFACTS } from "./constants";
import type {
  AchievementDefinition,
  AchievementId,
  EngineEvent,
  EngineResult,
  GameState,
  StepOutput,
} from "./types";

export const ACHIEVEMENT_DEFINITIONS: readonly AchievementDefinition[] = [
  {
    id: "first_breakthrough",
    name: "初窥门径",
    condition: "累计渡劫成功至少 1 次",
    sealText: "初入仙途",
  },
  {
    id: "daily_ten_thousand",
    name: "键破万卷",
    condition: "单日击键达到 10,000 次",
    sealText: "键破万卷",
  },
  {
    id: "artifact_half",
    name: "藏器半壁",
    condition: "法宝图鉴收集达到 8 件",
    sealText: "百宝初成",
  },
  {
    id: "artifact_full",
    name: "万宝归宗",
    condition: "集齐全部 15 件法宝",
    sealText: "万宝归宗",
  },
  {
    id: "encounter_adept",
    name: "机缘深厚",
    condition: "累计处置奇遇至少 5 次",
    sealText: "天命所归",
  },
  {
    id: "stone_tycoon",
    name: "灵石盈仓",
    condition: "持有灵石达到 1,000 枚",
    sealText: "富甲仙门",
  },
  {
    id: "ascended_once",
    name: "金丹大成",
    condition: "首次通关金丹圆满渡劫",
    sealText: "工位飞升",
  },
  {
    id: "reincarnated_sage",
    name: "轮回重修",
    condition: "完成至少 1 次兵解重修",
    sealText: "大道重修",
  },
];

export const ACHIEVEMENTS_BY_ID: Readonly<Record<string, AchievementDefinition>> =
  Object.fromEntries(ACHIEVEMENT_DEFINITIONS.map((def) => [def.id, def]));

function isAchievementSatisfied(state: GameState, id: AchievementId): boolean {
  switch (id) {
    case "first_breakthrough":
      return (
        state.lifetimeStats.totalTribulationsPassed >= 1 || state.dailyMerit.tribulationsPassed >= 1
      );
    case "daily_ten_thousand":
      return state.dailyMerit.keys >= 10_000;
    case "artifact_half":
      return Object.keys(state.ownedArtifacts).length >= 8;
    case "artifact_full":
      return Object.keys(state.ownedArtifacts).length >= ARTIFACTS.length;
    case "encounter_adept":
      return state.lifetimeStats.encountersResolved >= 5;
    case "stone_tycoon":
      return state.spiritStones >= 1000;
    case "ascended_once":
      return state.isAscensionReady || state.reincarnationCycle >= 1;
    case "reincarnated_sage":
      return state.reincarnationCycle >= 1;
  }
}

/** Monotonically unlock any newly satisfied achievements without mutating existing unlocks. */
export function evaluateAchievements(state: GameState): StepOutput {
  const existing = new Set<AchievementId>(state.unlockedAchievements);
  const newlyUnlocked: AchievementDefinition[] = [];

  for (const def of ACHIEVEMENT_DEFINITIONS) {
    if (!existing.has(def.id) && isAchievementSatisfied(state, def.id)) {
      existing.add(def.id);
      newlyUnlocked.push(def);
    }
  }

  if (newlyUnlocked.length === 0) {
    return { state, events: [] };
  }

  const ordered = ACHIEVEMENT_DEFINITIONS.filter((def) => existing.has(def.id)).map(
    (def) => def.id,
  );
  const events: EngineEvent[] = newlyUnlocked.map((def) => ({
    type: "achievementUnlocked",
    achievementId: def.id,
    name: def.name,
    sealText: def.sealText,
  }));

  return {
    state: {
      ...state,
      unlockedAchievements: ordered,
    },
    events,
  };
}

/** Select an unlocked custom 4-char cinnabar seal (or `null` to restore automatic seal). */
export function selectMeritSeal(
  state: GameState,
  sealId: AchievementId | null,
): EngineResult<StepOutput> {
  if (sealId !== null && !state.unlockedAchievements.includes(sealId)) {
    return {
      ok: false,
      error: {
        code: "INVALID_ACTION",
        message: "该功德印章尚未解锁。",
        details: { sealId },
      },
    };
  }
  return {
    ok: true,
    value: {
      state: { ...state, selectedSealId: sealId },
      events: [],
    },
  };
}

/** Resolve the custom seal text when an unlocked seal is selected, otherwise `null`. */
export function getSelectedSealText(state: GameState): string | null {
  if (state.selectedSealId === null) {
    return null;
  }
  if (!state.unlockedAchievements.includes(state.selectedSealId)) {
    return null;
  }
  return ACHIEVEMENTS_BY_ID[state.selectedSealId]?.sealText ?? null;
}
