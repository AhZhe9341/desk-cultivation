import { describe, expect, it } from "vitest";
import type { GameState } from "../../src/core";
import {
  ARTIFACT_IDS,
  applyPulseBatch,
  BASE_IDLE_QI_PER_SEC,
  BASE_MEDITATION_THRESHOLD_SEC,
  createInitialState,
  MAX_OFFLINE_SEC,
  OFFLINE_QI_MULTIPLIER,
  resetBatchCursor,
  STARTER_EQUIPPED,
  tick,
} from "../../src/core";

const START_MS = 1_766_560_000_000;
const DATE_KEY = "2026-12-24";

function makeInitial(): GameState {
  return createInitialState({ nowMs: START_MS, dateKey: DATE_KEY, seed: 2026 });
}

describe("createInitialState and resetBatchCursor", () => {
  it("initializes starter common artifacts, full buckets, and deterministic orb timer", () => {
    const a = makeInitial();
    const b = makeInitial();

    expect(a).toEqual(b);
    expect(a.stageIndex).toBe(0);
    expect(a.qi).toBe(0);
    expect(a.lastBatchId).toBe(0);
    expect(a.equipped).toEqual(STARTER_EQUIPPED);
    expect(Object.keys(a.ownedArtifacts).sort()).toEqual([
      ARTIFACT_IDS.bambooSword,
      ARTIFACT_IDS.spiritGrassPendant,
      ARTIFACT_IDS.warmWhiteJade,
    ]);
    expect(a.tokenBuckets).toEqual({ key: 6, click: 3, scroll: 1 });
    expect(a.nextOrbCountdownSec).toBeGreaterThanOrEqual(480);
    expect(a.nextOrbCountdownSec).toBeLessThan(900);
  });

  it("resets only lastBatchId without mutating the previous state", () => {
    const initial = makeInitial();
    const stepped = applyPulseBatch(initial, {
      batchId: 5,
      timestampMs: START_MS + 1000,
      keys: 2,
      clicks: 0,
      scrolls: 0,
    });
    expect(stepped.ok).toBe(true);
    if (!stepped.ok) return;

    const afterReset = resetBatchCursor(stepped.value.state);
    expect(afterReset.lastBatchId).toBe(0);
    expect(afterReset.qi).toBeCloseTo(2.2, 10);
    expect(stepped.value.state.lastBatchId).toBe(5);
    expect(resetBatchCursor(afterReset)).toBe(afterReset);

    const restartBatch = applyPulseBatch(afterReset, {
      batchId: 1,
      timestampMs: START_MS + 2000,
      keys: 1,
      clicks: 0,
      scrolls: 0,
    });
    expect(restartBatch.ok).toBe(true);
    if (restartBatch.ok) {
      expect(restartBatch.value.state.qi).toBeCloseTo(3.3, 10);
      expect(restartBatch.value.state.lastBatchId).toBe(1);
    }
  });
});

describe("pacing baseline", () => {
  it("produces 5,630 Qi (with starter bonuses) and clears lianqi-1 in benchmark hour", () => {
    let state = makeInitial();
    let batchId = 1;
    let nowMs = START_MS;

    // 45 active minutes (2,700s): 3,000 keys (*1.1=3,300), 400 clicks (*1.15=920),
    // 600 scrolls (*1.15=690) -> 4,910 active Qi.
    for (let sec = 1; sec <= 2700; sec += 1) {
      nowMs += 1000;
      const keys = sec <= 300 ? 2 : 1;
      const clicks = sec <= 400 ? 1 : 0;
      const scrolls = sec <= 600 ? 1 : 0;
      const res = applyPulseBatch(state, { batchId, timestampMs: nowMs, keys, clicks, scrolls });
      expect(res.ok).toBe(true);
      if (!res.ok) return;
      state = res.value.state;
      batchId += 1;
    }

    expect(state.stageIndex).toBe(1);
    expect(state.dailyMerit.tribulationsPassed).toBe(1);
    expect(state.dailyMerit.qiGained).toBeCloseTo(4910, 6);
    expect(state.qi).toBeCloseTo(2410, 6);

    // 15 minutes (900s) of meditation after entering meditation state (+720 Qi).
    state = tick(state, nowMs + BASE_MEDITATION_THRESHOLD_SEC * 1000).state;
    const afterIdle = tick(state, nowMs + (BASE_MEDITATION_THRESHOLD_SEC + 900) * 1000);
    expect(afterIdle.state.isMeditating).toBe(true);
    expect(afterIdle.state.dailyMerit.qiGained).toBeCloseTo(5630, 6);
    expect(afterIdle.state.qi).toBeCloseTo(3130, 6);

    // Pure idle over 1 hour on lianqi-2 (3,200 threshold) yields 2,880 Qi.
    const pureIdle = tick(
      { ...makeInitial(), stageIndex: 1, isMeditating: true },
      START_MS + 3600 * 1000,
    );
    expect(pureIdle.state.qi).toBe(2880);
    expect(afterIdle.state.dailyMerit.qiGained / pureIdle.state.qi).toBeGreaterThan(1.9);
  });
});

describe("token bucket soft caps and agitation hysteresis", () => {
  it("credits burst key overflow at 10% (with bamboo sword +10%) and sets agitated once", () => {
    const res = applyPulseBatch(makeInitial(), {
      batchId: 1,
      timestampMs: START_MS,
      keys: 16,
      clicks: 0,
      scrolls: 0,
    });
    expect(res.ok).toBe(true);
    if (!res.ok) return;

    // (6 full + 10 * 0.1 overflow) * 1.1 = 7.7 Qi
    expect(res.value.state.qi).toBeCloseTo(7.7, 10);
    expect(res.value.state.tokenBuckets.key).toBe(0);
    expect(res.value.state.isAgitated).toBe(true);
    expect(res.value.state.agitatedRemainingSec).toBe(2);
    expect(res.value.events).toContainEqual({ type: "agitatedChanged", isAgitated: true });
  });

  it("clears agitated state only after 2 consecutive seconds without overflow", () => {
    const burst = applyPulseBatch(makeInitial(), {
      batchId: 1,
      timestampMs: START_MS,
      keys: 10,
      clicks: 0,
      scrolls: 0,
    });
    expect(burst.ok).toBe(true);
    if (!burst.ok) return;

    const normal = applyPulseBatch(burst.value.state, {
      batchId: 2,
      timestampMs: START_MS + 1000,
      keys: 1,
      clicks: 0,
      scrolls: 0,
    });
    expect(normal.ok).toBe(true);
    if (!normal.ok) return;
    expect(normal.value.state.isAgitated).toBe(true);
    expect(normal.value.state.agitatedRemainingSec).toBe(1);

    const reBurst = applyPulseBatch(normal.value.state, {
      batchId: 3,
      timestampMs: START_MS + 1500,
      keys: 10,
      clicks: 0,
      scrolls: 0,
    });
    expect(reBurst.ok).toBe(true);
    if (!reBurst.ok) return;
    expect(reBurst.value.state.agitatedRemainingSec).toBe(2);
    expect(reBurst.value.events.filter((e) => e.type === "agitatedChanged")).toHaveLength(0);

    const calmed = tick(reBurst.value.state, START_MS + 3500);
    expect(calmed.state.isAgitated).toBe(false);
    expect(calmed.state.agitatedRemainingSec).toBe(0);
    expect(calmed.events).toContainEqual({ type: "agitatedChanged", isAgitated: false });
  });

  it("caps clicks at 3/s and ignores scroll overflow (with spirit grass +15%)", () => {
    const res = applyPulseBatch(makeInitial(), {
      batchId: 1,
      timestampMs: START_MS,
      keys: 0,
      clicks: 5,
      scrolls: 4,
    });
    expect(res.ok).toBe(true);
    if (!res.ok) return;

    // (6.4 clicks + 1 scroll) * 1.15 = 8.51 Qi
    expect(res.value.state.qi).toBeCloseTo(8.51, 10);
    expect(res.value.state.tokenBuckets.click).toBe(0);
    expect(res.value.state.tokenBuckets.scroll).toBe(0);
    expect(res.value.state.isAgitated).toBe(true);

    // After 250ms, scroll token refills to 1 -> +1.15 Qi = 9.66 Qi
    const refilled = applyPulseBatch(res.value.state, {
      batchId: 2,
      timestampMs: START_MS + 250,
      keys: 0,
      clicks: 0,
      scrolls: 2,
    });
    expect(refilled.ok).toBe(true);
    if (!refilled.ok) return;
    expect(refilled.value.state.qi).toBeCloseTo(9.66, 10);
  });
});

describe("meditation, clock rollback, offline cap, and injury split", () => {
  it("enters meditation at 90s idle and resets on active input but not zero-input batches", () => {
    const at89 = tick(makeInitial(), START_MS + 89_000);
    expect(at89.state.isMeditating).toBe(false);
    expect(at89.state.qi).toBe(0);

    const zeroBatch = applyPulseBatch(at89.state, {
      batchId: 1,
      timestampMs: START_MS + 90_000,
      keys: 0,
      clicks: 0,
      scrolls: 0,
    });
    expect(zeroBatch.ok).toBe(true);
    if (!zeroBatch.ok) return;
    expect(zeroBatch.value.state.isMeditating).toBe(true);
    expect(zeroBatch.value.state.qi).toBe(0);

    const idleGain = tick(zeroBatch.value.state, START_MS + 100_000);
    expect(idleGain.state.qi).toBeCloseTo(10 * BASE_IDLE_QI_PER_SEC, 10);

    const wake = applyPulseBatch(idleGain.state, {
      batchId: 2,
      timestampMs: START_MS + 101_000,
      keys: 1,
      clicks: 0,
      scrolls: 0,
    });
    expect(wake.ok).toBe(true);
    if (!wake.ok) return;
    expect(wake.value.state.isMeditating).toBe(false);
    expect(wake.value.state.idleElapsedSec).toBe(0);
  });

  it("clamps negative dt to 0 without losing Qi or regressing lastTickMs", () => {
    const start: GameState = { ...makeInitial(), qi: 50, lastTickMs: START_MS + 10_000 };
    const rolledTick = tick(start, START_MS);
    expect(rolledTick.state.qi).toBe(50);
    expect(rolledTick.state.lastTickMs).toBe(START_MS + 10_000);
    expect(rolledTick.events).toHaveLength(0);

    const rolledBatch = applyPulseBatch(start, {
      batchId: 1,
      timestampMs: START_MS + 5_000,
      keys: 3,
      clicks: 0,
      scrolls: 0,
    });
    expect(rolledBatch.ok).toBe(true);
    if (!rolledBatch.ok) return;
    expect(rolledBatch.value.state.qi).toBeCloseTo(53.3, 10);
    expect(rolledBatch.value.state.lastTickMs).toBe(START_MS + 10_000);
  });

  it("caps single tick at 4h (online 1.0x, offline 0.5x) and suppresses offline orbs", () => {
    expect(MAX_OFFLINE_SEC).toBe(4 * 3600);
    expect(OFFLINE_QI_MULTIPLIER).toBe(0.5);

    const meditating: GameState = {
      ...makeInitial(),
      stageIndex: 10,
      isMeditating: true,
      nextOrbCountdownSec: 1,
    };

    const online = tick(meditating, START_MS + 24 * 3600 * 1000);
    expect(online.state.qi).toBeCloseTo(MAX_OFFLINE_SEC * BASE_IDLE_QI_PER_SEC, 10);
    expect(online.state.activeOrb).not.toBeNull();

    const offline = tick(meditating, START_MS + 24 * 3600 * 1000, undefined, { isOffline: true });
    expect(offline.state.qi).toBeCloseTo(
      MAX_OFFLINE_SEC * BASE_IDLE_QI_PER_SEC * OFFLINE_QI_MULTIPLIER,
      10,
    );
    expect(offline.state.activeOrb).toBeNull();
    expect(offline.events.some((e) => e.type === "orbSpawned")).toBe(false);

    // Stale active orb expires cleanly even on offline catch-up.
    const withStaleOrb: GameState = {
      ...meditating,
      activeOrb: { orbId: "orb-stale", kind: "spirit_orb", expiresAtMs: START_MS + 25_000 },
    };
    const cleared = tick(withStaleOrb, START_MS + 3600 * 1000, undefined, { isOffline: true });
    expect(cleared.state.activeOrb).toBeNull();
  });

  it("pauses overnight idle at tribulation threshold without missing the lightning", () => {
    const meditating: GameState = { ...makeInitial(), stageIndex: 0, isMeditating: true };
    const res = tick(meditating, START_MS + 24 * 3600 * 1000);
    expect(res.state.qi).toBe(2500);
    expect(res.state.tribulation).not.toBeNull();
    expect(res.state.tribulation?.elapsedSec).toBe(0);
    expect(res.state.tribulation?.bufferedQi).toBe(250);
    expect(res.state.dailyMerit.qiGained).toBe(2750);
  });

  it("splits idle Qi cleanly when injury expires mid-tick", () => {
    const injured: GameState = { ...makeInitial(), isMeditating: true, injuryRemainingSec: 100 };
    const res = tick(injured, START_MS + 120_000);
    expect(res.state.qi).toBeCloseTo(56, 10);
    expect(res.state.injuryRemainingSec).toBe(0);
  });

  it("clamps injured Qi at 1.1x stage threshold for both idle and pulse updates", () => {
    // lianqi-1 threshold = 2,500 -> cap = 2,750 while injured and not ascension-ready.
    const injuredIdle: GameState = {
      ...makeInitial(),
      stageIndex: 0,
      qi: 2740,
      isMeditating: true,
      injuryRemainingSec: 180,
    };
    const afterTick = tick(injuredIdle, START_MS + 300_000);
    expect(afterTick.state.qi).toBeCloseTo(2750, 10);
    expect(afterTick.state.dailyMerit.qiGained).toBeCloseTo(10, 10);

    // Extra idle once already at 1.1x cap emits zero Qi.
    const atCap = tick(afterTick.state, START_MS + 360_000);
    expect(atCap.state.qi).toBeCloseTo(2750, 10);
    expect(atCap.events.filter((e) => e.type === "qiGained")).toHaveLength(0);

    // Pulse during injury is likewise clamped at 2,750 and does not auto-start tribulation.
    const injuredPulse = applyPulseBatch(
      { ...injuredIdle, qi: 2749 },
      { batchId: 1, timestampMs: START_MS + 1000, keys: 6, clicks: 0, scrolls: 0 },
    );
    expect(injuredPulse.ok).toBe(true);
    if (!injuredPulse.ok) return;
    expect(injuredPulse.value.state.qi).toBeCloseTo(2750, 10);
    expect(injuredPulse.value.state.tribulation).toBeNull();

    // Once ascension-ready, idle Qi accumulates freely past 1.1x without clamping.
    const ascensionIdle = tick({ ...afterTick.state, isAscensionReady: true }, START_MS + 360_000);
    expect(ascensionIdle.state.qi).toBeCloseTo(2798, 10);
  });
});

describe("idempotency, validation, and daily merit rollover", () => {
  it("rejects duplicate or older batchId without mutating state", () => {
    const first = applyPulseBatch(makeInitial(), {
      batchId: 3,
      timestampMs: START_MS,
      keys: 4,
      clicks: 0,
      scrolls: 0,
    });
    expect(first.ok).toBe(true);
    if (!first.ok) return;

    for (const dupId of [3, 2]) {
      const dup = applyPulseBatch(first.value.state, {
        batchId: dupId,
        timestampMs: START_MS + 1000,
        keys: 5,
        clicks: 0,
        scrolls: 0,
      });
      expect(dup.ok).toBe(false);
      if (!dup.ok) {
        expect(dup.error.code).toBe("DUPLICATE_BATCH");
      }
    }
    expect(first.value.state.qi).toBeCloseTo(4.4, 10);
  });

  it("rejects invalid batches via validation boundary", () => {
    const bad = applyPulseBatch(makeInitial(), {
      batchId: 1,
      timestampMs: START_MS,
      keys: 1001,
      clicks: 0,
      scrolls: 0,
    });
    expect(bad.ok).toBe(false);
    if (!bad.ok) {
      expect(bad.error.code).toBe("INVALID_PULSE_BATCH");
    }
  });

  it("rolls over dailyMerit on a new valid dateKey and ignores malformed dateKey", () => {
    const day1 = applyPulseBatch(
      makeInitial(),
      { batchId: 1, timestampMs: START_MS, keys: 3, clicks: 1, scrolls: 2 },
      "2026-12-24",
    );
    expect(day1.ok).toBe(true);
    if (!day1.ok) return;
    // 3*1.1 + (2 + 1)*1.15 = 3.3 + 3.45 = 6.75
    expect(day1.value.state.dailyMerit.keys).toBe(3);
    expect(day1.value.state.dailyMerit.qiGained).toBeCloseTo(6.75, 10);

    const badDate = tick(day1.value.state, START_MS + 1000, "2026/12/25");
    expect(badDate.state.dailyMerit.dateKey).toBe("2026-12-24");
    expect(badDate.state.dailyMerit.keys).toBe(3);

    const day2 = applyPulseBatch(
      badDate.state,
      { batchId: 2, timestampMs: START_MS + 2000, keys: 1, clicks: 0, scrolls: 0 },
      "2026-12-25",
    );
    expect(day2.ok).toBe(true);
    if (!day2.ok) return;
    expect(day2.value.state.dailyMerit.dateKey).toBe("2026-12-25");
    expect(day2.value.state.dailyMerit.keys).toBe(1);
    expect(day2.value.state.dailyMerit.qiGained).toBeCloseTo(1.1, 10);
    expect(day2.value.state.dailyMerit.stonesGained).toBe(0);
    expect(day2.value.state.dailyMerit.tribulationsPassed).toBe(0);
    expect(day2.value.state.dailyMerit.tribulationsFailed).toBe(0);
  });
});
