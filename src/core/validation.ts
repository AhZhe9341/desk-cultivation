import {
  ARTIFACTS_BY_ID,
  CURRENT_SAVE_SCHEMA_VERSION,
  MAX_PULSE_COUNT_PER_BATCH,
  REALM_STAGES,
  SUBSTAT_KINDS,
} from "./constants";
import type {
  ActiveOrb,
  ArtifactId,
  ArtifactSlot,
  ArtifactSubstat,
  DailyMerit,
  EngineErrorCode,
  EngineResult,
  EquippedArtifacts,
  GameState,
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

/** Deterministic 32-bit FNV-1a checksum over UTF-16 code units (zero runtime globals). */
export function computeSaveChecksum(
  schemaVersion: number,
  savedAtMs: number,
  state: GameState,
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

export function createSaveEnvelope(state: GameState, savedAtMs: number): SaveEnvelopeV1 {
  const schemaVersion = CURRENT_SAVE_SCHEMA_VERSION;
  return {
    schemaVersion,
    savedAtMs,
    checksum: computeSaveChecksum(schemaVersion, savedAtMs, state),
    state,
  };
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

function validateGameState(raw: unknown): GameState | null {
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

  return {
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

  const state = validateGameState(rawState);
  if (state === null) {
    return fail("SAVE_CORRUPTED", "Save state failed structural validation.");
  }

  const expectedChecksum = computeSaveChecksum(CURRENT_SAVE_SCHEMA_VERSION, savedAtMs, state);
  if (checksum !== expectedChecksum) {
    return fail("SAVE_CORRUPTED", "Save checksum mismatch.", { expectedChecksum, checksum });
  }

  return ok({
    schemaVersion: CURRENT_SAVE_SCHEMA_VERSION,
    savedAtMs,
    checksum,
    state,
  });
}
