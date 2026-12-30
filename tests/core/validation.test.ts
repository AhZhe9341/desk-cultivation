import { describe, expect, it } from "vitest";
import {
  ARTIFACT_IDS,
  ARTIFACTS,
  BASE_IDLE_QI_PER_SEC,
  ENCOUNTER_MIN_INTERVAL_SEC,
  MAX_IMPORT_SAVE_BYTES,
  QI_PER_CLICK,
  QI_PER_KEY,
  QI_PER_SCROLL,
  REALM_STAGES,
  STARTER_EQUIPPED,
  SUBSTAT_COUNT_BY_RARITY,
} from "../../src/core/constants";
import { nextRandom, randomInt, randomRange } from "../../src/core/rng";
import { createDefaultTalents } from "../../src/core/talents";
import type { GameState, RealmStageId, SaveEnvelopeV1, SaveRepository } from "../../src/core/types";
import {
  computeSaveChecksum,
  createSaveEnvelope,
  parseImportedSaveJson,
  parseSaveEnvelope,
  serializeSaveForExport,
  validatePulseBatch,
} from "../../src/core/validation";

function makeValidState(): GameState {
  return {
    stageIndex: 0,
    isAscensionReady: false,
    qi: 120,
    spiritStones: 30,
    reforgeStones: 2,
    wardTalismans: 0,
    incenseRemainingSec: 0,
    reincarnationCycle: 0,
    lastBatchId: 5,
    lastTickMs: 1_766_560_000_000,
    rngState: 0x12345678,
    isMeditating: false,
    idleElapsedSec: 0,
    isAgitated: false,
    agitatedRemainingSec: 0,
    injuryRemainingSec: 0,
    tribulationRetryCount: 0,
    shieldCooldownSec: 0,
    shieldActiveSec: 0,
    swordIntentRemainingSec: 0,
    returnFocusRemainingSec: 0,
    recentKeyTimestampsMs: [],
    furnaceScrollCharge: 0,
    reforgePityCount: 0,
    nextOrbCountdownSec: 600,
    nextEncounterCountdownSec: ENCOUNTER_MIN_INTERVAL_SEC,
    tokenBuckets: { key: 6, click: 3, scroll: 1 },
    equipped: { ...STARTER_EQUIPPED },
    ownedArtifacts: {
      [ARTIFACT_IDS.bambooSword]: { id: ARTIFACT_IDS.bambooSword, substats: [] },
      [ARTIFACT_IDS.warmWhiteJade]: { id: ARTIFACT_IDS.warmWhiteJade, substats: [] },
      [ARTIFACT_IDS.spiritGrassPendant]: { id: ARTIFACT_IDS.spiritGrassPendant, substats: [] },
    },
    tribulation: null,
    activeOrb: null,
    activeEncounter: null,
    talents: createDefaultTalents(),
    unlockedAchievements: [],
    selectedSealId: null,
    dailyMerit: {
      dateKey: "2026-12-24",
      keys: 100,
      clicks: 20,
      scrolls: 30,
      qiGained: 170,
      stonesGained: 0,
      tribulationsPassed: 0,
      tribulationsFailed: 0,
    },
    meritHistory: [],
    lifetimeStats: {
      totalKeys: 100,
      totalClicks: 20,
      totalScrolls: 30,
      totalQiGained: 170,
      totalTribulationsPassed: 0,
      totalTribulationsFailed: 0,
      encountersResolved: 0,
      fastestAscensionMs: null,
      currentCycleStartedAtMs: 1_766_560_000_000,
    },
  };
}

describe("core constants", () => {
  it("defines 17 realm stages totaling 1,187,200 Qi", () => {
    expect(REALM_STAGES).toHaveLength(17);
    const totalQi = REALM_STAGES.reduce((sum, stage) => sum + stage.qiRequired, 0);
    expect(totalQi).toBe(1_187_200);
  });

  it("defines 15 artifacts evenly split across 3 slots with decoupled taixu seal", () => {
    expect(ARTIFACTS).toHaveLength(15);
    expect(ARTIFACTS.filter((a) => a.slot === "sword")).toHaveLength(5);
    expect(ARTIFACTS.filter((a) => a.slot === "jade")).toHaveLength(5);
    expect(ARTIFACTS.filter((a) => a.slot === "pendant")).toHaveLength(5);
    expect(SUBSTAT_COUNT_BY_RARITY).toEqual({ common: 0, rare: 1, epic: 2, legendary: 2 });

    const taixu = ARTIFACTS.find((a) => a.id === ARTIFACT_IDS.taixuSlackerSeal);
    expect(taixu?.summary).not.toContain("伪装");
  });

  it("matches the active 1-hour Qi baseline (~1.78x idle)", () => {
    const activeHour = 3000 * QI_PER_KEY + 400 * QI_PER_CLICK + 600 * QI_PER_SCROLL;
    const mixedHour = activeHour + 900 * BASE_IDLE_QI_PER_SEC;
    const idleHour = 3600 * BASE_IDLE_QI_PER_SEC;
    expect(mixedHour).toBe(5120);
    expect(idleHour).toBe(2880);
  });
});

describe("deterministic rng", () => {
  it("reproduces identical sequences for the same seed", () => {
    const firstRun: number[] = [];
    let s1 = 42;
    for (let i = 0; i < 5; i += 1) {
      const step = nextRandom(s1);
      firstRun.push(step.value);
      s1 = step.nextState;
    }

    const secondRun: number[] = [];
    let s2 = 42;
    for (let i = 0; i < 5; i += 1) {
      const step = nextRandom(s2);
      secondRun.push(step.value);
      s2 = step.nextState;
    }

    expect(firstRun).toEqual(secondRun);
    expect(firstRun.every((v) => v >= 0 && v < 1)).toBe(true);
  });

  it("bounds randomRange and randomInt outputs", () => {
    const rangeStep = randomRange(99, 480, 900);
    expect(rangeStep.value).toBeGreaterThanOrEqual(480);
    expect(rangeStep.value).toBeLessThan(900);

    const intStep = randomInt(99, 1, 3);
    expect(Number.isInteger(intStep.value)).toBe(true);
    expect(intStep.value).toBeGreaterThanOrEqual(1);
    expect(intStep.value).toBeLessThanOrEqual(3);
  });
});

describe("validatePulseBatch", () => {
  it("accepts valid batches and strips unexpected extra fields", () => {
    const raw = {
      batchId: 1,
      timestampMs: 1000,
      keys: 5,
      clicks: 2,
      scrolls: 1,
      keyCode: "KeyA",
      char: "a",
    };
    const result = validatePulseBatch(raw);
    expect(result).toEqual({
      ok: true,
      value: { batchId: 1, timestampMs: 1000, keys: 5, clicks: 2, scrolls: 1 },
    });
    if (result.ok) {
      expect("keyCode" in result.value).toBe(false);
      expect("char" in result.value).toBe(false);
    }
  });

  it.each([
    ["non-object", null],
    ["zero batchId", { batchId: 0, timestampMs: 100, keys: 0, clicks: 0, scrolls: 0 }],
    ["negative keys", { batchId: 1, timestampMs: 100, keys: -1, clicks: 0, scrolls: 0 }],
    ["float clicks", { batchId: 1, timestampMs: 100, keys: 0, clicks: 1.5, scrolls: 0 }],
    ["NaN scrolls", { batchId: 1, timestampMs: 100, keys: 0, clicks: 0, scrolls: Number.NaN }],
    [
      "Infinity timestamp",
      { batchId: 1, timestampMs: Number.POSITIVE_INFINITY, keys: 1, clicks: 0, scrolls: 0 },
    ],
    ["over max batch cap", { batchId: 1, timestampMs: 100, keys: 1001, clicks: 0, scrolls: 0 }],
  ])("rejects invalid pulse batch: %s", (_label, input) => {
    const result = validatePulseBatch(input);
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.error.code).toBe("INVALID_PULSE_BATCH");
    }
  });
});

describe("parseSaveEnvelope, legacy v0.1.x migration, and export/import", () => {
  it("round-trips a valid envelope with tribulation, orb, encounter, and substats", () => {
    const base = makeValidState();
    const state: GameState = {
      ...base,
      ownedArtifacts: {
        ...base.ownedArtifacts,
        [ARTIFACT_IDS.galeSword]: {
          id: ARTIFACT_IDS.galeSword,
          substats: [{ kind: "keyQiPct", value: 0.08 }],
        },
      },
      equipped: { ...base.equipped, sword: ARTIFACT_IDS.galeSword },
      tribulation: {
        stageId: "lianqi-1" as RealmStageId,
        isMajor: false,
        totalStrikes: 3,
        strikesLanded: 1,
        totalDamage: 120,
        elapsedSec: 10,
        durationSec: 30,
        currentBarrier: 80,
        bufferedQi: 50,
      },
      activeOrb: { orbId: "orb-1", kind: "spirit_orb", expiresAtMs: 1_766_560_025_000 },
      activeEncounter: {
        encounterId: "enc-1",
        kind: "spirit_vein",
        title: "灵脉波动",
        summary: "地脉灵气微涌",
        primaryLabel: "引灵入体",
        secondaryLabel: "凝脉成石",
        expiresAtMs: 1_766_560_045_000,
      },
    };
    const envelope = createSaveEnvelope(state, 1_766_560_000_500);
    const serialized = JSON.stringify({
      state: { ...state, dailyMerit: { ...state.dailyMerit } },
      checksum: envelope.checksum,
      savedAtMs: envelope.savedAtMs,
      schemaVersion: envelope.schemaVersion,
    });

    const parsed = parseSaveEnvelope(serialized);
    expect(parsed.ok).toBe(true);
    if (parsed.ok) {
      expect(parsed.value.state.qi).toBe(120);
      expect(parsed.value.checksum).toBe(computeSaveChecksum(1, envelope.savedAtMs, state));
    }
  });

  it("migrates verified v0.1.x saves and rejects tampered legacy saves", () => {
    const full = makeValidState();
    const legacyState: Record<string, unknown> = { ...full };
    delete legacyState.returnFocusRemainingSec;
    delete legacyState.reforgePityCount;
    delete legacyState.nextEncounterCountdownSec;
    delete legacyState.activeEncounter;
    delete legacyState.talents;
    delete legacyState.meritHistory;
    delete legacyState.lifetimeStats;
    delete legacyState.wardTalismans;
    delete legacyState.incenseRemainingSec;
    delete legacyState.unlockedAchievements;
    delete legacyState.selectedSealId;
    legacyState.reincarnationCycle = 2;

    const savedAtMs = 1_766_560_000_999;
    const legacyChecksum = computeSaveChecksum(1, savedAtMs, legacyState as unknown as GameState);
    const parsed = parseSaveEnvelope({
      schemaVersion: 1,
      savedAtMs,
      checksum: legacyChecksum,
      state: legacyState,
    });
    expect(parsed.ok).toBe(true);
    if (parsed.ok) {
      expect(parsed.value.state.reincarnationCycle).toBe(2);
      expect(parsed.value.state.talents).toEqual(createDefaultTalents());
      expect(parsed.value.state.reforgePityCount).toBe(0);
      expect(parsed.value.state.meritHistory).toEqual([]);
      expect(parsed.value.state.lifetimeStats.totalKeys).toBe(100);
      expect(parsed.value.checksum).toBe(computeSaveChecksum(1, savedAtMs, parsed.value.state));
    }

    const tamperedLegacy = parseSaveEnvelope({
      schemaVersion: 1,
      savedAtMs,
      checksum: legacyChecksum,
      state: { ...legacyState, qi: 999_999 },
    });
    expect(tamperedLegacy.ok).toBe(false);
    if (!tamperedLegacy.ok) {
      expect(tamperedLegacy.error.code).toBe("SAVE_CORRUPTED");
    }
  });

  it("exports and imports save JSON with strict empty & byte-limit guards", () => {
    const state = makeValidState();
    const exported = serializeSaveForExport(state, 1_766_560_001_000);
    const imported = parseImportedSaveJson(exported);
    expect(imported.ok).toBe(true);
    if (imported.ok) {
      expect(imported.value.state).toEqual(state);
    }

    const emptyRes = parseImportedSaveJson("   ");
    expect(emptyRes.ok).toBe(false);
    if (!emptyRes.ok) {
      expect(emptyRes.error.code).toBe("SAVE_CORRUPTED");
    }

    const huge = "a".repeat(MAX_IMPORT_SAVE_BYTES + 10);
    const tooLarge = parseImportedSaveJson(huge);
    expect(tooLarge.ok).toBe(false);
    if (!tooLarge.ok) {
      expect(tooLarge.error.code).toBe("SAVE_IMPORT_TOO_LARGE");
    }
  });

  it("rejects malformed JSON strings and non-object envelopes", () => {
    for (const bad of ["{broken", "[]", 42]) {
      const parsed = parseSaveEnvelope(bad);
      expect(parsed.ok).toBe(false);
      if (!parsed.ok) {
        expect(parsed.error.code).toBe("SAVE_CORRUPTED");
      }
    }
  });

  it("rejects unsupported schemaVersion", () => {
    const envelope = createSaveEnvelope(makeValidState(), 1000);
    const parsed = parseSaveEnvelope({ ...envelope, schemaVersion: 2 });
    expect(parsed.ok).toBe(false);
    if (!parsed.ok) {
      expect(parsed.error.code).toBe("UNSUPPORTED_SAVE_VERSION");
    }
  });

  it("rejects invalid checksum format and tampered state", () => {
    const envelope = createSaveEnvelope(makeValidState(), 1000);
    const badFormat = parseSaveEnvelope({ ...envelope, checksum: "NOT_HEX" });
    expect(badFormat.ok).toBe(false);
    if (!badFormat.ok) {
      expect(badFormat.error.code).toBe("SAVE_CORRUPTED");
    }

    const tampered = parseSaveEnvelope({ ...envelope, state: { ...envelope.state, qi: 999_999 } });
    expect(tampered.ok).toBe(false);
    if (!tampered.ok) {
      expect(tampered.error.code).toBe("SAVE_CORRUPTED");
    }
  });

  it("rejects invalid slot, unowned artifact, bad dateKey, or over-spent talents", () => {
    const state = makeValidState();
    const badSlot = createSaveEnvelope(
      { ...state, equipped: { ...state.equipped, sword: ARTIFACT_IDS.warmWhiteJade } },
      1000,
    );
    expect(parseSaveEnvelope(badSlot).ok).toBe(false);

    const unowned = createSaveEnvelope(
      { ...state, equipped: { ...state.equipped, sword: ARTIFACT_IDS.galeSword } },
      1000,
    );
    expect(parseSaveEnvelope(unowned).ok).toBe(false);

    const badDate = createSaveEnvelope(
      { ...state, dailyMerit: { ...state.dailyMerit, dateKey: "2026/12/24" } },
      1000,
    );
    expect(parseSaveEnvelope(badDate).ok).toBe(false);

    const badTalents = createSaveEnvelope(
      { ...state, talents: { ...state.talents, breathingMethod: 1 } },
      1000,
    );
    expect(parseSaveEnvelope(badTalents).ok).toBe(false);
  });

  it("rejects saves with invalid tribulation, orb, encounter, history, or substat fields", () => {
    const state = makeValidState();
    const badTrib = createSaveEnvelope(
      {
        ...state,
        tribulation: {
          stageId: "unknown-stage" as RealmStageId,
          isMajor: false,
          totalStrikes: 3,
          strikesLanded: 0,
          totalDamage: 100,
          elapsedSec: 0,
          durationSec: 30,
          currentBarrier: 100,
          bufferedQi: 0,
        },
      },
      1000,
    );
    expect(parseSaveEnvelope(badTrib).ok).toBe(false);

    const badOrb = createSaveEnvelope(
      {
        ...state,
        activeOrb: { orbId: "", kind: "spirit_orb", expiresAtMs: 1000 },
      },
      1000,
    );
    expect(parseSaveEnvelope(badOrb).ok).toBe(false);

    const badEncounter = createSaveEnvelope(
      {
        ...state,
        activeEncounter: {
          encounterId: "",
          kind: "spirit_vein",
          title: "灵脉波动",
          summary: "",
          primaryLabel: "a",
          secondaryLabel: "b",
          expiresAtMs: 1000,
        },
      },
      1000,
    );
    expect(parseSaveEnvelope(badEncounter).ok).toBe(false);

    const badSubstat = createSaveEnvelope(
      {
        ...state,
        ownedArtifacts: {
          ...state.ownedArtifacts,
          [ARTIFACT_IDS.bambooSword]: {
            id: ARTIFACT_IDS.bambooSword,
            substats: [{ kind: "keyQiPct", value: -0.1 }],
          },
        },
      },
      1000,
    );
    expect(parseSaveEnvelope(badSubstat).ok).toBe(false);
  });

  it("matches SaveRepository nullable envelope contract", async () => {
    const envelope: SaveEnvelopeV1 = createSaveEnvelope(makeValidState(), 1000);
    const memoryRepo: SaveRepository = {
      load: async () => ({ ok: true, value: null }),
      save: async () => ({ ok: true, value: undefined }),
    };

    expect(await memoryRepo.load()).toEqual({ ok: true, value: null });
    expect(await memoryRepo.save(envelope)).toEqual({ ok: true, value: undefined });
  });

  it("rejects malformed v0.3.0 fields, invalid history/lifetime stats, and bad schema types", () => {
    const base = makeValidState();

    expect(
      parseSaveEnvelope({ schemaVersion: "1", savedAtMs: 0, checksum: "00000000", state: base }).ok,
    ).toBe(false);
    expect(
      parseSaveEnvelope({ schemaVersion: 1, savedAtMs: -5, checksum: "00000000", state: base }).ok,
    ).toBe(false);
    expect(
      parseSaveEnvelope({ schemaVersion: 1, savedAtMs: 10, checksum: "00000000", state: null }).ok,
    ).toBe(false);

    const badTalisman = createSaveEnvelope({ ...base, wardTalismans: 99 }, 1000);
    expect(parseSaveEnvelope(badTalisman).ok).toBe(false);

    const badIncense = createSaveEnvelope({ ...base, incenseRemainingSec: 99_999 }, 1000);
    expect(parseSaveEnvelope(badIncense).ok).toBe(false);

    const dupAch = createSaveEnvelope(
      { ...base, unlockedAchievements: ["first_breakthrough", "first_breakthrough"] },
      1000,
    );
    expect(parseSaveEnvelope(dupAch).ok).toBe(false);

    const lockedSeal = createSaveEnvelope({ ...base, selectedSealId: "first_breakthrough" }, 1000);
    expect(parseSaveEnvelope(lockedSeal).ok).toBe(false);

    const badHistory = createSaveEnvelope(
      {
        ...base,
        meritHistory: [
          {
            dateKey: "bad-date",
            keys: 0,
            clicks: 0,
            scrolls: 0,
            qiGained: 0,
            stonesGained: 0,
            tribulationsPassed: 0,
            tribulationsFailed: 0,
          },
        ],
      },
      1000,
    );
    expect(parseSaveEnvelope(badHistory).ok).toBe(false);

    const badLifetime = createSaveEnvelope(
      {
        ...base,
        lifetimeStats: { ...base.lifetimeStats, totalKeys: -1 },
      },
      1000,
    );
    expect(parseSaveEnvelope(badLifetime).ok).toBe(false);
  });
});
