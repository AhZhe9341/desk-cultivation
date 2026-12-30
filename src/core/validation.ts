import {
  ACHIEVEMENT_IDS,
  ARTIFACTS_BY_ID,
  CURRENT_SAVE_SCHEMA_VERSION,
  ENCOUNTER_MIN_INTERVAL_SEC,
  MAX_DAO_TALENT_RANK,
  MAX_IMPORT_SAVE_BYTES,
  MAX_INCENSE_DURATION_SEC,
  MAX_MERIT_HISTORY_DAYS,
  MAX_PULSE_COUNT_PER_BATCH,
  MAX_WARD_TALISMANS,
  REALM_STAGES,
  SUBSTAT_KINDS,
} from "./constants";
import { createDefaultTalents, getEarnedTalentPoints, getSpentTalentPoints } from "./talents";
import type {
  AchievementId,
  ActiveEncounter,
  ActiveOrb,
  ArtifactId,
  ArtifactSlot,
  ArtifactSubstat,
  DailyMerit,
  DaoTalentLevels,
  EncounterKind,
  EngineErrorCode,
  EngineResult,
  EquippedArtifacts,
  GameState,
  LifetimeStats,
  MeritHistoryEntry,
  OwnedArtifact,
  PulseBatch,
  RealmStageId,
  SaveEnvelopeV1,
  SubstatKind,
  TokenBuckets,
  TribulationState,
} from "./types";

const DATE_KEY_PATTERN = /^\d{4}-\d{2}-\d{2}$/;
const HEX_8_PATTERN = /^[0-9a-f]{8}$/;
const SUBSTAT_KIND_SET: ReadonlySet<string> = new Set<string>(SUBSTAT_KINDS);
const ACHIEVEMENT_ID_SET: ReadonlySet<string> = new Set<string>(ACHIEVEMENT_IDS);
const ENCOUNTER_KIND_SET: ReadonlySet<string> = new Set<string>([
  "spirit_vein",
  "heart_trial",
  "ancient_relic",
]);

function ok<T>(value: T): EngineResult<T> {
  return { ok: true, value };
}

function fail<T>(
  code: EngineErrorCode,
  message: string,
  details?: Readonly<Record<string, unknown>>,
): EngineResult<T> {
  return {
    ok: false,
    error: details === undefined ? { code, message } : { code, message, details },
  };
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isFiniteNonNegative(value: unknown): value is number {
  return typeof value === "number" && Number.isFinite(value) && value >= 0;
}

function isSafeNonNegativeInt(value: unknown): value is number {
  return typeof value === "number" && Number.isSafeInteger(value) && value >= 0;
}

function isValidPulseCount(value: unknown): value is number {
  return (
    typeof value === "number" &&
    Number.isSafeInteger(value) &&
    value >= 0 &&
    value <= MAX_PULSE_COUNT_PER_BATCH
  );
}

function isBoolean(value: unknown): value is boolean {
  return typeof value === "boolean";
}

function utf8ByteLength(text: string): number {
  let bytes = 0;
  for (let i = 0; i < text.length; i += 1) {
    const code = text.charCodeAt(i);
    if (code < 0x80) {
      bytes += 1;
    } else if (code < 0x800) {
      bytes += 2;
    } else if (code >= 0xd800 && code <= 0xdbff && i + 1 < text.length) {
      bytes += 4;
      i += 1;
    } else {
      bytes += 3;
    }
  }
  return bytes;
}

function stableStringify(value: unknown): string {
  if (value === null || typeof value !== "object") {
    return JSON.stringify(value);
  }
  if (Array.isArray(value)) {
    return `[${value.map((item) => stableStringify(item)).join(",")}]`;
  }
  const record = value as Record<string, unknown>;
  const keys = Object.keys(record)
    .filter((key) => record[key] !== undefined)
    .sort();
  const entries = keys.map((key) => `${JSON.stringify(key)}:${stableStringify(record[key])}`);
  return `{${entries.join(",")}}`;
}

function computePayloadChecksum(
  schemaVersion: number,
  savedAtMs: number,
  state: Readonly<Record<string, unknown>>,
): string {
  const payload = stableStringify({ schemaVersion, savedAtMs, state });
  let hash = 0x811c9dc5;
  for (let i = 0; i < payload.length; i += 1) {
    const code = payload.charCodeAt(i);
    hash ^= code & 0xff;
    hash = Math.imul(hash, 0x01000193);
    hash ^= code >>> 8;
    hash = Math.imul(hash, 0x01000193);
  }
  return (hash >>> 0).toString(16).padStart(8, "0");
}

/** Deterministic 32-bit FNV-1a checksum over UTF-16 code units (zero runtime globals). */
export function computeSaveChecksum(
  schemaVersion: number,
  savedAtMs: number,
  state: GameState,
): string {
  return computePayloadChecksum(
    schemaVersion,
    savedAtMs,
    state as unknown as Readonly<Record<string, unknown>>,
  );
}

export function createSaveEnvelope(state: GameState, savedAtMs: number): SaveEnvelopeV1 {
  const schemaVersion = CURRENT_SAVE_SCHEMA_VERSION;
  return {
    schemaVersion,
    savedAtMs,
    checksum: computeSaveChecksum(schemaVersion, savedAtMs, state),
    state,
  };
}

/** Serialize a verified save envelope to pretty JSON for user-initiated export. */
export function serializeSaveForExport(state: GameState, savedAtMs: number): string {
  return `${JSON.stringify(createSaveEnvelope(state, savedAtMs), null, 2)}\n`;
}

/** Validate and parse a user-imported save JSON string with strict byte size & checksum guards. */
export function parseImportedSaveJson(rawText: string): EngineResult<SaveEnvelopeV1> {
  if (typeof rawText !== "string" || rawText.trim().length === 0) {
    return fail("SAVE_CORRUPTED", "导入的存档内容为空。");
  }
  const byteLength = utf8ByteLength(rawText);
  if (byteLength > MAX_IMPORT_SAVE_BYTES) {
    return fail(
      "SAVE_IMPORT_TOO_LARGE",
      `导入文件体积超限（上限 ${Math.round(MAX_IMPORT_SAVE_BYTES / 1024)} KB）。`,
      { byteLength, limit: MAX_IMPORT_SAVE_BYTES },
    );
  }
  return parseSaveEnvelope(rawText);
}

/** Validate and reconstruct a PulseBatch, stripping extra fields for privacy isolation. */
export function validatePulseBatch(raw: unknown): EngineResult<PulseBatch> {
  if (!isRecord(raw)) {
    return fail("INVALID_PULSE_BATCH", "PulseBatch must be a plain object.");
  }

  const { batchId, timestampMs, keys, clicks, scrolls } = raw;

  if (typeof batchId !== "number" || !Number.isSafeInteger(batchId) || batchId < 1) {
    return fail("INVALID_PULSE_BATCH", "batchId must be a positive safe integer.", { batchId });
  }
  if (!isFiniteNonNegative(timestampMs)) {
    return fail("INVALID_PULSE_BATCH", "timestampMs must be a finite non-negative number.", {
      timestampMs,
    });
  }
  if (!isValidPulseCount(keys)) {
    return fail(
      "INVALID_PULSE_BATCH",
      `keys must be an integer between 0 and ${MAX_PULSE_COUNT_PER_BATCH}.`,
      { field: "keys", value: keys },
    );
  }
  if (!isValidPulseCount(clicks)) {
    return fail(
      "INVALID_PULSE_BATCH",
      `clicks must be an integer between 0 and ${MAX_PULSE_COUNT_PER_BATCH}.`,
      { field: "clicks", value: clicks },
    );
  }
  if (!isValidPulseCount(scrolls)) {
    return fail(
      "INVALID_PULSE_BATCH",
      `scrolls must be an integer between 0 and ${MAX_PULSE_COUNT_PER_BATCH}.`,
      { field: "scrolls", value: scrolls },
    );
  }

  return ok({ batchId, timestampMs, keys, clicks, scrolls });
}

function validateSubstat(raw: unknown): ArtifactSubstat | null {
  if (!isRecord(raw)) {
    return null;
  }
  const { kind, value } = raw;
  if (typeof kind !== "string" || !SUBSTAT_KIND_SET.has(kind) || !isFiniteNonNegative(value)) {
    return null;
  }
  return { kind: kind as SubstatKind, value };
}

function validateOwnedArtifacts(raw: unknown): Readonly<Record<string, OwnedArtifact>> | null {
  if (!isRecord(raw)) {
    return null;
  }
  const result: Record<string, OwnedArtifact> = {};
  for (const [key, entry] of Object.entries(raw)) {
    if (!Object.hasOwn(ARTIFACTS_BY_ID, key) || !isRecord(entry)) {
      return null;
    }
    const { id, substats: rawSubstats } = entry;
    if (id !== key || !Array.isArray(rawSubstats)) {
      return null;
    }
    const substats: ArtifactSubstat[] = [];
    for (const item of rawSubstats) {
      const parsed = validateSubstat(item);
      if (parsed === null) {
        return null;
      }
      substats.push(parsed);
    }
    result[key] = { id: key as ArtifactId, substats };
  }
  return result;
}

function validateEquipped(
  raw: unknown,
  owned: Readonly<Record<string, OwnedArtifact>>,
): EquippedArtifacts | null {
  if (!isRecord(raw)) {
    return null;
  }
  const slots: readonly ArtifactSlot[] = ["sword", "jade", "pendant"];
  const resolved: Partial<Record<ArtifactSlot, ArtifactId>> = {};
  for (const slot of slots) {
    const id = raw[slot];
    if (typeof id !== "string" || !Object.hasOwn(owned, id)) {
      return null;
    }
    const def = ARTIFACTS_BY_ID[id];
    if (def === undefined || def.slot !== slot) {
      return null;
    }
    resolved[slot] = id as ArtifactId;
  }
  if (
    resolved.sword === undefined ||
    resolved.jade === undefined ||
    resolved.pendant === undefined
  ) {
    return null;
  }
  return { sword: resolved.sword, jade: resolved.jade, pendant: resolved.pendant };
}

function validateTokenBuckets(raw: unknown): TokenBuckets | null {
  if (!isRecord(raw)) {
    return null;
  }
  const { key, click, scroll } = raw;
  if (!isFiniteNonNegative(key) || !isFiniteNonNegative(click) || !isFiniteNonNegative(scroll)) {
    return null;
  }
  return { key, click, scroll };
}

function validateTribulation(raw: unknown): TribulationState | null | "invalid" {
  if (raw === null) {
    return null;
  }
  if (!isRecord(raw)) {
    return "invalid";
  }
  const {
    stageId,
    isMajor,
    totalStrikes,
    strikesLanded,
    totalDamage,
    elapsedSec,
    durationSec,
    currentBarrier,
    bufferedQi,
  } = raw;

  if (
    typeof stageId !== "string" ||
    !REALM_STAGES.some((stage) => stage.id === stageId) ||
    !isBoolean(isMajor) ||
    !isSafeNonNegativeInt(totalStrikes) ||
    totalStrikes < 1 ||
    !isSafeNonNegativeInt(strikesLanded) ||
    strikesLanded > totalStrikes ||
    !isFiniteNonNegative(totalDamage) ||
    !isFiniteNonNegative(elapsedSec) ||
    !isFiniteNonNegative(durationSec) ||
    durationSec <= 0 ||
    !isFiniteNonNegative(currentBarrier) ||
    !isFiniteNonNegative(bufferedQi)
  ) {
    return "invalid";
  }

  return {
    stageId: stageId as RealmStageId,
    isMajor,
    totalStrikes,
    strikesLanded,
    totalDamage,
    elapsedSec,
    durationSec,
    currentBarrier,
    bufferedQi,
  };
}

function validateActiveOrb(raw: unknown): ActiveOrb | null | "invalid" {
  if (raw === null) {
    return null;
  }
  if (!isRecord(raw)) {
    return "invalid";
  }
  const { orbId, kind, expiresAtMs } = raw;
  if (
    typeof orbId !== "string" ||
    orbId.length === 0 ||
    (kind !== "spirit_orb" && kind !== "inner_demon") ||
    !isFiniteNonNegative(expiresAtMs)
  ) {
    return "invalid";
  }
  return { orbId, kind, expiresAtMs };
}

function validateActiveEncounter(raw: unknown): ActiveEncounter | null | "invalid" {
  if (raw === null) {
    return null;
  }
  if (!isRecord(raw)) {
    return "invalid";
  }
  const { encounterId, kind, title, summary, primaryLabel, secondaryLabel, expiresAtMs } = raw;
  if (
    typeof encounterId !== "string" ||
    encounterId.length === 0 ||
    typeof kind !== "string" ||
    !ENCOUNTER_KIND_SET.has(kind) ||
    typeof title !== "string" ||
    title.length === 0 ||
    typeof summary !== "string" ||
    typeof primaryLabel !== "string" ||
    primaryLabel.length === 0 ||
    typeof secondaryLabel !== "string" ||
    secondaryLabel.length === 0 ||
    !isFiniteNonNegative(expiresAtMs)
  ) {
    return "invalid";
  }
  return {
    encounterId,
    kind: kind as EncounterKind,
    title,
    summary,
    primaryLabel,
    secondaryLabel,
    expiresAtMs,
  };
}

function validateTalents(raw: unknown, reincarnationCycle: number): DaoTalentLevels | null {
  if (!isRecord(raw)) {
    return null;
  }
  const { breathingMethod, dreamScripture, thunderBody, artisanMaster } = raw;
  if (
    !isSafeNonNegativeInt(breathingMethod) ||
    breathingMethod > MAX_DAO_TALENT_RANK ||
    !isSafeNonNegativeInt(dreamScripture) ||
    dreamScripture > MAX_DAO_TALENT_RANK ||
    !isSafeNonNegativeInt(thunderBody) ||
    thunderBody > MAX_DAO_TALENT_RANK ||
    !isSafeNonNegativeInt(artisanMaster) ||
    artisanMaster > MAX_DAO_TALENT_RANK
  ) {
    return null;
  }
  const parsed: DaoTalentLevels = {
    breathingMethod,
    dreamScripture,
    thunderBody,
    artisanMaster,
  };
  if (getSpentTalentPoints(parsed) > getEarnedTalentPoints(reincarnationCycle)) {
    return null;
  }
  return parsed;
}

function validateUnlockedAchievements(raw: unknown): readonly AchievementId[] | null {
  if (!Array.isArray(raw) || raw.length > ACHIEVEMENT_IDS.length) {
    return null;
  }
  const seen = new Set<string>();
  const result: AchievementId[] = [];
  for (const item of raw) {
    if (typeof item !== "string" || !ACHIEVEMENT_ID_SET.has(item) || seen.has(item)) {
      return null;
    }
    seen.add(item);
    result.push(item as AchievementId);
  }
  return result;
}

function validateDailyMerit(raw: unknown): DailyMerit | null {
  if (!isRecord(raw)) {
    return null;
  }
  const {
    dateKey,
    keys,
    clicks,
    scrolls,
    qiGained,
    stonesGained,
    tribulationsPassed,
    tribulationsFailed,
  } = raw;

  if (
    typeof dateKey !== "string" ||
    !DATE_KEY_PATTERN.test(dateKey) ||
    !isSafeNonNegativeInt(keys) ||
    !isSafeNonNegativeInt(clicks) ||
    !isSafeNonNegativeInt(scrolls) ||
    !isFiniteNonNegative(qiGained) ||
    !isFiniteNonNegative(stonesGained) ||
    !isSafeNonNegativeInt(tribulationsPassed) ||
    !isSafeNonNegativeInt(tribulationsFailed)
  ) {
    return null;
  }

  return {
    dateKey,
    keys,
    clicks,
    scrolls,
    qiGained,
    stonesGained,
    tribulationsPassed,
    tribulationsFailed,
  };
}

function validateMeritHistory(raw: unknown): readonly MeritHistoryEntry[] | null {
  if (!Array.isArray(raw) || raw.length > MAX_MERIT_HISTORY_DAYS) {
    return null;
  }
  const entries: MeritHistoryEntry[] = [];
  for (const item of raw) {
    const parsed = validateDailyMerit(item);
    if (parsed === null) {
      return null;
    }
    entries.push(parsed);
  }
  return entries;
}

function validateLifetimeStats(raw: unknown): LifetimeStats | null {
  if (!isRecord(raw)) {
    return null;
  }
  const {
    totalKeys,
    totalClicks,
    totalScrolls,
    totalQiGained,
    totalTribulationsPassed,
    totalTribulationsFailed,
    encountersResolved,
    fastestAscensionMs,
    currentCycleStartedAtMs,
  } = raw;

  if (
    !isSafeNonNegativeInt(totalKeys) ||
    !isSafeNonNegativeInt(totalClicks) ||
    !isSafeNonNegativeInt(totalScrolls) ||
    !isFiniteNonNegative(totalQiGained) ||
    !isSafeNonNegativeInt(totalTribulationsPassed) ||
    !isSafeNonNegativeInt(totalTribulationsFailed) ||
    !isSafeNonNegativeInt(encountersResolved) ||
    (fastestAscensionMs !== null && !isFiniteNonNegative(fastestAscensionMs)) ||
    !isFiniteNonNegative(currentCycleStartedAtMs)
  ) {
    return null;
  }

  return {
    totalKeys,
    totalClicks,
    totalScrolls,
    totalQiGained,
    totalTribulationsPassed,
    totalTribulationsFailed,
    encountersResolved,
    fastestAscensionMs,
    currentCycleStartedAtMs,
  };
}

interface ValidatedStateOutcome {
  readonly state: GameState;
  readonly checksumPayload: Readonly<Record<string, unknown>>;
  readonly migratedFromLegacy: boolean;
}

function validateGameState(raw: unknown): ValidatedStateOutcome | null {
  if (!isRecord(raw)) {
    return null;
  }
  const {
    stageIndex,
    isAscensionReady,
    qi,
    spiritStones,
    reforgeStones,
    reincarnationCycle,
    lastBatchId,
    lastTickMs,
    rngState,
    isMeditating,
    idleElapsedSec,
    isAgitated,
    agitatedRemainingSec,
    injuryRemainingSec,
    tribulationRetryCount,
    shieldCooldownSec,
    shieldActiveSec,
    swordIntentRemainingSec,
    recentKeyTimestampsMs,
    furnaceScrollCharge,
    nextOrbCountdownSec,
  } = raw;

  if (
    !isSafeNonNegativeInt(stageIndex) ||
    stageIndex >= REALM_STAGES.length ||
    !isBoolean(isAscensionReady) ||
    !isFiniteNonNegative(qi) ||
    !isFiniteNonNegative(spiritStones) ||
    !isSafeNonNegativeInt(reforgeStones) ||
    !isSafeNonNegativeInt(reincarnationCycle) ||
    !isSafeNonNegativeInt(lastBatchId) ||
    !isFiniteNonNegative(lastTickMs) ||
    !isSafeNonNegativeInt(rngState) ||
    rngState > 0xffffffff ||
    !isBoolean(isMeditating) ||
    !isFiniteNonNegative(idleElapsedSec) ||
    !isBoolean(isAgitated) ||
    !isFiniteNonNegative(agitatedRemainingSec) ||
    !isFiniteNonNegative(injuryRemainingSec) ||
    !isSafeNonNegativeInt(tribulationRetryCount) ||
    !isFiniteNonNegative(shieldCooldownSec) ||
    !isFiniteNonNegative(shieldActiveSec) ||
    !isFiniteNonNegative(swordIntentRemainingSec) ||
    !Array.isArray(recentKeyTimestampsMs) ||
    !recentKeyTimestampsMs.every(isFiniteNonNegative) ||
    !isFiniteNonNegative(furnaceScrollCharge) ||
    !isFiniteNonNegative(nextOrbCountdownSec)
  ) {
    return null;
  }

  const ownedArtifacts = validateOwnedArtifacts(raw.ownedArtifacts);
  if (ownedArtifacts === null) {
    return null;
  }
  const equipped = validateEquipped(raw.equipped, ownedArtifacts);
  const tokenBuckets = validateTokenBuckets(raw.tokenBuckets);
  const tribulation = validateTribulation(raw.tribulation);
  const activeOrb = validateActiveOrb(raw.activeOrb);
  const dailyMerit = validateDailyMerit(raw.dailyMerit);

  if (
    equipped === null ||
    tokenBuckets === null ||
    tribulation === "invalid" ||
    activeOrb === "invalid" ||
    dailyMerit === null
  ) {
    return null;
  }

  // Optional v0.2.0 fields: validate strictly if present, otherwise backfill deterministically.
  let migratedFromLegacy = false;
  const checksumPayload: Record<string, unknown> = {
    stageIndex,
    isAscensionReady,
    qi,
    spiritStones,
    reforgeStones,
    reincarnationCycle,
    lastBatchId,
    lastTickMs,
    rngState,
    isMeditating,
    idleElapsedSec,
    isAgitated,
    agitatedRemainingSec,
    injuryRemainingSec,
    tribulationRetryCount,
    shieldCooldownSec,
    shieldActiveSec,
    swordIntentRemainingSec,
    recentKeyTimestampsMs: [...recentKeyTimestampsMs],
    furnaceScrollCharge,
    nextOrbCountdownSec,
    tokenBuckets,
    equipped,
    ownedArtifacts,
    tribulation,
    activeOrb,
    dailyMerit,
  };

  let returnFocusRemainingSec = 0;
  if (raw.returnFocusRemainingSec !== undefined) {
    if (!isFiniteNonNegative(raw.returnFocusRemainingSec)) return null;
    returnFocusRemainingSec = raw.returnFocusRemainingSec;
    checksumPayload.returnFocusRemainingSec = returnFocusRemainingSec;
  } else {
    migratedFromLegacy = true;
  }

  let reforgePityCount = 0;
  if (raw.reforgePityCount !== undefined) {
    if (!isSafeNonNegativeInt(raw.reforgePityCount)) return null;
    reforgePityCount = raw.reforgePityCount;
    checksumPayload.reforgePityCount = reforgePityCount;
  } else {
    migratedFromLegacy = true;
  }

  let nextEncounterCountdownSec = ENCOUNTER_MIN_INTERVAL_SEC;
  if (raw.nextEncounterCountdownSec !== undefined) {
    if (!isFiniteNonNegative(raw.nextEncounterCountdownSec)) return null;
    nextEncounterCountdownSec = raw.nextEncounterCountdownSec;
    checksumPayload.nextEncounterCountdownSec = nextEncounterCountdownSec;
  } else {
    migratedFromLegacy = true;
  }

  let activeEncounter: ActiveEncounter | null = null;
  if (raw.activeEncounter !== undefined) {
    const parsedEnc = validateActiveEncounter(raw.activeEncounter);
    if (parsedEnc === "invalid") return null;
    activeEncounter = parsedEnc;
    checksumPayload.activeEncounter = activeEncounter;
  } else {
    migratedFromLegacy = true;
  }

  let talents: DaoTalentLevels = createDefaultTalents();
  if (raw.talents !== undefined) {
    const parsedTalents = validateTalents(raw.talents, reincarnationCycle);
    if (parsedTalents === null) return null;
    talents = parsedTalents;
    checksumPayload.talents = talents;
  } else {
    migratedFromLegacy = true;
  }

  let meritHistory: readonly MeritHistoryEntry[] = [];
  if (raw.meritHistory !== undefined) {
    const parsedHistory = validateMeritHistory(raw.meritHistory);
    if (parsedHistory === null) return null;
    meritHistory = parsedHistory;
    checksumPayload.meritHistory = meritHistory;
  } else {
    migratedFromLegacy = true;
  }

  let lifetimeStats: LifetimeStats;
  if (raw.lifetimeStats !== undefined) {
    const parsedLifetime = validateLifetimeStats(raw.lifetimeStats);
    if (parsedLifetime === null) return null;
    lifetimeStats = parsedLifetime;
    checksumPayload.lifetimeStats = lifetimeStats;
  } else {
    migratedFromLegacy = true;
    lifetimeStats = {
      totalKeys: dailyMerit.keys,
      totalClicks: dailyMerit.clicks,
      totalScrolls: dailyMerit.scrolls,
      totalQiGained: dailyMerit.qiGained,
      totalTribulationsPassed: dailyMerit.tribulationsPassed,
      totalTribulationsFailed: dailyMerit.tribulationsFailed,
      encountersResolved: 0,
      fastestAscensionMs: null,
      currentCycleStartedAtMs: lastTickMs,
    };
  }

  // Optional v0.3.0 fields: validate strictly if present, backfill cleanly for v0.1.x / v0.2.0.
  let wardTalismans = 0;
  if (raw.wardTalismans !== undefined) {
    if (!isSafeNonNegativeInt(raw.wardTalismans) || raw.wardTalismans > MAX_WARD_TALISMANS) {
      return null;
    }
    wardTalismans = raw.wardTalismans;
    checksumPayload.wardTalismans = wardTalismans;
  } else {
    migratedFromLegacy = true;
  }

  let incenseRemainingSec = 0;
  if (raw.incenseRemainingSec !== undefined) {
    if (
      !isFiniteNonNegative(raw.incenseRemainingSec) ||
      raw.incenseRemainingSec > MAX_INCENSE_DURATION_SEC
    ) {
      return null;
    }
    incenseRemainingSec = raw.incenseRemainingSec;
    checksumPayload.incenseRemainingSec = incenseRemainingSec;
  } else {
    migratedFromLegacy = true;
  }

  let unlockedAchievements: readonly AchievementId[] = [];
  if (raw.unlockedAchievements !== undefined) {
    const parsedAch = validateUnlockedAchievements(raw.unlockedAchievements);
    if (parsedAch === null) return null;
    unlockedAchievements = parsedAch;
    checksumPayload.unlockedAchievements = unlockedAchievements;
  } else {
    migratedFromLegacy = true;
  }

  let selectedSealId: AchievementId | null = null;
  if (raw.selectedSealId !== undefined) {
    if (raw.selectedSealId !== null) {
      if (
        typeof raw.selectedSealId !== "string" ||
        !ACHIEVEMENT_ID_SET.has(raw.selectedSealId) ||
        !unlockedAchievements.includes(raw.selectedSealId as AchievementId)
      ) {
        return null;
      }
      selectedSealId = raw.selectedSealId as AchievementId;
    }
    checksumPayload.selectedSealId = selectedSealId;
  } else {
    migratedFromLegacy = true;
  }

  const state: GameState = {
    stageIndex,
    isAscensionReady,
    qi,
    spiritStones,
    reforgeStones,
    wardTalismans,
    incenseRemainingSec,
    reincarnationCycle,
    lastBatchId,
    lastTickMs,
    rngState,
    isMeditating,
    idleElapsedSec,
    isAgitated,
    agitatedRemainingSec,
    injuryRemainingSec,
    tribulationRetryCount,
    shieldCooldownSec,
    shieldActiveSec,
    swordIntentRemainingSec,
    returnFocusRemainingSec,
    recentKeyTimestampsMs: [...recentKeyTimestampsMs],
    furnaceScrollCharge,
    reforgePityCount,
    nextOrbCountdownSec,
    nextEncounterCountdownSec,
    tokenBuckets,
    equipped,
    ownedArtifacts,
    tribulation,
    activeOrb,
    activeEncounter,
    talents,
    unlockedAchievements,
    selectedSealId,
    dailyMerit,
    meritHistory,
    lifetimeStats,
  };

  return { state, checksumPayload, migratedFromLegacy };
}

/** Parse and verify a persisted SaveEnvelopeV1 from raw JSON string or untrusted object. */
export function parseSaveEnvelope(raw: unknown): EngineResult<SaveEnvelopeV1> {
  let decoded: unknown = raw;
  if (typeof raw === "string") {
    try {
      decoded = JSON.parse(raw) as unknown;
    } catch {
      return fail("SAVE_CORRUPTED", "Save payload is not valid JSON.");
    }
  }

  if (!isRecord(decoded)) {
    return fail("SAVE_CORRUPTED", "Save envelope must be a plain object.");
  }

  const { schemaVersion, savedAtMs, checksum, state: rawState } = decoded;
  if (typeof schemaVersion !== "number" || !Number.isSafeInteger(schemaVersion)) {
    return fail("SAVE_CORRUPTED", "Save schemaVersion is missing or invalid.");
  }
  if (schemaVersion !== CURRENT_SAVE_SCHEMA_VERSION) {
    return fail("UNSUPPORTED_SAVE_VERSION", `Unsupported save schemaVersion: ${schemaVersion}.`, {
      schemaVersion,
    });
  }
  if (!isFiniteNonNegative(savedAtMs)) {
    return fail("SAVE_CORRUPTED", "Save savedAtMs must be a finite non-negative number.");
  }
  if (typeof checksum !== "string" || !HEX_8_PATTERN.test(checksum)) {
    return fail("SAVE_CORRUPTED", "Save checksum format is invalid.");
  }

  const validated = validateGameState(rawState);
  if (validated === null) {
    return fail("SAVE_CORRUPTED", "Save state failed structural validation.");
  }

  const expectedChecksum = computePayloadChecksum(
    CURRENT_SAVE_SCHEMA_VERSION,
    savedAtMs,
    validated.checksumPayload,
  );
  if (checksum !== expectedChecksum) {
    return fail("SAVE_CORRUPTED", "Save checksum mismatch.", { expectedChecksum, checksum });
  }

  const normalizedChecksum = validated.migratedFromLegacy
    ? computeSaveChecksum(CURRENT_SAVE_SCHEMA_VERSION, savedAtMs, validated.state)
    : checksum;

  return ok({
    schemaVersion: CURRENT_SAVE_SCHEMA_VERSION,
    savedAtMs,
    checksum: normalizedChecksum,
    state: validated.state,
  });
}
