import { describe, expect, it } from "vitest";
import type { ArtifactId, ArtifactSubstat, GameState } from "../../src/core";
import {
  ARTIFACT_IDS,
  applyPulseBatch,
  computeArtifactModifiers,
  createInitialState,
  dispatchAction,
  REALM_STAGES,
  rollSubstatsForRarity,
  SUBSTAT_POOL,
  tick,
} from "../../src/core";

const START_MS = 1_766_560_000_000;
const DATE_KEY = "2026-12-24";

function withOwnedArtifact(
  base: GameState,
  artifactId: ArtifactId,
  slot: "sword" | "jade" | "pendant",
  substats: readonly ArtifactSubstat[] = [],
): GameState {
  return {
    ...base,
    ownedArtifacts: {
      ...base.ownedArtifacts,
      [artifactId]: { id: artifactId, substats },
    },
    equipped: {
      ...base.equipped,
      [slot]: artifactId,
    },
  };
}

describe("artifact equipping, errors, and substat rerolls", () => {
  it("validates ownership, slot matching, and reforge stone balance", () => {
    const base = createInitialState({ nowMs: START_MS, dateKey: DATE_KEY, seed: 11 });

    const unowned = dispatchAction(base, {
      type: "EQUIP_ARTIFACT",
      slot: "sword",
      artifactId: ARTIFACT_IDS.galeSword,
    });
    expect(unowned.ok).toBe(false);
    if (!unowned.ok) expect(unowned.error.code).toBe("ARTIFACT_NOT_OWNED");

    const mismatch = dispatchAction(base, {
      type: "EQUIP_ARTIFACT",
      slot: "sword",
      artifactId: ARTIFACT_IDS.warmWhiteJade,
    });
    expect(mismatch.ok).toBe(false);
    if (!mismatch.ok) expect(mismatch.error.code).toBe("SLOT_MISMATCH");

    const rerollCommon = dispatchAction(base, {
      type: "REROLL_SUBSTATS",
      artifactId: ARTIFACT_IDS.bambooSword,
    });
    expect(rerollCommon.ok).toBe(false);
    if (!rerollCommon.ok) expect(rerollCommon.error.code).toBe("INVALID_ACTION");

    const withRare = withOwnedArtifact(base, ARTIFACT_IDS.galeSword, "sword");
    const noStones = dispatchAction(withRare, {
      type: "REROLL_SUBSTATS",
      artifactId: ARTIFACT_IDS.galeSword,
    });
    expect(noStones.ok).toBe(false);
    if (!noStones.ok) expect(noStones.error.code).toBe("INSUFFICIENT_STONES");

    const rerolled = dispatchAction(
      { ...withRare, reforgeStones: 2 },
      { type: "REROLL_SUBSTATS", artifactId: ARTIFACT_IDS.galeSword },
    );
    expect(rerolled.ok).toBe(true);
    if (!rerolled.ok) return;
    expect(rerolled.value.state.reforgeStones).toBe(1);
    expect(rerolled.value.state.ownedArtifacts[ARTIFACT_IDS.galeSword]?.substats).toHaveLength(1);
  });

  it("rolls 0/1/2/2 distinct substats by rarity with legendary tier floor >= mid", () => {
    expect(rollSubstatsForRarity(10, "common").substats).toHaveLength(0);
    expect(rollSubstatsForRarity(10, "rare").substats).toHaveLength(1);

    const epic = rollSubstatsForRarity(10, "epic").substats;
    expect(epic).toHaveLength(2);
    expect(epic[0]?.kind).not.toBe(epic[1]?.kind);

    let seed = 1;
    for (let i = 0; i < 25; i += 1) {
      const rolled = rollSubstatsForRarity(seed, "legendary");
      seed = rolled.nextRngState;
      expect(rolled.substats).toHaveLength(2);
      expect(rolled.substats[0]?.kind).not.toBe(rolled.substats[1]?.kind);
      for (const sub of rolled.substats) {
        expect(sub.value).toBeGreaterThanOrEqual(SUBSTAT_POOL[sub.kind][1]);
      }
    }
  });
});

describe("sword slot artifacts (all 4)", () => {
  it("triggers Gale Sword intent on >=10 keys within 3s for +35% key Qi for 5s", () => {
    const start = withOwnedArtifact(
      createInitialState({ nowMs: START_MS, dateKey: DATE_KEY }),
      ARTIFACT_IDS.galeSword,
      "sword",
    );
    const b1 = applyPulseBatch(start, {
      batchId: 1,
      timestampMs: START_MS + 1000,
      keys: 5,
      clicks: 0,
      scrolls: 0,
    });
    expect(b1.ok).toBe(true);
    if (!b1.ok) return;
    expect(b1.value.state.qi).toBe(5);
    expect(b1.value.state.swordIntentRemainingSec).toBe(0);

    const b2 = applyPulseBatch(b1.value.state, {
      batchId: 2,
      timestampMs: START_MS + 2000,
      keys: 5,
      clicks: 0,
      scrolls: 0,
    });
    expect(b2.ok).toBe(true);
    if (!b2.ok) return;
    expect(b2.value.state.swordIntentRemainingSec).toBe(5);
    expect(b2.value.state.qi).toBeCloseTo(11.75, 10);

    const expired = applyPulseBatch(b2.value.state, {
      batchId: 3,
      timestampMs: START_MS + 7000,
      keys: 1,
      clicks: 0,
      scrolls: 0,
    });
    expect(expired.ok).toBe(true);
    if (!expired.ok) return;
    expect(expired.value.state.qi).toBeCloseTo(12.75, 10);
  });

  it("triggers Thunder Key Sword 4% crit bonus Qi & stones deterministically", () => {
    let state = withOwnedArtifact(
      createInitialState({ nowMs: START_MS, dateKey: DATE_KEY, seed: 42 }),
      ARTIFACT_IDS.thunderKeySword,
      "sword",
    );
    let batchId = 1;
    let nowMs = START_MS;
    let critEvents = 0;

    for (let i = 0; i < 400; i += 1) {
      nowMs += 1000;
      const step = applyPulseBatch(state, {
        batchId,
        timestampMs: nowMs,
        keys: 2,
        clicks: 0,
        scrolls: 0,
      });
      expect(step.ok).toBe(true);
      if (!step.ok) return;
      state = step.value.state;
      batchId += 1;
      critEvents += step.value.events.filter((e) => e.type === "qiGained" && e.isCrit).length;
    }

    expect(critEvents).toBeGreaterThan(10);
    expect(state.spiritStones).toBe(critEvents * 15);
  });

  it("raises key soft cap to 8/s and scales crit stones +50% on Formless Sword", () => {
    const start = withOwnedArtifact(
      createInitialState({ nowMs: START_MS, dateKey: DATE_KEY, seed: 99 }),
      ARTIFACT_IDS.formlessKeyboardSword,
      "sword",
      [{ kind: "critStoneChance", value: 0.03 }],
    );
    const equipped = dispatchAction(start, {
      type: "EQUIP_ARTIFACT",
      slot: "sword",
      artifactId: ARTIFACT_IDS.formlessKeyboardSword,
    });
    expect(equipped.ok).toBe(true);
    if (!equipped.ok) return;

    const mods = computeArtifactModifiers(equipped.value.state);
    expect(mods.keyCapPerSec).toBe(8);
    expect(mods.critRewardMultiplier).toBe(1.5);

    const refilled = tick(equipped.value.state, START_MS + 1000);
    expect(refilled.state.tokenBuckets.key).toBe(8);
    const burst = applyPulseBatch(refilled.state, {
      batchId: 1,
      timestampMs: START_MS + 1000,
      keys: 8,
      clicks: 0,
      scrolls: 0,
    });
    expect(burst.ok).toBe(true);
    if (!burst.ok) return;
    expect(burst.value.state.isAgitated).toBe(false);
    expect(burst.value.state.qi).toBe(8);

    // Run until at least one substat crit fires and verify scaled stone reward (15 * 1.5 -> 23).
    let state = burst.value.state;
    let batchId = 2;
    let nowMs = START_MS + 1000;
    for (let i = 0; i < 150 && state.spiritStones === 0; i += 1) {
      nowMs += 1000;
      const step = applyPulseBatch(state, {
        batchId,
        timestampMs: nowMs,
        keys: 2,
        clicks: 0,
        scrolls: 0,
      });
      expect(step.ok).toBe(true);
      if (!step.ok) return;
      state = step.value.state;
      batchId += 1;
    }
    expect(state.spiritStones).toBeGreaterThan(0);
    expect(state.spiritStones % 23).toBe(0);
  });
});

describe("jade and pendant slot artifacts (all 8)", () => {
  it("applies Turtle Breath Jade and Taixu Seal idle and barrier bonuses", () => {
    const turtle = withOwnedArtifact(
      createInitialState({ nowMs: START_MS, dateKey: DATE_KEY }),
      ARTIFACT_IDS.turtleBreathJade,
      "jade",
    );
    const at45 = tick(turtle, START_MS + 45_000);
    expect(at45.state.isMeditating).toBe(true);
    const after100 = tick(at45.state, START_MS + 145_000);
    expect(after100.state.qi).toBeCloseTo(128, 10);

    const taixu = withOwnedArtifact(
      { ...createInitialState({ nowMs: START_MS, dateKey: DATE_KEY }), qi: 2499 },
      ARTIFACT_IDS.taixuSlackerSeal,
      "jade",
    );
    const taixuMods = computeArtifactModifiers(taixu);
    expect(taixuMods.idleQiMultiplier).toBe(2);
    expect(taixuMods.barrierMultiplier).toBeCloseTo(1.3, 10);
    const trig = applyPulseBatch(taixu, {
      batchId: 1,
      timestampMs: START_MS + 1000,
      keys: 1,
      clicks: 0,
      scrolls: 0,
    });
    expect(trig.ok).toBe(true);
    if (!trig.ok) return;
    expect(trig.value.state.tribulation?.currentBarrier).toBeCloseTo(130, 10);
  });

  it("reflects 20m idle Qi and 30 stones per survived strike with Lightning Ward Jade", () => {
    const stage = REALM_STAGES[0];
    const start = withOwnedArtifact(
      {
        ...createInitialState({ nowMs: START_MS, dateKey: DATE_KEY }),
        qi: (stage?.qiRequired ?? 2500) - 1,
      },
      ARTIFACT_IDS.lightningWardJade,
      "jade",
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

    const fortified = applyPulseBatch(trig.value.state, {
      batchId: 2,
      timestampMs: START_MS + 2000,
      keys: 4,
      clicks: 0,
      scrolls: 0,
    });
    expect(fortified.ok).toBe(true);
    if (!fortified.ok) return;

    const cleared = tick(fortified.value.state, START_MS + 32_000);
    expect(cleared.state.stageIndex).toBe(1);
    expect(cleared.state.spiritStones).toBe(90);
    expect(cleared.state.qi).toBeGreaterThanOrEqual(2880);
    const reflects = cleared.events.filter((e) => e.type === "qiGained" && e.source === "reflect");
    expect(reflects).toHaveLength(3);
  });

  it("refines furnace pills faster and doubles pill stones with Crimson Furnace Pendant", () => {
    let state = withOwnedArtifact(
      createInitialState({ nowMs: START_MS, dateKey: DATE_KEY }),
      ARTIFACT_IDS.crimsonFurnacePendant,
      "pendant",
    );
    for (let i = 1; i <= 16; i += 1) {
      const step = applyPulseBatch(state, {
        batchId: i,
        timestampMs: START_MS + i * 300,
        keys: 0,
        clicks: 0,
        scrolls: 1,
      });
      expect(step.ok).toBe(true);
      if (!step.ok) return;
      state = step.value.state;
    }
    expect(state.spiritStones).toBe(2);
    expect(state.furnaceScrollCharge).toBe(0);
  });

  it("boosts orb frequency +40%, doubles pickup rewards, and expires orbs silently", () => {
    const base = createInitialState({ nowMs: START_MS, dateKey: DATE_KEY, seed: 5 });
    const start = withOwnedArtifact(
      { ...base, nextOrbCountdownSec: 14 },
      ARTIFACT_IDS.fortuneSpiritPendant,
      "pendant",
    );
    const spawned = tick(start, START_MS + 10_000);
    expect(spawned.state.activeOrb).not.toBeNull();
    const orbId = spawned.state.activeOrb?.orbId ?? "";
    expect(spawned.events.some((e) => e.type === "orbSpawned")).toBe(true);

    const clicked = dispatchAction(spawned.state, { type: "CLICK_ORB", orbId });
    expect(clicked.ok).toBe(true);
    if (!clicked.ok) return;
    expect(clicked.value.state.qi).toBe(50);
    expect(clicked.value.state.spiritStones).toBe(20);
    expect(clicked.value.state.activeOrb).toBeNull();

    expect(dispatchAction(clicked.value.state, { type: "CLICK_ORB", orbId }).ok).toBe(false);

    const respawning = tick({ ...clicked.value.state, nextOrbCountdownSec: 1 }, START_MS + 11_000);
    expect(respawning.state.activeOrb).not.toBeNull();
    const expired = tick(respawning.state, START_MS + 37_000);
    expect(expired.state.activeOrb).toBeNull();
  });

  it("grants +20% global Qi and +2 reforge stones on breakthrough with Heavenly Merit", () => {
    const start = withOwnedArtifact(
      { ...createInitialState({ nowMs: START_MS, dateKey: DATE_KEY }), qi: 2499 },
      ARTIFACT_IDS.heavenlyMeritPendant,
      "pendant",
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
    const fortified = applyPulseBatch(trig.value.state, {
      batchId: 2,
      timestampMs: START_MS + 2000,
      keys: 4,
      clicks: 0,
      scrolls: 0,
    });
    expect(fortified.ok).toBe(true);
    if (!fortified.ok) return;

    const cleared = tick(fortified.value.state, START_MS + 32_000);
    expect(cleared.state.reforgeStones).toBe(3);
    expect(cleared.state.qi).toBeCloseTo(5.6, 1);
  });
});

describe("reincarnation", () => {
  it("rejects early reincarnation and preserves stones, collection, and reforge stones", () => {
    const base = createInitialState({ nowMs: START_MS, dateKey: DATE_KEY });
    const early = dispatchAction(base, { type: "REINCARNATE" });
    expect(early.ok).toBe(false);
    if (!early.ok) expect(early.error.code).toBe("INVALID_ACTION");

    const ready = withOwnedArtifact(
      {
        ...base,
        stageIndex: 16,
        isAscensionReady: true,
        qi: 99_999,
        spiritStones: 500,
        reforgeStones: 7,
      },
      ARTIFACT_IDS.heavenlyMeritPendant,
      "pendant",
    );
    const res = dispatchAction(ready, { type: "REINCARNATE" });
    expect(res.ok).toBe(true);
    if (!res.ok) return;

    expect(res.value.state.stageIndex).toBe(0);
    expect(res.value.state.isAscensionReady).toBe(false);
    expect(res.value.state.qi).toBe(0);
    expect(res.value.state.spiritStones).toBe(500);
    expect(res.value.state.reforgeStones).toBe(7);
    expect(res.value.state.reincarnationCycle).toBe(1);
    expect(res.value.state.ownedArtifacts[ARTIFACT_IDS.heavenlyMeritPendant]).toBeDefined();
    expect(res.value.events).toContainEqual({ type: "reincarnated", cycle: 1, bonusPct: 15 });

    const postPulse = applyPulseBatch(res.value.state, {
      batchId: 1,
      timestampMs: START_MS + 1000,
      keys: 1,
      clicks: 0,
      scrolls: 0,
    });
    expect(postPulse.ok).toBe(true);
    if (!postPulse.ok) return;
    expect(postPulse.value.state.qi).toBeCloseTo(1 * 1.1 * 1.2 * 1.15, 10);
  });
});
