import { describe, expect, it } from "vitest";
import type { ArtifactId, ArtifactSlot, EngineEvent, GameState, Rarity } from "../../src/core";
import {
  ARTIFACTS_BY_ID,
  applyPulseBatch,
  createInitialState,
  dispatchAction,
  REALM_STAGES,
  tick,
} from "../../src/core";

const START_MS = 1_766_560_000_000;
const BASE_DATE_KEY = "2026-12-01";
const DT_ACTIVE_SEC = 2;
const DT_MEETING_SEC = 30;
const TWELVE_HOURS_MS = 12 * 3600 * 1000;

const RARITY_RANK: Readonly<Record<Rarity, number>> = {
  common: 0,
  rare: 1,
  epic: 2,
  legendary: 3,
};

interface WorkerProfile {
  readonly label: string;
  readonly seed: number;
  readonly activeHoursPerDay: number;
  readonly keysPerActiveHour: number;
  readonly clicksPerActiveHour: number;
  readonly scrollsPerActiveHour: number;
  readonly meetingHoursPerDay: number;
  readonly includeOvernightOffline: boolean;
  readonly maxDays: number;
}

interface SimulationResult {
  readonly ascensionDay: number | null;
  readonly finalState: GameState;
  readonly ownedCount: number;
  readonly passedCount: number;
  readonly failedCount: number;
}

function dateKeyForDay(dayIndex: number): string {
  const day = String(1 + (dayIndex % 28)).padStart(2, "0");
  return `2026-12-${day}`;
}

function assertNoNumericCorruption(state: GameState): void {
  const values = [
    state.qi,
    state.spiritStones,
    state.reforgeStones,
    state.idleElapsedSec,
    state.injuryRemainingSec,
    state.shieldCooldownSec,
    state.shieldActiveSec,
    state.swordIntentRemainingSec,
    state.furnaceScrollCharge,
    state.nextOrbCountdownSec,
    state.tokenBuckets.key,
    state.tokenBuckets.click,
    state.tokenBuckets.scroll,
    state.dailyMerit.qiGained,
    state.dailyMerit.stonesGained,
  ];
  for (const v of values) {
    expect(Number.isFinite(v)).toBe(true);
    expect(v).toBeGreaterThanOrEqual(0);
  }
  if (state.tribulation !== null) {
    expect(Number.isFinite(state.tribulation.currentBarrier)).toBe(true);
    expect(Number.isFinite(state.tribulation.bufferedQi)).toBe(true);
    expect(Number.isFinite(state.tribulation.totalDamage)).toBe(true);
  }
}

function autoEquipHighestRarity(state: GameState): GameState {
  let current = state;
  const slots: readonly ArtifactSlot[] = ["sword", "jade", "pendant"];
  for (const slot of slots) {
    let bestId: ArtifactId = current.equipped[slot];
    let bestRank = RARITY_RANK[ARTIFACTS_BY_ID[bestId]?.rarity ?? "common"];
    for (const id of Object.keys(current.ownedArtifacts)) {
      const def = ARTIFACTS_BY_ID[id];
      if (def !== undefined && def.slot === slot && RARITY_RANK[def.rarity] > bestRank) {
        bestId = def.id;
        bestRank = RARITY_RANK[def.rarity];
      }
    }
    if (bestId !== current.equipped[slot]) {
      const equipped = dispatchAction(current, {
        type: "EQUIP_ARTIFACT",
        slot,
        artifactId: bestId,
      });
      if (equipped.ok) {
        current = equipped.value.state;
      }
    }
  }
  return current;
}

function runWorkerSimulation(profile: WorkerProfile): SimulationResult {
  let state = createInitialState({
    nowMs: START_MS,
    dateKey: BASE_DATE_KEY,
    seed: profile.seed,
  });
  let nowMs = START_MS;
  let batchId = 1;
  let passedCount = 0;
  let failedCount = 0;
  let ascensionDay: number | null = null;

  const trackEvents = (events: readonly EngineEvent[]) => {
    for (const ev of events) {
      if (ev.type === "tribulationResolved") {
        if (ev.passed) passedCount += 1;
        else failedCount += 1;
      }
    }
  };

  for (let day = 1; day <= profile.maxDays; day += 1) {
    const dateKey = dateKeyForDay(day - 1);
    const activeSteps = Math.floor((profile.activeHoursPerDay * 3600) / DT_ACTIVE_SEC);
    const kRate = (profile.keysPerActiveHour / 3600) * DT_ACTIVE_SEC;
    const cRate = (profile.clicksPerActiveHour / 3600) * DT_ACTIVE_SEC;
    const sRate = (profile.scrollsPerActiveHour / 3600) * DT_ACTIVE_SEC;
    let kAcc = 0;
    let cAcc = 0;
    let sAcc = 0;

    for (let i = 0; i < activeSteps; i += 1) {
      nowMs += DT_ACTIVE_SEC * 1000;
      kAcc += kRate;
      cAcc += cRate;
      sAcc += sRate;
      const keys = Math.floor(kAcc);
      kAcc -= keys;
      const clicks = Math.floor(cAcc);
      cAcc -= clicks;
      const scrolls = Math.floor(sAcc);
      sAcc -= scrolls;

      const step = applyPulseBatch(
        state,
        { batchId, timestampMs: nowMs, keys, clicks, scrolls },
        dateKey,
      );
      expect(step.ok).toBe(true);
      if (!step.ok) break;
      state = step.value.state;
      batchId += 1;
      trackEvents(step.value.events);

      if (step.value.events.some((e) => e.type === "tribulationResolved" && e.droppedArtifactId)) {
        state = autoEquipHighestRarity(state);
      }
      if (state.activeOrb !== null) {
        const orbRes = dispatchAction(state, { type: "CLICK_ORB", orbId: state.activeOrb.orbId });
        if (orbRes.ok) {
          state = orbRes.value.state;
          trackEvents(orbRes.value.events);
        }
      }
      if (state.tribulation !== null && state.shieldCooldownSec === 0) {
        const shieldRes = dispatchAction(state, { type: "ACTIVATE_SHIELD" });
        if (shieldRes.ok) state = shieldRes.value.state;
      }
      if (state.isAscensionReady && ascensionDay === null) {
        ascensionDay = day;
      }
    }

    const meetingSteps = Math.floor((profile.meetingHoursPerDay * 3600) / DT_MEETING_SEC);
    for (let i = 0; i < meetingSteps; i += 1) {
      nowMs += DT_MEETING_SEC * 1000;
      const step = tick(state, nowMs, dateKey);
      state = step.state;
      trackEvents(step.events);
      if (step.events.some((e) => e.type === "tribulationResolved" && e.droppedArtifactId)) {
        state = autoEquipHighestRarity(state);
      }
      if (state.tribulation !== null && state.shieldCooldownSec === 0) {
        const shieldRes = dispatchAction(state, { type: "ACTIVATE_SHIELD" });
        if (shieldRes.ok) state = shieldRes.value.state;
      }
    }

    if (profile.includeOvernightOffline) {
      nowMs += TWELVE_HOURS_MS;
      const overnight = tick(state, nowMs, dateKey, { isOffline: true });
      state = overnight.state;
      trackEvents(overnight.events);
      if (overnight.events.some((e) => e.type === "tribulationResolved" && e.droppedArtifactId)) {
        state = autoEquipHighestRarity(state);
      }
    }

    assertNoNumericCorruption(state);
    if (state.isAscensionReady && ascensionDay === null) {
      ascensionDay = day;
    }
    if (ascensionDay !== null) {
      break;
    }
  }

  return {
    ascensionDay,
    finalState: state,
    ownedCount: Object.keys(state.ownedArtifacts).length,
    passedCount,
    failedCount,
  };
}

describe("21-day worker pacing simulation", () => {
  it("completes 8h-workday balanced worker in 18-26 workdays with full collection", () => {
    const balanced = runWorkerSimulation({
      label: "balanced-8h",
      seed: 101,
      activeHoursPerDay: 6,
      keysPerActiveHour: 3000,
      clicksPerActiveHour: 400,
      scrollsPerActiveHour: 600,
      meetingHoursPerDay: 2,
      includeOvernightOffline: false,
      maxDays: 40,
    });

    expect(balanced.ascensionDay).not.toBeNull();
    expect(balanced.ascensionDay).toBeGreaterThanOrEqual(18);
    expect(balanced.ascensionDay).toBeLessThanOrEqual(26);
    expect(balanced.passedCount).toBe(REALM_STAGES.length);
    expect(balanced.ownedCount).toBe(12);
    expect(balanced.finalState.reforgeStones).toBeGreaterThan(0);

    const reincarnated = dispatchAction(balanced.finalState, { type: "REINCARNATE" });
    expect(reincarnated.ok).toBe(true);
  }, 15_000);

  it("preserves archetype ordering (heavy < balanced < meeting) with zero deadlocks", () => {
    const heavy = runWorkerSimulation({
      label: "heavy-coder-8h",
      seed: 202,
      activeHoursPerDay: 7,
      keysPerActiveHour: 8000,
      clicksPerActiveHour: 600,
      scrollsPerActiveHour: 1200,
      meetingHoursPerDay: 1,
      includeOvernightOffline: false,
      maxDays: 40,
    });
    const meeting = runWorkerSimulation({
      label: "meeting-party-8h",
      seed: 303,
      activeHoursPerDay: 1.5,
      keysPerActiveHour: 2500,
      clicksPerActiveHour: 300,
      scrollsPerActiveHour: 400,
      meetingHoursPerDay: 6.5,
      includeOvernightOffline: false,
      maxDays: 40,
    });

    expect(heavy.ascensionDay).not.toBeNull();
    expect(meeting.ascensionDay).not.toBeNull();
    expect(heavy.passedCount).toBe(REALM_STAGES.length);
    expect(meeting.passedCount).toBe(REALM_STAGES.length);
    expect(heavy.ownedCount).toBe(12);
    expect(meeting.ownedCount).toBe(12);
    expect(heavy.ascensionDay ?? 99).toBeLessThan(20);
    expect(meeting.ascensionDay ?? 0).toBeGreaterThan(25);
  }, 15_000);

  it("keeps balanced worker with 4h x0.5 overnight offline inside 18-26 workdays", () => {
    const overnightBalanced = runWorkerSimulation({
      label: "balanced-4h-half-offline",
      seed: 101,
      activeHoursPerDay: 6,
      keysPerActiveHour: 3000,
      clicksPerActiveHour: 400,
      scrollsPerActiveHour: 600,
      meetingHoursPerDay: 2,
      includeOvernightOffline: true,
      maxDays: 30,
    });

    expect(overnightBalanced.ascensionDay).not.toBeNull();
    expect(overnightBalanced.ascensionDay).toBeGreaterThanOrEqual(18);
    expect(overnightBalanced.ascensionDay).toBeLessThanOrEqual(26);
    expect(overnightBalanced.passedCount).toBe(REALM_STAGES.length);
    expect(overnightBalanced.ownedCount).toBe(12);
    assertNoNumericCorruption(overnightBalanced.finalState);
  }, 15_000);

  it("proves every realm stage is clearable purely via -30% retry reduction (no shield)", () => {
    for (let stageIndex = 0; stageIndex < REALM_STAGES.length; stageIndex += 1) {
      const stage = REALM_STAGES[stageIndex];
      const base = createInitialState({ nowMs: START_MS, dateKey: BASE_DATE_KEY, seed: 404 });
      let state: GameState = { ...base, stageIndex, qi: stage?.qiRequired ?? 2500 };
      let nowMs = START_MS;
      let passed = false;

      for (let attempt = 0; attempt < 4 && !passed; attempt += 1) {
        const retry = dispatchAction(state, { type: "RETRY_TRIBULATION" });
        expect(retry.ok).toBe(true);
        if (!retry.ok) break;
        nowMs += 30_000;
        const resolved = tick(retry.value.state, nowMs);
        state = resolved.state;
        passed = resolved.events.some((e) => e.type === "tribulationResolved" && e.passed);
        if (!passed) {
          nowMs += 180_000;
          state = tick(state, nowMs).state;
        }
      }

      expect(passed).toBe(true);
    }
  });
});
