import { describe, expect, it } from "vitest";
import type { GameState } from "../../src/core";
import {
  ACHIEVEMENT_DEFINITIONS,
  ARTIFACT_IDS,
  ARTIFACT_RESONANCE_DEFINITIONS,
  ARTIFACTS,
  applyPulseBatch,
  computeArtifactModifiers,
  computeSaveChecksum,
  createInitialState,
  dispatchAction,
  getSelectedSealText,
  INCENSE_DURATION_SEC,
  LOCKED_REROLL_SPIRIT_STONE_COST,
  MAX_INCENSE_DURATION_SEC,
  MAX_WARD_TALISMANS,
  parseSaveEnvelope,
  SHOP_ITEMS,
  SUBSTAT_POOL,
  tick,
} from "../../src/core";
import { parsePanelCommandEnvelope } from "../../src/shared/bridge-contracts";

const START_MS = 1_766_600_000_000;
const DATE_KEY = "2026-12-29";

describe("v0.3.0 Spirit Stone market (reforge stone, ward talisman, incense)", () => {
  it("buys reforge stones, ward talismans, and incense with balance and cap checks", () => {
    expect(SHOP_ITEMS).toHaveLength(3);
    const poor = createInitialState({ nowMs: START_MS, dateKey: DATE_KEY });
    const noFunds = dispatchAction(poor, { type: "BUY_SHOP_ITEM", itemId: "reforge_stone" });
    expect(noFunds.ok).toBe(false);
    if (!noFunds.ok) expect(noFunds.error.code).toBe("INSUFFICIENT_STONES");

    let state: GameState = { ...poor, spiritStones: 2000 };
    const buyReforge = dispatchAction(state, { type: "BUY_SHOP_ITEM", itemId: "reforge_stone" });
    expect(buyReforge.ok).toBe(true);
    if (!buyReforge.ok) return;
    state = buyReforge.value.state;
    expect(state.reforgeStones).toBe(1);
    expect(state.spiritStones).toBe(1920);
    expect(buyReforge.value.events).toContainEqual({
      type: "shopPurchased",
      itemId: "reforge_stone",
      costSpiritStones: 80,
    });

    for (let i = 0; i < MAX_WARD_TALISMANS; i += 1) {
      const res = dispatchAction(state, { type: "BUY_SHOP_ITEM", itemId: "ward_talisman" });
      expect(res.ok).toBe(true);
      if (!res.ok) return;
      state = res.value.state;
    }
    expect(state.wardTalismans).toBe(MAX_WARD_TALISMANS);
    const overCapTalisman = dispatchAction(state, {
      type: "BUY_SHOP_ITEM",
      itemId: "ward_talisman",
    });
    expect(overCapTalisman.ok).toBe(false);
    if (!overCapTalisman.ok) expect(overCapTalisman.error.code).toBe("INVALID_ACTION");

    // Stack incense up to 30m cap (3 purchases of 10m each).
    for (let i = 0; i < 3; i += 1) {
      const res = dispatchAction(state, { type: "BUY_SHOP_ITEM", itemId: "incense_stick" });
      expect(res.ok).toBe(true);
      if (!res.ok) return;
      state = res.value.state;
    }
    expect(state.incenseRemainingSec).toBe(MAX_INCENSE_DURATION_SEC);
    expect(dispatchAction(state, { type: "BUY_SHOP_ITEM", itemId: "incense_stick" }).ok).toBe(
      false,
    );

    // Incense boosts global Qi by +25% and ticks down cleanly.
    expect(computeArtifactModifiers(state).globalQiMultiplier).toBeCloseTo(1.25, 10);
    const ticked = tick(state, START_MS + INCENSE_DURATION_SEC * 1000);
    expect(ticked.state.incenseRemainingSec).toBe(MAX_INCENSE_DURATION_SEC - INCENSE_DURATION_SEC);
  });

  it("auto-consumes 1 ward talisman on tribulation start for +25% starting barrier", () => {
    const start: GameState = {
      ...createInitialState({ nowMs: START_MS, dateKey: DATE_KEY }),
      qi: 2499,
      wardTalismans: 2,
    };
    const trig = applyPulseBatch(start, {
      batchId: 1,
      timestampMs: START_MS + 1000,
      keys: 1,
      clicks: 0,
      scrolls: 0,
    });
    expect(trig.ok).toBe(true);
    if (!trig.ok) return;
    // lianqi-1 base 100 * 1.2 (warm white jade) * 1.25 (ward talisman) = 150 barrier.
    expect(trig.value.state.wardTalismans).toBe(1);
    expect(trig.value.state.tribulation?.currentBarrier).toBeCloseTo(150, 10);
  });
});

describe("v0.3.0 substat locking and resonance codex", () => {
  it("locks one substat on epic/legendary rerolls, charges 60 stones, and respects pity", () => {
    expect(ARTIFACT_RESONANCE_DEFINITIONS).toHaveLength(4);
    const base = createInitialState({ nowMs: START_MS, dateKey: DATE_KEY, seed: 42 });

    // Rare artifact (1 substat) cannot use locked reroll.
    const rareState: GameState = {
      ...base,
      reforgeStones: 3,
      spiritStones: 200,
      ownedArtifacts: {
        ...base.ownedArtifacts,
        [ARTIFACT_IDS.galeSword]: {
          id: ARTIFACT_IDS.galeSword,
          substats: [{ kind: "keyQiPct", value: 0.08 }],
        },
      },
    };
    const rareLocked = dispatchAction(rareState, {
      type: "REROLL_SUBSTATS",
      artifactId: ARTIFACT_IDS.galeSword,
      lockedIndex: 0,
    });
    expect(rareLocked.ok).toBe(false);
    if (!rareLocked.ok) expect(rareLocked.error.code).toBe("INVALID_ACTION");

    // Epic artifact with insufficient spirit stones fails locked reroll.
    const epicPoor: GameState = {
      ...base,
      reforgeStones: 3,
      spiritStones: LOCKED_REROLL_SPIRIT_STONE_COST - 1,
      ownedArtifacts: {
        ...base.ownedArtifacts,
        [ARTIFACT_IDS.thunderKeySword]: {
          id: ARTIFACT_IDS.thunderKeySword,
          substats: [
            { kind: "keyQiPct", value: 0.12 },
            { kind: "idleQiPct", value: 0.08 },
          ],
        },
      },
    };
    const poorRes = dispatchAction(epicPoor, {
      type: "REROLL_SUBSTATS",
      artifactId: ARTIFACT_IDS.thunderKeySword,
      lockedIndex: 0,
    });
    expect(poorRes.ok).toBe(false);
    if (!poorRes.ok) expect(poorRes.error.code).toBe("INSUFFICIENT_STONES");

    // Locked reroll at pity=2 keeps slot 0 intact and guarantees tier-2 on slot 1 with distinct kind.
    const epicReady: GameState = {
      ...epicPoor,
      spiritStones: 200,
      reforgePityCount: 2,
    };
    const lockedRes = dispatchAction(epicReady, {
      type: "REROLL_SUBSTATS",
      artifactId: ARTIFACT_IDS.thunderKeySword,
      lockedIndex: 0,
    });
    expect(lockedRes.ok).toBe(true);
    if (!lockedRes.ok) return;
    expect(lockedRes.value.state.spiritStones).toBe(200 - LOCKED_REROLL_SPIRIT_STONE_COST);
    expect(lockedRes.value.state.reforgeStones).toBe(2);
    expect(lockedRes.value.state.reforgePityCount).toBe(0);

    const subs = lockedRes.value.state.ownedArtifacts[ARTIFACT_IDS.thunderKeySword]?.substats;
    expect(subs).toHaveLength(2);
    expect(subs?.[0]).toEqual({ kind: "keyQiPct", value: 0.12 });
    const rolledSlot1 = subs?.[1];
    expect(rolledSlot1).toBeDefined();
    if (rolledSlot1 !== undefined) {
      expect(rolledSlot1.kind).not.toBe("keyQiPct");
      expect(rolledSlot1.value).toBe(SUBSTAT_POOL[rolledSlot1.kind][2]);
    }
  });
});

describe("v0.3.0 achievements, custom merit seals, v0.2.0 migration, and bridge contracts", () => {
  it("unlocks achievements monotonically and allows selecting/clearing unlocked seals", () => {
    expect(ACHIEVEMENT_DEFINITIONS).toHaveLength(8);
    const base = createInitialState({ nowMs: START_MS, dateKey: DATE_KEY });
    expect(getSelectedSealText(base)).toBeNull();

    // Reject selecting locked seal.
    const lockedPick = dispatchAction(base, {
      type: "SELECT_MERIT_SEAL",
      sealId: "stone_tycoon",
    });
    expect(lockedPick.ok).toBe(false);

    // Satisfy all 8 achievements and run a tick to evaluate them.
    const allOwned = Object.fromEntries(
      ARTIFACTS.map((def) => [def.id, { id: def.id, substats: [] }]),
    );
    const rich: GameState = {
      ...base,
      spiritStones: 1200,
      isAscensionReady: true,
      reincarnationCycle: 1,
      ownedArtifacts: allOwned,
      dailyMerit: { ...base.dailyMerit, keys: 10_500, tribulationsPassed: 1 },
      lifetimeStats: {
        ...base.lifetimeStats,
        totalTribulationsPassed: 3,
        encountersResolved: 5,
      },
    };
    const stepped = tick(rich, START_MS + 1000);
    expect(stepped.state.unlockedAchievements).toHaveLength(8);
    expect(stepped.events.filter((e) => e.type === "achievementUnlocked")).toHaveLength(8);

    // Select custom seal, verify text, then clear back to auto.
    const selected = dispatchAction(stepped.state, {
      type: "SELECT_MERIT_SEAL",
      sealId: "artifact_full",
    });
    expect(selected.ok).toBe(true);
    if (!selected.ok) return;
    expect(getSelectedSealText(selected.value.state)).toBe("万宝归宗");

    const cleared = dispatchAction(selected.value.state, {
      type: "SELECT_MERIT_SEAL",
      sealId: null,
    });
    expect(cleared.ok).toBe(true);
    if (!cleared.ok) return;
    expect(getSelectedSealText(cleared.value.state)).toBeNull();
  });

  it("migrates verified v0.2.0 saves seamlessly and parses v0.3.0 bridge commands", () => {
    const full = createInitialState({ nowMs: START_MS, dateKey: DATE_KEY });
    const v02State: Record<string, unknown> = { ...full };
    delete v02State.wardTalismans;
    delete v02State.incenseRemainingSec;
    delete v02State.unlockedAchievements;
    delete v02State.selectedSealId;

    const savedAtMs = START_MS + 500;
    const checksum = computeSaveChecksum(1, savedAtMs, v02State as unknown as GameState);
    const migrated = parseSaveEnvelope({
      schemaVersion: 1,
      savedAtMs,
      checksum,
      state: v02State,
    });
    expect(migrated.ok).toBe(true);
    if (migrated.ok) {
      expect(migrated.value.state.wardTalismans).toBe(0);
      expect(migrated.value.state.incenseRemainingSec).toBe(0);
      expect(migrated.value.state.unlockedAchievements).toEqual([]);
      expect(migrated.value.state.selectedSealId).toBeNull();
    }

    expect(
      parsePanelCommandEnvelope({
        requestId: "r-shop",
        command: {
          type: "ENGINE_ACTION",
          action: { type: "BUY_SHOP_ITEM", itemId: "incense_stick" },
        },
      }),
    ).not.toBeNull();
    expect(
      parsePanelCommandEnvelope({
        requestId: "r-seal",
        command: {
          type: "ENGINE_ACTION",
          action: { type: "SELECT_MERIT_SEAL", sealId: "stone_tycoon" },
        },
      }),
    ).not.toBeNull();
    expect(
      parsePanelCommandEnvelope({
        requestId: "r-lock",
        command: {
          type: "ENGINE_ACTION",
          action: {
            type: "REROLL_SUBSTATS",
            artifactId: ARTIFACT_IDS.thunderKeySword,
            lockedIndex: 1,
          },
        },
      }),
    ).not.toBeNull();
    expect(
      parsePanelCommandEnvelope({
        requestId: "r-bad-lock",
        command: {
          type: "ENGINE_ACTION",
          action: {
            type: "REROLL_SUBSTATS",
            artifactId: ARTIFACT_IDS.thunderKeySword,
            lockedIndex: 2,
          },
        },
      }),
    ).toBeNull();
  });
});
