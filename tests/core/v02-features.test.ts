import { describe, expect, it } from "vitest";
import type { ArtifactId, GameState } from "../../src/core";
import {
  ARTIFACT_IDS,
  applyPulseBatch,
  BASE_IDLE_QI_PER_SEC,
  computeArtifactModifiers,
  computeArtifactResonances,
  createInitialState,
  DAO_FRUIT_POINTS_PER_CYCLE,
  DAO_TALENT_DEFINITIONS,
  dispatchAction,
  ENCOUNTER_LIFETIME_SEC,
  getAvailableTalentPoints,
  getReforgePityStatus,
  MAX_DAO_TALENT_RANK,
  MAX_MERIT_HISTORY_DAYS,
  REALM_STAGES,
  SUBSTAT_POOL,
  tick,
} from "../../src/core";
import { parsePanelCommandEnvelope } from "../../src/shared/bridge-contracts";

const START_MS = 1_766_560_000_000;
const DATE_KEY = "2026-12-24";

function equipAll(
  base: GameState,
  sword: ArtifactId,
  jade: ArtifactId,
  pendant: ArtifactId,
): GameState {
  return {
    ...base,
    ownedArtifacts: {
      ...base.ownedArtifacts,
      [sword]: { id: sword, substats: [] },
      [jade]: { id: jade, substats: [] },
      [pendant]: { id: pendant, substats: [] },
    },
    equipped: { sword, jade, pendant },
  };
}

describe("v0.2.0 artifacts, resonances, and reforge pity", () => {
  it("applies Tribulation Breaker Sword +50% key barrier and -2s shield cooldown", () => {
    const start = equipAll(
      { ...createInitialState({ nowMs: START_MS, dateKey: DATE_KEY }), qi: 2499 },
      ARTIFACT_IDS.tribulationBreakerSword,
      ARTIFACT_IDS.warmWhiteJade,
      ARTIFACT_IDS.spiritGrassPendant,
    );
    const trig = applyPulseBatch(start, {
      batchId: 1,
      timestampMs: START_MS + 1000,
      keys: 1,
      clicks: 0,
      scrolls: 0,
    });
    expect(trig.ok).toBe(true);
    if (!trig.ok) return;

    // 4 effective keys on lianqi-1 (base 6) * 1.5 = +36 barrier (120 -> 156).
    const fortified = applyPulseBatch(trig.value.state, {
      batchId: 2,
      timestampMs: START_MS + 2000,
      keys: 4,
      clicks: 0,
      scrolls: 0,
    });
    expect(fortified.ok).toBe(true);
    if (!fortified.ok) return;
    expect(fortified.value.state.tribulation?.currentBarrier).toBeCloseTo(156, 10);

    const shielded = dispatchAction(fortified.value.state, { type: "ACTIVATE_SHIELD" });
    expect(shielded.ok).toBe(true);
    if (!shielded.ok) return;
    expect(shielded.value.state.shieldCooldownSec).toBe(8);
  });

  it("triggers Return Heart Jade 15s +35% active Qi focus after returning from meditation", () => {
    const base = equipAll(
      createInitialState({ nowMs: START_MS, dateKey: DATE_KEY }),
      ARTIFACT_IDS.bambooSword,
      ARTIFACT_IDS.returnHeartJade,
      ARTIFACT_IDS.spiritGrassPendant,
    );
    const meditating = tick(base, START_MS + 95_000).state;
    expect(meditating.isMeditating).toBe(true);

    const returned = applyPulseBatch(meditating, {
      batchId: 1,
      timestampMs: START_MS + 96_000,
      keys: 2,
      clicks: 0,
      scrolls: 0,
    });
    expect(returned.ok).toBe(true);
    if (!returned.ok) return;
    expect(returned.value.state.returnFocusRemainingSec).toBe(15);
    // 1s pre-wake idle (+0.8) + 2 keys * 1.45x (+2.9) = +3.7 total Qi.
    const keyEvent = returned.value.events.find((e) => e.type === "qiGained" && e.source === "key");
    expect(keyEvent?.type === "qiGained" ? keyEvent.amount : 0).toBeCloseTo(2.9, 10);
    expect(returned.value.state.qi - meditating.qi).toBeCloseTo(3.7, 10);

    const expired = tick(returned.value.state, START_MS + 112_000).state;
    expect(expired.returnFocusRemainingSec).toBe(0);
  });

  it("evaluates all 4 resonances and doubles reforge pity with Spirit Pivot", () => {
    const base = createInitialState({ nowMs: START_MS, dateKey: DATE_KEY, seed: 77 });

    const immortal = equipAll(
      base,
      ARTIFACT_IDS.formlessKeyboardSword,
      ARTIFACT_IDS.taixuSlackerSeal,
      ARTIFACT_IDS.heavenlyMeritPendant,
    );
    expect(computeArtifactResonances(immortal.equipped).map((r) => r.id)).toEqual([
      "immortal_triad",
    ]);

    const storm = equipAll(
      base,
      ARTIFACT_IDS.tribulationBreakerSword,
      ARTIFACT_IDS.lightningWardJade,
      ARTIFACT_IDS.spiritGrassPendant,
    );
    expect(computeArtifactResonances(storm.equipped).map((r) => r.id)).toEqual([
      "profound_harmony",
      "storm_ward",
    ]);
    const stormMods = computeArtifactModifiers(storm);
    expect(stormMods.tribulationKeyBarrierMultiplier).toBeCloseTo(1.8, 10);
    expect(stormMods.shieldDamageReduction).toBeCloseTo(0.4, 10);

    const calm = equipAll(
      { ...base, reforgeStones: 5 },
      ARTIFACT_IDS.bambooSword,
      ARTIFACT_IDS.turtleBreathJade,
      ARTIFACT_IDS.spiritPivotPendant,
    );
    expect(computeArtifactResonances(calm.equipped).map((r) => r.id)).toEqual([
      "stillness_furnace",
    ]);
    const calmMods = computeArtifactModifiers(calm);
    expect(calmMods.meditationThresholdSec).toBe(35);
    expect(calmMods.stoneRewardMultiplier).toBeCloseTo(1.75, 10);

    // Spirit Pivot Pendant advances pity by +2 per reroll (threshold 3 -> triggers on 2nd reroll).
    expect(getReforgePityStatus(calm)).toEqual({
      current: 0,
      threshold: 3,
      step: 2,
      nextGuaranteed: false,
    });
    const r1 = dispatchAction(calm, {
      type: "REROLL_SUBSTATS",
      artifactId: ARTIFACT_IDS.spiritPivotPendant,
    });
    expect(r1.ok).toBe(true);
    if (!r1.ok) return;
    expect(r1.value.state.reforgePityCount).toBe(2);
    expect(getReforgePityStatus(r1.value.state).nextGuaranteed).toBe(true);

    const r2 = dispatchAction(r1.value.state, {
      type: "REROLL_SUBSTATS",
      artifactId: ARTIFACT_IDS.spiritPivotPendant,
    });
    expect(r2.ok).toBe(true);
    if (!r2.ok) return;
    expect(r2.value.state.reforgePityCount).toBe(0);
    const rolledSubs = r2.value.state.ownedArtifacts[ARTIFACT_IDS.spiritPivotPendant]?.substats;
    expect(rolledSubs).toHaveLength(2);
    const first = rolledSubs?.[0];
    expect(first).toBeDefined();
    if (first !== undefined) {
      expect(first.value).toBe(SUBSTAT_POOL[first.kind][2]);
    }
  });
});

describe("v0.2.0 low-distraction encounters", () => {
  it("spawns online, suppresses offline, expires silently, and resolves choices", () => {
    const base = createInitialState({ nowMs: START_MS, dateKey: DATE_KEY, seed: 21 });

    // Offline catch-up suppresses encounter spawn.
    const offline = tick({ ...base, nextEncounterCountdownSec: 1 }, START_MS + 60_000, undefined, {
      isOffline: true,
    });
    expect(offline.state.activeEncounter).toBeNull();

    // Online calm tick spawns an encounter.
    const spawned = tick({ ...base, nextEncounterCountdownSec: 5 }, START_MS + 10_000);
    expect(spawned.state.activeEncounter).not.toBeNull();
    expect(spawned.events.some((e) => e.type === "encounterSpawned")).toBe(true);

    // Ignoring past lifetime expires it cleanly without penalty.
    const expired = tick(spawned.state, START_MS + 10_000 + (ENCOUNTER_LIFETIME_SEC + 1) * 1000);
    expect(expired.state.activeEncounter).toBeNull();

    // Test all 3 encounter kinds and both choices.
    const kinds = ["spirit_vein", "heart_trial", "ancient_relic"] as const;
    for (const kind of kinds) {
      for (const choice of ["primary", "secondary"] as const) {
        const prepared: GameState = {
          ...base,
          isAgitated: true,
          agitatedRemainingSec: 2,
          activeEncounter: {
            encounterId: `enc-${kind}-${choice}`,
            kind,
            title: "奇遇",
            summary: "测试",
            primaryLabel: "甲",
            secondaryLabel: "乙",
            expiresAtMs: START_MS + 45_000,
          },
        };
        const resolved = dispatchAction(prepared, {
          type: "RESOLVE_ENCOUNTER",
          encounterId: `enc-${kind}-${choice}`,
          choice,
        });
        expect(resolved.ok).toBe(true);
        if (!resolved.ok) return;
        expect(resolved.value.state.activeEncounter).toBeNull();
        expect(resolved.value.state.lifetimeStats.encountersResolved).toBe(1);
        expect(resolved.value.events.some((e) => e.type === "encounterResolved")).toBe(true);

        if (kind === "heart_trial" && choice === "primary") {
          expect(resolved.value.state.reforgeStones).toBe(1);
        }
        if (kind === "heart_trial" && choice === "secondary") {
          expect(resolved.value.state.isAgitated).toBe(false);
        }
        if (kind === "ancient_relic" && choice === "secondary") {
          expect(resolved.value.state.reforgePityCount).toBe(1);
        }
      }
    }

    // Missing encounter returns ENCOUNTER_UNAVAILABLE.
    const missing = dispatchAction(base, {
      type: "RESOLVE_ENCOUNTER",
      encounterId: "enc-none",
      choice: "primary",
    });
    expect(missing.ok).toBe(false);
    if (!missing.ok) {
      expect(missing.error.code).toBe("ENCOUNTER_UNAVAILABLE");
    }
  });
});

describe("v0.2.0 Dao Fruit talents, merit history rollover, and lifetime stats", () => {
  it("allocates, caps, applies, and resets Dao Fruit talent points on cycle 1+", () => {
    expect(DAO_TALENT_DEFINITIONS).toHaveLength(4);
    const fresh = createInitialState({ nowMs: START_MS, dateKey: DATE_KEY });
    expect(getAvailableTalentPoints(fresh)).toBe(0);

    const noPoints = dispatchAction(fresh, {
      type: "ALLOCATE_TALENT",
      talentId: "breathingMethod",
    });
    expect(noPoints.ok).toBe(false);
    if (!noPoints.ok) expect(noPoints.error.code).toBe("INSUFFICIENT_TALENT_POINTS");

    let state: GameState = { ...fresh, reincarnationCycle: 3 };
    expect(getAvailableTalentPoints(state)).toBe(3 * DAO_FRUIT_POINTS_PER_CYCLE);

    for (let i = 0; i < MAX_DAO_TALENT_RANK; i += 1) {
      const alloc = dispatchAction(state, { type: "ALLOCATE_TALENT", talentId: "dreamScripture" });
      expect(alloc.ok).toBe(true);
      if (!alloc.ok) return;
      state = alloc.value.state;
    }
    const overMax = dispatchAction(state, { type: "ALLOCATE_TALENT", talentId: "dreamScripture" });
    expect(overMax.ok).toBe(false);
    if (!overMax.ok) expect(overMax.error.code).toBe("TALENT_MAXED");

    // 5 ranks in dreamScripture: +2.5h offline cap (6.5h total) & +25% offline rate (0.75x).
    const mods = computeArtifactModifiers(state);
    expect(mods.offlineMaxSec).toBe(6.5 * 3600);
    expect(mods.offlineQiMultiplier).toBeCloseTo(0.75, 10);

    const offlineGain = tick(
      { ...state, stageIndex: 10, isMeditating: true },
      START_MS + 10 * 3600 * 1000,
      undefined,
      { isOffline: true },
    );
    expect(offlineGain.state.qi).toBeCloseTo(
      6.5 * 3600 * BASE_IDLE_QI_PER_SEC * 0.75 * mods.globalQiMultiplier,
      4,
    );

    const reset = dispatchAction(state, { type: "RESET_TALENTS" });
    expect(reset.ok).toBe(true);
    if (!reset.ok) return;
    expect(getAvailableTalentPoints(reset.value.state)).toBe(6);
  });

  it("archives rolled-over days up to 30 days and tracks fastestAscensionMs", () => {
    let state = createInitialState({ nowMs: START_MS, dateKey: "2026-01-01" });
    let nowMs = START_MS;
    for (let day = 2; day <= 35; day += 1) {
      nowMs += 1000;
      const month = day <= 31 ? "01" : "02";
      const dayOfMonth = String(day <= 31 ? day : day - 31).padStart(2, "0");
      state = tick(state, nowMs, `2026-${month}-${dayOfMonth}`).state;
    }
    expect(state.meritHistory).toHaveLength(MAX_MERIT_HISTORY_DAYS);
    expect(state.meritHistory[0]?.dateKey).toBe("2026-01-05");
    expect(state.dailyMerit.dateKey).toBe("2026-02-04");

    // Clearing final stage records fastestAscensionMs and lifetimeStats totals.
    const finalStage = REALM_STAGES[16];
    const nearFinal: GameState = {
      ...createInitialState({ nowMs: START_MS, dateKey: DATE_KEY }),
      stageIndex: 16,
      qi: (finalStage?.qiRequired ?? 320_000) - 1,
      ownedArtifacts: {
        ...createInitialState({ nowMs: START_MS, dateKey: DATE_KEY }).ownedArtifacts,
        [ARTIFACT_IDS.taixuSlackerSeal]: { id: ARTIFACT_IDS.taixuSlackerSeal, substats: [] },
      },
      equipped: {
        sword: ARTIFACT_IDS.bambooSword,
        jade: ARTIFACT_IDS.taixuSlackerSeal,
        pendant: ARTIFACT_IDS.spiritGrassPendant,
      },
    };
    const trig = applyPulseBatch(nearFinal, {
      batchId: 1,
      timestampMs: START_MS + 60_000,
      keys: 1,
      clicks: 0,
      scrolls: 0,
    });
    expect(trig.ok).toBe(true);
    if (!trig.ok) return;
    let fighting = trig.value.state;
    for (let i = 2; i <= 6; i += 1) {
      const step = applyPulseBatch(fighting, {
        batchId: i,
        timestampMs: START_MS + 60_000 + i * 1000,
        keys: 5,
        clicks: 0,
        scrolls: 0,
      });
      expect(step.ok).toBe(true);
      if (!step.ok) return;
      fighting = step.value.state;
    }
    const cleared = tick(fighting, START_MS + 96_000);
    expect(cleared.state.isAscensionReady).toBe(true);
    expect(cleared.state.lifetimeStats.totalTribulationsPassed).toBe(1);
    expect(cleared.state.lifetimeStats.fastestAscensionMs).toBe(96_000);
  });

  it("parses new v0.2.0 EngineActions at bridge-contracts boundary", () => {
    expect(
      parsePanelCommandEnvelope({
        requestId: "r-enc",
        command: {
          type: "ENGINE_ACTION",
          action: { type: "RESOLVE_ENCOUNTER", encounterId: "enc-1", choice: "primary" },
        },
      }),
    ).not.toBeNull();
    expect(
      parsePanelCommandEnvelope({
        requestId: "r-tal",
        command: {
          type: "ENGINE_ACTION",
          action: { type: "ALLOCATE_TALENT", talentId: "thunderBody" },
        },
      }),
    ).not.toBeNull();
    expect(
      parsePanelCommandEnvelope({
        requestId: "r-bad-tal",
        command: {
          type: "ENGINE_ACTION",
          action: { type: "ALLOCATE_TALENT", talentId: "unknown" },
        },
      }),
    ).toBeNull();
    expect(
      parsePanelCommandEnvelope({
        requestId: "r-reset-tal",
        command: {
          type: "ENGINE_ACTION",
          action: { type: "RESET_TALENTS" },
        },
      }),
    ).not.toBeNull();
  });
});
