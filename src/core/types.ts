export type ArtifactId = string & { readonly __brand: "ArtifactId" };
export type RealmStageId = string & { readonly __brand: "RealmStageId" };
export type RealmTier = "lianqi" | "zhuji" | "jindan";
export type ArtifactSlot = "sword" | "jade" | "pendant";
export type Rarity = "common" | "rare" | "epic" | "legendary";
export type SubstatKind = "keyQiPct" | "idleQiPct" | "barrierPct" | "critStoneChance";
export type ArtifactResonanceId =
  "immortal_triad" | "profound_harmony" | "storm_ward" | "stillness_furnace";
export type EncounterKind = "spirit_vein" | "heart_trial" | "ancient_relic";
export type EncounterChoice = "primary" | "secondary";
export type DaoTalentId = "breathingMethod" | "dreamScripture" | "thunderBody" | "artisanMaster";
export type ShopItemId = "reforge_stone" | "ward_talisman" | "incense_stick";
export type AchievementId =
  | "first_breakthrough"
  | "daily_ten_thousand"
  | "artifact_half"
  | "artifact_full"
  | "encounter_adept"
  | "stone_tycoon"
  | "ascended_once"
  | "reincarnated_sage";

export type EngineErrorCode =
  | "INVALID_PULSE_BATCH"
  | "DUPLICATE_BATCH"
  | "INVALID_ACTION"
  | "ARTIFACT_NOT_OWNED"
  | "SLOT_MISMATCH"
  | "INSUFFICIENT_STONES"
  | "SHIELD_ON_COOLDOWN"
  | "ENCOUNTER_UNAVAILABLE"
  | "INSUFFICIENT_TALENT_POINTS"
  | "TALENT_MAXED"
  | "SAVE_CORRUPTED"
  | "SAVE_IMPORT_TOO_LARGE"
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

export interface ArtifactResonance {
  readonly id: ArtifactResonanceId;
  readonly name: string;
  readonly summary: string;
}

export interface ArtifactResonanceDefinition extends ArtifactResonance {
  readonly condition: string;
}

export interface ShopItemDefinition {
  readonly id: ShopItemId;
  readonly name: string;
  readonly costSpiritStones: number;
  readonly summary: string;
}

export interface AchievementDefinition {
  readonly id: AchievementId;
  readonly name: string;
  readonly condition: string;
  readonly sealText: string;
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

export interface ActiveEncounter {
  readonly encounterId: string;
  readonly kind: EncounterKind;
  readonly title: string;
  readonly summary: string;
  readonly primaryLabel: string;
  readonly secondaryLabel: string;
  readonly expiresAtMs: number;
}

export interface DaoTalentLevels {
  readonly breathingMethod: number;
  readonly dreamScripture: number;
  readonly thunderBody: number;
  readonly artisanMaster: number;
}

export interface DaoTalentDefinition {
  readonly id: DaoTalentId;
  readonly name: string;
  readonly maxRank: number;
  readonly summary: string;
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

export type MeritHistoryEntry = DailyMerit;

export interface LifetimeStats {
  readonly totalKeys: number;
  readonly totalClicks: number;
  readonly totalScrolls: number;
  readonly totalQiGained: number;
  readonly totalTribulationsPassed: number;
  readonly totalTribulationsFailed: number;
  readonly encountersResolved: number;
  readonly fastestAscensionMs: number | null;
  readonly currentCycleStartedAtMs: number;
}

export interface GameState {
  readonly stageIndex: number;
  readonly isAscensionReady: boolean;
  readonly qi: number;
  readonly spiritStones: number;
  readonly reforgeStones: number;
  readonly wardTalismans: number;
  readonly incenseRemainingSec: number;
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
  readonly returnFocusRemainingSec: number;
  readonly recentKeyTimestampsMs: readonly number[];
  readonly furnaceScrollCharge: number;
  readonly reforgePityCount: number;
  readonly nextOrbCountdownSec: number;
  readonly nextEncounterCountdownSec: number;
  readonly tokenBuckets: TokenBuckets;
  readonly equipped: EquippedArtifacts;
  readonly ownedArtifacts: Readonly<Record<string, OwnedArtifact>>;
  readonly tribulation: TribulationState | null;
  readonly activeOrb: ActiveOrb | null;
  readonly activeEncounter: ActiveEncounter | null;
  readonly talents: DaoTalentLevels;
  readonly unlockedAchievements: readonly AchievementId[];
  readonly selectedSealId: AchievementId | null;
  readonly dailyMerit: DailyMerit;
  readonly meritHistory: readonly MeritHistoryEntry[];
  readonly lifetimeStats: LifetimeStats;
}

export interface EngineEventMap {
  qiGained: {
    amount: number;
    source: "key" | "click" | "scroll" | "idle" | "orb" | "reflect" | "encounter";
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
  encounterSpawned: {
    encounterId: string;
    kind: EncounterKind;
    title: string;
    expiresAtMs: number;
  };
  encounterResolved: {
    encounterId: string;
    kind: EncounterKind;
    choice: EncounterChoice;
    qiGained: number;
    stonesGained: number;
    reforgeStonesGained: number;
  };
  shopPurchased: {
    itemId: ShopItemId;
    costSpiritStones: number;
  };
  achievementUnlocked: {
    achievementId: AchievementId;
    name: string;
    sealText: string;
  };
  talentUpdated: {
    talents: DaoTalentLevels;
    availablePoints: number;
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
  /** Set true on cold-start catch-up to apply offline cap/rate and suppress orb/encounter spawns. */
  readonly isOffline?: boolean;
}

export type EngineAction =
  | {
      readonly type: "EQUIP_ARTIFACT";
      readonly slot: ArtifactSlot;
      readonly artifactId: ArtifactId;
    }
  | { readonly type: "CLICK_ORB"; readonly orbId: string }
  | {
      readonly type: "RESOLVE_ENCOUNTER";
      readonly encounterId: string;
      readonly choice: EncounterChoice;
    }
  | { readonly type: "ACTIVATE_SHIELD" }
  | {
      readonly type: "REROLL_SUBSTATS";
      readonly artifactId: ArtifactId;
      readonly lockedIndex?: 0 | 1;
    }
  | { readonly type: "BUY_SHOP_ITEM"; readonly itemId: ShopItemId }
  | { readonly type: "SELECT_MERIT_SEAL"; readonly sealId: AchievementId | null }
  | { readonly type: "ALLOCATE_TALENT"; readonly talentId: DaoTalentId }
  | { readonly type: "RESET_TALENTS" }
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
