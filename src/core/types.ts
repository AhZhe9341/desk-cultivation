export type ArtifactId = string & { readonly __brand: "ArtifactId" };
export type RealmStageId = string & { readonly __brand: "RealmStageId" };
export type RealmTier = "lianqi" | "zhuji" | "jindan";
export type ArtifactSlot = "sword" | "jade" | "pendant";
export type Rarity = "common" | "rare" | "epic" | "legendary";
export type SubstatKind = "keyQiPct" | "idleQiPct" | "barrierPct" | "critStoneChance";

export type EngineErrorCode =
  | "INVALID_PULSE_BATCH"
  | "DUPLICATE_BATCH"
  | "INVALID_ACTION"
  | "ARTIFACT_NOT_OWNED"
  | "SLOT_MISMATCH"
  | "INSUFFICIENT_STONES"
  | "SHIELD_ON_COOLDOWN"
  | "SAVE_CORRUPTED"
  | "UNSUPPORTED_SAVE_VERSION";

export interface EngineError {
  readonly code: EngineErrorCode;
  readonly message: string;
  readonly details?: Readonly<Record<string, unknown>>;
}

export type EngineResult<T> =
  { readonly ok: true; readonly value: T } | { readonly ok: false; readonly error: EngineError };

/** Read-only pulse batch from input-pulse; strictly contains zero key codes or characters. */
export interface PulseBatch {
  readonly batchId: number;
  readonly timestampMs: number;
  readonly keys: number;
  readonly clicks: number;
  readonly scrolls: number;
}

export interface RealmStage {
  readonly id: RealmStageId;
  readonly tier: RealmTier;
  readonly name: string;
  readonly qiRequired: number;
  readonly baseBarrier: number;
  readonly strikes: number;
  readonly totalDamage: number;
  readonly isMajor: boolean;
  readonly keyBarrierGain: number;
}

export interface ArtifactDefinition {
  readonly id: ArtifactId;
  readonly name: string;
  readonly slot: ArtifactSlot;
  readonly rarity: Rarity;
  readonly summary: string;
}

export interface ArtifactSubstat {
  readonly kind: SubstatKind;
  readonly value: number;
}

export interface OwnedArtifact {
  readonly id: ArtifactId;
  readonly substats: readonly ArtifactSubstat[];
}

export interface EquippedArtifacts {
  readonly sword: ArtifactId;
  readonly jade: ArtifactId;
  readonly pendant: ArtifactId;
}

export interface TokenBuckets {
  readonly key: number;
  readonly click: number;
  readonly scroll: number;
}

export interface TribulationState {
  readonly stageId: RealmStageId;
  readonly isMajor: boolean;
  readonly totalStrikes: number;
  readonly strikesLanded: number;
  readonly totalDamage: number;
  readonly elapsedSec: number;
  readonly durationSec: number;
  readonly currentBarrier: number;
  readonly bufferedQi: number;
}

export interface ActiveOrb {
  readonly orbId: string;
  readonly kind: "spirit_orb" | "inner_demon";
  readonly expiresAtMs: number;
}

export interface DailyMerit {
  readonly dateKey: string;
  readonly keys: number;
  readonly clicks: number;
  readonly scrolls: number;
  readonly qiGained: number;
  readonly stonesGained: number;
  readonly tribulationsPassed: number;
  readonly tribulationsFailed: number;
}

export interface GameState {
  readonly stageIndex: number;
  readonly isAscensionReady: boolean;
  readonly qi: number;
  readonly spiritStones: number;
  readonly reforgeStones: number;
  readonly reincarnationCycle: number;
  readonly lastBatchId: number;
  readonly lastTickMs: number;
  readonly rngState: number;
  readonly isMeditating: boolean;
  readonly idleElapsedSec: number;
  readonly isAgitated: boolean;
  readonly agitatedRemainingSec: number;
  readonly injuryRemainingSec: number;
  readonly tribulationRetryCount: number;
  readonly shieldCooldownSec: number;
  readonly shieldActiveSec: number;
  readonly swordIntentRemainingSec: number;
  readonly recentKeyTimestampsMs: readonly number[];
  readonly furnaceScrollCharge: number;
  readonly nextOrbCountdownSec: number;
  readonly tokenBuckets: TokenBuckets;
  readonly equipped: EquippedArtifacts;
  readonly ownedArtifacts: Readonly<Record<string, OwnedArtifact>>;
  readonly tribulation: TribulationState | null;
  readonly activeOrb: ActiveOrb | null;
  readonly dailyMerit: DailyMerit;
}

export interface EngineEventMap {
  qiGained: {
    amount: number;
    source: "key" | "click" | "scroll" | "idle" | "orb" | "reflect";
    isCrit: boolean;
  };
  agitatedChanged: { isAgitated: boolean };
  tribulationStarted: {
    stageId: RealmStageId;
    isMajor: boolean;
    strikes: number;
    totalDamage: number;
  };
  tribulationStrike: {
    index: number;
    damage: number;
    shieldBlocked: boolean;
    remainingBarrier: number;
  };
  tribulationResolved: {
    passed: boolean;
    nextStageId: RealmStageId;
    droppedArtifactId?: ArtifactId;
  };
  orbSpawned: {
    orbId: string;
    kind: "spirit_orb" | "inner_demon";
    expiresAtMs: number;
  };
  reincarnated: { cycle: number; bonusPct: number };
}

export type EngineEvent = {
  [K in keyof EngineEventMap]: { readonly type: K } & EngineEventMap[K];
}[keyof EngineEventMap];

export interface StepOutput {
  readonly state: GameState;
  readonly events: readonly EngineEvent[];
}

export interface TickOptions {
  /** Set true on cold-start catch-up to apply 4h cap, 0.5x rate, and suppress orb spawns. */
  readonly isOffline?: boolean;
}

export type EngineAction =
  | {
      readonly type: "EQUIP_ARTIFACT";
      readonly slot: ArtifactSlot;
      readonly artifactId: ArtifactId;
    }
  | { readonly type: "CLICK_ORB"; readonly orbId: string }
  | { readonly type: "ACTIVATE_SHIELD" }
  | { readonly type: "REROLL_SUBSTATS"; readonly artifactId: ArtifactId }
  | { readonly type: "REINCARNATE" }
  | { readonly type: "RETRY_TRIBULATION" };

export interface SaveEnvelopeV1 {
  readonly schemaVersion: 1;
  readonly savedAtMs: number;
  readonly checksum: string;
  readonly state: GameState;
}

export interface SaveRepository {
  load(): Promise<EngineResult<SaveEnvelopeV1 | null>>;
  save(envelope: SaveEnvelopeV1): Promise<EngineResult<void>>;
}
