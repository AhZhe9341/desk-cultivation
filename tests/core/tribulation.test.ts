import { describe, expect, it } from "vitest";
import type { GameState } from "../../src/core";
import {
  applyPulseBatch,
  computeRetryDamageMultiplier,
  createInitialState,
  dispatchAction,
  REALM_STAGES,
  tick,
} from "../../src/core";

const START_MS = 1_766_560_000_000;
const DATE_KEY = "2026-12-24";

function makeNearBreakthrough(stageIndex = 0, qiGap = 1): GameState {
  const stage = REALM_STAGES[stageIndex];
  const base = createInitialState({ nowMs: START_MS, dateKey: DATE_KEY, seed: 7 });
  return {
    ...base,
    stageIndex,
    qi: (stage?.qiRequired ?? 2500) - qiGap,
  };
}

describe("tribulation start, strikes, and buffered Qi carryover", () => {
  it("auto-starts 30s minor tribulation at threshold and caps buffer at 10%", () => {
    const start = makeNearBreakthrough(0, 1);
    const res = applyPulseBatch(start, {
      batchId: 1,
      timestampMs: START_MS + 1000,
      keys: 5,
      clicks: 0,
      scrolls: 0,
    });
    expect(res.ok).toBe(true);
    if (!res.ok) return;

    // Starter warm_white_jade boosts baseBarrier 100 -> 120; bamboo_sword gives 5*1.1=5.5 Qi.
    expect(res.value.state.qi).toBe(2500);
    expect(res.value.state.tribulation?.stageId).toBe("lianqi-1");
    expect(res.value.state.tribulation?.isMajor).toBe(false);
    expect(res.value.state.tribulation?.totalStrikes).toBe(3);
    expect(res.value.state.tribulation?.totalDamage).toBe(120);
    expect(res.value.state.tribulation?.currentBarrier).toBeCloseTo(120, 10);
    expect(res.value.state.tribulation?.bufferedQi).toBeCloseTo(4.5, 10);
    expect(res.value.events).toContainEqual({
      type: "tribulationStarted",
      stageId: "lianqi-1",
      isMajor: false,
      strikes: 3,
      totalDamage: 120,
    });

    // Flood buffer past the 10% cap (250 Qi for lianqi-1); dailyMerit caps at 1 + 250 = 251.
    const flooded = applyPulseBatch(res.value.state, {
      batchId: 2,
      timestampMs: START_MS + 2000,
      keys: 1000,
      clicks: 1000,
      scrolls: 100,
    });
    expect(flooded.ok).toBe(true);
    if (!flooded.ok) return;
    expect(flooded.value.state.tribulation?.bufferedQi).toBe(250);
    expect(flooded.value.state.dailyMerit.qiGained).toBeCloseTo(251, 10);
  });

  it("adds tier-scaled barrier from effective keystrokes and passes with carryover Qi", () => {
    const triggered = applyPulseBatch(makeNearBreakthrough(0, 1), {
      batchId: 1,
      timestampMs: START_MS + 1000,
      keys: 1,
      clicks: 0,
      scrolls: 0,
    });
    expect(triggered.ok).toBe(true);
    if (!triggered.ok) return;

    // 4 effective keys on lianqi-1 add 4 * 6 = 24 barrier (120 -> 144) vs 120 total damage.
    const fortified = applyPulseBatch(triggered.value.state, {
      batchId: 2,
      timestampMs: START_MS + 2000,
      keys: 4,
      clicks: 0,
      scrolls: 0,
    });
    expect(fortified.ok).toBe(true);
    if (!fortified.ok) return;
    expect(fortified.value.state.tribulation?.currentBarrier).toBeCloseTo(144, 10);

    const passed = tick(fortified.value.state, START_MS + 32_000);
    expect(passed.state.stageIndex).toBe(1);
    expect(passed.state.tribulation).toBeNull();
    expect(passed.state.qi).toBeCloseTo(4.5, 10);
    expect(passed.state.reforgeStones).toBeGreaterThanOrEqual(1);
    expect(passed.state.dailyMerit.tribulationsPassed).toBe(1);
    expect(passed.events.filter((e) => e.type === "tribulationStrike")).toHaveLength(3);
    expect(passed.events.find((e) => e.type === "tribulationResolved")).toMatchObject({
      passed: true,
      nextStageId: "lianqi-2",
    });
  });

  it("fires 5 strikes on major breakthrough and unlocks ascension at jindan-4", () => {
    const triggered = applyPulseBatch(makeNearBreakthrough(16, 1), {
      batchId: 1,
      timestampMs: START_MS + 1000,
      keys: 1,
      clicks: 0,
      scrolls: 0,
    });
    expect(triggered.ok).toBe(true);
    if (!triggered.ok) return;
    expect(triggered.value.state.tribulation?.totalStrikes).toBe(5);
    expect(triggered.value.state.tribulation?.isMajor).toBe(true);

    // Fortify jindan-4 (1150 * 1.2 = 1380 + 20 * 28 = 1940 >= 1700).
    let state = triggered.value.state;
    let batchId = 2;
    let nowMs = START_MS + 1000;
    for (let s = 1; s <= 4; s += 1) {
      nowMs += 1000;
      const step = applyPulseBatch(state, {
        batchId,
        timestampMs: nowMs,
        keys: 5,
        clicks: 0,
        scrolls: 0,
      });
      expect(step.ok).toBe(true);
      if (!step.ok) return;
      state = step.value.state;
      batchId += 1;
    }

    const afterOneStrike = tick(state, nowMs + 2000);
    expect(afterOneStrike.state.tribulation?.strikesLanded).toBe(1);

    const finished = tick(afterOneStrike.state, nowMs + 26_000);
    expect(finished.state.stageIndex).toBe(16);
    expect(finished.state.isAscensionReady).toBe(true);
    expect(finished.state.tribulation).toBeNull();
    expect(finished.events.find((e) => e.type === "tribulationResolved")).toMatchObject({
      passed: true,
      nextStageId: "jindan-4",
    });

    const retryAfter = dispatchAction(finished.state, { type: "RETRY_TRIBULATION" });
    expect(retryAfter.ok).toBe(false);
    if (!retryAfter.ok) {
      expect(retryAfter.error.code).toBe("INVALID_ACTION");
    }
  });
});

describe("active shield, failure injury, and retry damage reduction", () => {
  it("blocks one strike for 35% reduction, consumes shield, and enforces 10s cooldown", () => {
    const outOfTrib = dispatchAction(createInitialState({ nowMs: START_MS, dateKey: DATE_KEY }), {
      type: "ACTIVATE_SHIELD",
    });
    expect(outOfTrib.ok).toBe(false);
    if (!outOfTrib.ok) {
      expect(outOfTrib.error.code).toBe("INVALID_ACTION");
    }

    const triggered = applyPulseBatch(makeNearBreakthrough(0, 1), {
      batchId: 1,
      timestampMs: START_MS + 1000,
      keys: 1,
      clicks: 0,
      scrolls: 0,
    });
    expect(triggered.ok).toBe(true);
    if (!triggered.ok) return;

    const at8 = tick(triggered.value.state, START_MS + 9_000);
    const shielded = dispatchAction(at8.state, { type: "ACTIVATE_SHIELD" });
    expect(shielded.ok).toBe(true);
    if (!shielded.ok) return;
    expect(shielded.value.state.shieldActiveSec).toBe(4);
    expect(shielded.value.state.shieldCooldownSec).toBe(10);

    const onCooldown = dispatchAction(shielded.value.state, { type: "ACTIVATE_SHIELD" });
    expect(onCooldown.ok).toBe(false);
    if (!onCooldown.ok) {
      expect(onCooldown.error.code).toBe("SHIELD_ON_COOLDOWN");
    }

    // Strike 1 blocked (40 * 0.65 = 26), strike 2 unblocked (40).
    const afterTwo = tick(shielded.value.state, START_MS + 21_000);
    const strikes = afterTwo.events.filter((e) => e.type === "tribulationStrike");
    expect(strikes).toHaveLength(2);
    expect(strikes[0]).toMatchObject({ index: 1, damage: 26, shieldBlocked: true });
    expect(strikes[1]).toMatchObject({ index: 2, damage: 40, shieldBlocked: false });
    expect(afterTwo.state.shieldActiveSec).toBe(0);
    expect(afterTwo.state.shieldCooldownSec).toBe(0);
  });

  it("decays unused shield duration and rejects retry when below Qi or already fighting", () => {
    const base = createInitialState({ nowMs: START_MS, dateKey: DATE_KEY });
    expect(dispatchAction(base, { type: "RETRY_TRIBULATION" }).ok).toBe(false);

    const triggered = applyPulseBatch(makeNearBreakthrough(0, 1), {
      batchId: 1,
      timestampMs: START_MS + 1000,
      keys: 1,
      clicks: 0,
      scrolls: 0,
    });
    expect(triggered.ok).toBe(true);
    if (!triggered.ok) return;

    expect(dispatchAction(triggered.value.state, { type: "RETRY_TRIBULATION" }).ok).toBe(false);

    const shielded = dispatchAction(triggered.value.state, { type: "ACTIVATE_SHIELD" });
    expect(shielded.ok).toBe(true);
    if (!shielded.ok) return;

    const decayed = tick(shielded.value.state, START_MS + 3_000);
    expect(decayed.state.shieldActiveSec).toBe(2);
    expect(decayed.state.shieldCooldownSec).toBe(8);
  });

  it("keeps realm on failure, applies 180s injury, and caps retry reduction at 30%", () => {
    expect(computeRetryDamageMultiplier(0)).toBeCloseTo(1, 10);
    expect(computeRetryDamageMultiplier(1)).toBeCloseTo(0.9, 10);
    expect(computeRetryDamageMultiplier(2)).toBeCloseTo(0.8, 10);
    expect(computeRetryDamageMultiplier(3)).toBeCloseTo(0.7, 10);
    expect(computeRetryDamageMultiplier(9)).toBeCloseTo(0.7, 10);

    // zhuji-1 (stageIndex 9): 340 * 1.2 = 408 barrier vs 460 damage -> fail #1 (460),
    // fail #2 (414), pass #3 (368 <= 408).
    const triggered = applyPulseBatch(makeNearBreakthrough(9, 1), {
      batchId: 1,
      timestampMs: START_MS + 1000,
      keys: 1,
      clicks: 0,
      scrolls: 0,
    });
    expect(triggered.ok).toBe(true);
    if (!triggered.ok) return;

    const failed1 = tick(triggered.value.state, START_MS + 31_000);
    expect(failed1.state.stageIndex).toBe(9);
    expect(failed1.state.qi).toBe(35000);
    expect(failed1.state.tribulation).toBeNull();
    expect(failed1.state.injuryRemainingSec).toBe(180);
    expect(failed1.state.tribulationRetryCount).toBe(1);
    expect(failed1.state.dailyMerit.tribulationsFailed).toBe(1);

    expect(dispatchAction(failed1.state, { type: "RETRY_TRIBULATION" }).ok).toBe(false);

    // During injury, 2 keys with bamboo sword (+10%) at 0.5x injury yield 1.1 Qi.
    const injuredBatch = applyPulseBatch(failed1.state, {
      batchId: 2,
      timestampMs: START_MS + 32_000,
      keys: 2,
      clicks: 0,
      scrolls: 0,
    });
    expect(injuredBatch.ok).toBe(true);
    if (!injuredBatch.ok) return;
    expect(injuredBatch.value.state.qi).toBeCloseTo(35001.1, 10);

    // Remaining 179s injury (89s idle at 0.4/s -> +35.6 Qi); retry2 damage = 460 * 0.9 = 414.
    const recovered = tick(injuredBatch.value.state, START_MS + 211_000);
    expect(recovered.state.injuryRemainingSec).toBe(0);
    expect(recovered.state.qi).toBeCloseTo(35036.7, 10);

    const retry2 = dispatchAction(recovered.state, { type: "RETRY_TRIBULATION" });
    expect(retry2.ok).toBe(true);
    if (!retry2.ok) return;
    expect(retry2.value.state.tribulation?.totalDamage).toBeCloseTo(414, 10);

    const failed2 = tick(retry2.value.state, START_MS + 241_000);
    expect(failed2.state.tribulationRetryCount).toBe(2);
    const recovered2 = tick(failed2.state, START_MS + 421_000);
    const retry3 = dispatchAction(recovered2.state, { type: "RETRY_TRIBULATION" });
    expect(retry3.ok).toBe(true);
    if (!retry3.ok) return;
    expect(retry3.value.state.tribulation?.totalDamage).toBeCloseTo(368, 10);

    const passed3 = tick(retry3.value.state, START_MS + 451_000);
    expect(passed3.state.stageIndex).toBe(10);
    expect(passed3.state.tribulationRetryCount).toBe(0);
    expect(passed3.state.dailyMerit.tribulationsPassed).toBe(1);
    expect(passed3.state.dailyMerit.tribulationsFailed).toBe(2);
  });
});
