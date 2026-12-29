import {
  BASE_IDLE_QI_PER_SEC,
  ENCOUNTER_LIFETIME_SEC,
  ENCOUNTER_MAX_INTERVAL_SEC,
  ENCOUNTER_MIN_INTERVAL_SEC,
  INJURY_QI_MULTIPLIER,
} from "./constants";
import { randomInt, randomRange } from "./rng";
import type {
  ActiveEncounter,
  EncounterChoice,
  EncounterKind,
  EngineEvent,
  EngineResult,
  GameState,
} from "./types";

export interface EncounterTemplate {
  readonly kind: EncounterKind;
  readonly title: string;
  readonly summary: string;
  readonly primaryLabel: string;
  readonly secondaryLabel: string;
}

export const ENCOUNTER_TEMPLATES: readonly EncounterTemplate[] = [
  {
    kind: "spirit_vein",
    title: "灵脉波动",
    summary: "地脉灵气微涌，可引灵入体或凝脉成石",
    primaryLabel: "引灵入体",
    secondaryLabel: "凝脉成石",
  },
  {
    kind: "heart_trial",
    title: "心魔试炼",
    summary: "杂念微起，破妄得重铸石，静心平真气",
    primaryLabel: "破妄明心",
    secondaryLabel: "静心吐纳",
  },
  {
    kind: "ancient_relic",
    title: "古修遗泽",
    summary: "偶得古修残简，研读增灵气，拾砂助炼器",
    primaryLabel: "研读残卷",
    secondaryLabel: "收拢灵砂",
  },
];

export const ENCOUNTER_SPIRIT_VEIN_IDLE_SEC = 120;
export const ENCOUNTER_SPIRIT_VEIN_STONES = 25;
export const ENCOUNTER_HEART_TRIAL_REFORGE_STONES = 1;
export const ENCOUNTER_HEART_TRIAL_STONES = 15;
export const ENCOUNTER_HEART_TRIAL_IDLE_SEC = 90;
export const ENCOUNTER_RELIC_IDLE_SEC = 150;
export const ENCOUNTER_RELIC_STONES = 35;

export interface EncounterOutcome {
  readonly kind: EncounterKind;
  readonly qiAmount: number;
  readonly stonesGained: number;
  readonly reforgeStonesGained: number;
  readonly pityGain: number;
  readonly clearAgitation: boolean;
}

/** Advance low-distraction encounter lifecycle (expire stale, spawn only when calm & online). */
export function advanceEncounterLifecycle(
  state: GameState,
  dtSec: number,
  nowMs: number,
  allowSpawn: boolean,
): {
  readonly activeEncounter: ActiveEncounter | null;
  readonly nextEncounterCountdownSec: number;
  readonly rngState: number;
  readonly events: EngineEvent[];
} {
  const events: EngineEvent[] = [];
  let activeEncounter = state.activeEncounter;
  let nextEncounterCountdownSec = state.nextEncounterCountdownSec;
  let rngState = state.rngState;

  if (activeEncounter !== null && nowMs >= activeEncounter.expiresAtMs) {
    activeEncounter = null;
  }

  const canSpawn =
    allowSpawn &&
    activeEncounter === null &&
    dtSec > 0 &&
    state.tribulation === null &&
    state.injuryRemainingSec <= 0;

  if (canSpawn) {
    nextEncounterCountdownSec -= dtSec;
    if (nextEncounterCountdownSec <= 0) {
      const pick = randomInt(rngState, 0, ENCOUNTER_TEMPLATES.length - 1);
      rngState = pick.nextState;
      const tpl = ENCOUNTER_TEMPLATES[pick.value] ?? ENCOUNTER_TEMPLATES[0];
      if (tpl !== undefined) {
        const expiresAtMs = nowMs + ENCOUNTER_LIFETIME_SEC * 1000;
        const encounterId = `enc-${Math.floor(nowMs)}-${rngState.toString(16)}`;
        activeEncounter = {
          encounterId,
          kind: tpl.kind,
          title: tpl.title,
          summary: tpl.summary,
          primaryLabel: tpl.primaryLabel,
          secondaryLabel: tpl.secondaryLabel,
          expiresAtMs,
        };
        events.push({
          type: "encounterSpawned",
          encounterId,
          kind: tpl.kind,
          title: tpl.title,
          expiresAtMs,
        });
      }
      const intervalRoll = randomRange(
        rngState,
        ENCOUNTER_MIN_INTERVAL_SEC,
        ENCOUNTER_MAX_INTERVAL_SEC,
      );
      rngState = intervalRoll.nextState;
      nextEncounterCountdownSec = intervalRoll.value;
    }
  }

  return { activeEncounter, nextEncounterCountdownSec, rngState, events };
}

/** Compute deterministic rewards for resolving the currently active encounter. */
export function computeEncounterOutcome(
  state: GameState,
  encounterId: string,
  choice: EncounterChoice,
  globalQiMultiplier: number,
  idleQiMultiplier: number,
  stoneRewardMultiplier: number,
): EngineResult<EncounterOutcome> {
  const active = state.activeEncounter;
  if (
    active === null ||
    active.encounterId !== encounterId ||
    state.lastTickMs >= active.expiresAtMs
  ) {
    return {
      ok: false,
      error: {
        code: "ENCOUNTER_UNAVAILABLE",
        message: "奇遇已消散或不存在。",
        details: { encounterId },
      },
    };
  }

  const injuryMult = state.injuryRemainingSec > 0 ? INJURY_QI_MULTIPLIER : 1;
  const idleRate = BASE_IDLE_QI_PER_SEC * idleQiMultiplier * globalQiMultiplier * injuryMult;
  const scaleStones = (base: number) => Math.round(base * stoneRewardMultiplier);

  switch (active.kind) {
    case "spirit_vein":
      if (choice === "primary") {
        return {
          ok: true,
          value: {
            kind: active.kind,
            qiAmount: ENCOUNTER_SPIRIT_VEIN_IDLE_SEC * idleRate,
            stonesGained: 0,
            reforgeStonesGained: 0,
            pityGain: 0,
            clearAgitation: false,
          },
        };
      }
      return {
        ok: true,
        value: {
          kind: active.kind,
          qiAmount: 0,
          stonesGained: scaleStones(ENCOUNTER_SPIRIT_VEIN_STONES),
          reforgeStonesGained: 0,
          pityGain: 0,
          clearAgitation: false,
        },
      };

    case "heart_trial":
      if (choice === "primary") {
        return {
          ok: true,
          value: {
            kind: active.kind,
            qiAmount: 0,
            stonesGained: scaleStones(ENCOUNTER_HEART_TRIAL_STONES),
            reforgeStonesGained: ENCOUNTER_HEART_TRIAL_REFORGE_STONES,
            pityGain: 0,
            clearAgitation: false,
          },
        };
      }
      return {
        ok: true,
        value: {
          kind: active.kind,
          qiAmount: ENCOUNTER_HEART_TRIAL_IDLE_SEC * idleRate,
          stonesGained: 0,
          reforgeStonesGained: 0,
          pityGain: 0,
          clearAgitation: true,
        },
      };

    case "ancient_relic":
      if (choice === "primary") {
        return {
          ok: true,
          value: {
            kind: active.kind,
            qiAmount: ENCOUNTER_RELIC_IDLE_SEC * idleRate,
            stonesGained: 0,
            reforgeStonesGained: 0,
            pityGain: 0,
            clearAgitation: false,
          },
        };
      }
      return {
        ok: true,
        value: {
          kind: active.kind,
          qiAmount: 0,
          stonesGained: scaleStones(ENCOUNTER_RELIC_STONES),
          reforgeStonesGained: 0,
          pityGain: 1,
          clearAgitation: false,
        },
      };
  }
}
