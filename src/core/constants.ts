import type {
  AchievementId,
  ArtifactDefinition,
  ArtifactId,
  ArtifactSlot,
  DaoTalentId,
  Rarity,
  RealmStage,
  RealmStageId,
  ShopItemId,
  SubstatKind,
} from "./types";

const asStageId = (raw: string): RealmStageId => raw as RealmStageId;
export const asArtifactId = (raw: string): ArtifactId => raw as ArtifactId;

export const CURRENT_SAVE_SCHEMA_VERSION = 1 as const;
export const MAX_IMPORT_SAVE_BYTES = 256 * 1024;
export const MAX_MERIT_HISTORY_DAYS = 30;
export const MAX_PULSE_COUNT_PER_BATCH = 1000;
export const MAX_OFFLINE_SEC = 4 * 3600;
export const OFFLINE_QI_MULTIPLIER = 0.5;

export const QI_PER_KEY = 1;
export const QI_PER_CLICK = 2;
export const QI_PER_SCROLL = 1;
export const BASE_IDLE_QI_PER_SEC = 0.8;

export const BASE_KEY_CAP_PER_SEC = 6;
export const FORMLESS_SWORD_KEY_CAP_PER_SEC = 8;
export const CLICK_CAP_PER_SEC = 3;
export const SCROLL_COOLDOWN_SEC = 0.25;
export const OVERFLOW_QI_MULTIPLIER = 0.1;

export const AGITATED_CLEAR_SEC = 2;
export const BASE_MEDITATION_THRESHOLD_SEC = 90;
export const TURTLE_JADE_MEDITATION_THRESHOLD_SEC = 45;
export const MIN_MEDITATION_THRESHOLD_SEC = 20;

export const TRIBULATION_DURATION_SEC = 30;
export const TRIBULATION_QI_BUFFER_RATIO = 0.1;
export const SHIELD_COOLDOWN_SEC = 10;
export const SHIELD_ACTIVE_SEC = 4;
export const SHIELD_DAMAGE_REDUCTION = 0.35;
export const MAX_SHIELD_DAMAGE_REDUCTION = 0.6;
export const INJURY_DURATION_SEC = 180;
export const INJURY_QI_MULTIPLIER = 0.5;
export const RETRY_DAMAGE_REDUCTION_PER_STACK = 0.1;
export const RETRY_DAMAGE_REDUCTION_CAP = 0.3;

export const ORB_MIN_INTERVAL_SEC = 8 * 60;
export const ORB_MAX_INTERVAL_SEC = 15 * 60;
export const ORB_LIFETIME_SEC = 25;
export const ORB_BASE_QI_REWARD = 25;
export const ORB_BASE_STONE_REWARD = 10;

export const ENCOUNTER_MIN_INTERVAL_SEC = 18 * 60;
export const ENCOUNTER_MAX_INTERVAL_SEC = 30 * 60;
export const ENCOUNTER_LIFETIME_SEC = 45;

export const REROLL_STONE_COST = 1;
export const LOCKED_REROLL_SPIRIT_STONE_COST = 60;
export const REFORGE_PITY_THRESHOLD = 3;
export const ARTISAN_REDUCED_PITY_THRESHOLD = 2;
export const REINCARNATION_QI_BONUS_PER_CYCLE = 0.15;
export const DAO_FRUIT_POINTS_PER_CYCLE = 2;
export const MAX_DAO_TALENT_RANK = 5;

export const MAX_WARD_TALISMANS = 3;
export const WARD_TALISMAN_BARRIER_BONUS = 0.25;
export const INCENSE_DURATION_SEC = 10 * 60;
export const MAX_INCENSE_DURATION_SEC = 30 * 60;
export const INCENSE_GLOBAL_QI_BONUS = 0.25;

export const DAO_TALENT_IDS: readonly DaoTalentId[] = [
  "breathingMethod",
  "dreamScripture",
  "thunderBody",
  "artisanMaster",
];

export const SHOP_ITEM_IDS: readonly ShopItemId[] = [
  "reforge_stone",
  "ward_talisman",
  "incense_stick",
];

export const ACHIEVEMENT_IDS: readonly AchievementId[] = [
  "first_breakthrough",
  "daily_ten_thousand",
  "artifact_half",
  "artifact_full",
  "encounter_adept",
  "stone_tycoon",
  "ascended_once",
  "reincarnated_sage",
];

export const ARTIFACT_IDS = {
  bambooSword: asArtifactId("bamboo_sword"),
  galeSword: asArtifactId("gale_sword"),
  thunderKeySword: asArtifactId("thunder_key_sword"),
  tribulationBreakerSword: asArtifactId("tribulation_breaker_sword"),
  formlessKeyboardSword: asArtifactId("formless_keyboard_sword"),
  warmWhiteJade: asArtifactId("warm_white_jade"),
  turtleBreathJade: asArtifactId("turtle_breath_jade"),
  lightningWardJade: asArtifactId("lightning_ward_jade"),
  returnHeartJade: asArtifactId("return_heart_jade"),
  taixuSlackerSeal: asArtifactId("taixu_slacker_seal"),
  spiritGrassPendant: asArtifactId("spirit_grass_pendant"),
  crimsonFurnacePendant: asArtifactId("crimson_furnace_pendant"),
  fortuneSpiritPendant: asArtifactId("fortune_spirit_pendant"),
  spiritPivotPendant: asArtifactId("spirit_pivot_pendant"),
  heavenlyMeritPendant: asArtifactId("heavenly_merit_pendant"),
} as const;

export const STARTER_EQUIPPED: Readonly<Record<ArtifactSlot, ArtifactId>> = {
  sword: ARTIFACT_IDS.bambooSword,
  jade: ARTIFACT_IDS.warmWhiteJade,
  pendant: ARTIFACT_IDS.spiritGrassPendant,
};

/** 17 realm transitions from 练气1层 to 金丹圆满 (total Qi required: 1,187,200). */
export const REALM_STAGES: readonly RealmStage[] = [
  {
    id: asStageId("lianqi-1"),
    tier: "lianqi",
    name: "练气一层",
    qiRequired: 2500,
    baseBarrier: 100,
    strikes: 3,
    totalDamage: 120,
    isMajor: false,
    keyBarrierGain: 6,
  },
  {
    id: asStageId("lianqi-2"),
    tier: "lianqi",
    name: "练气二层",
    qiRequired: 3200,
    baseBarrier: 115,
    strikes: 3,
    totalDamage: 140,
    isMajor: false,
    keyBarrierGain: 6,
  },
  {
    id: asStageId("lianqi-3"),
    tier: "lianqi",
    name: "练气三层",
    qiRequired: 4000,
    baseBarrier: 130,
    strikes: 3,
    totalDamage: 160,
    isMajor: false,
    keyBarrierGain: 6,
  },
  {
    id: asStageId("lianqi-4"),
    tier: "lianqi",
    name: "练气四层",
    qiRequired: 5000,
    baseBarrier: 145,
    strikes: 3,
    totalDamage: 185,
    isMajor: false,
    keyBarrierGain: 6,
  },
  {
    id: asStageId("lianqi-5"),
    tier: "lianqi",
    name: "练气五层",
    qiRequired: 6500,
    baseBarrier: 165,
    strikes: 3,
    totalDamage: 210,
    isMajor: false,
    keyBarrierGain: 6,
  },
  {
    id: asStageId("lianqi-6"),
    tier: "lianqi",
    name: "练气六层",
    qiRequired: 8000,
    baseBarrier: 185,
    strikes: 3,
    totalDamage: 240,
    isMajor: false,
    keyBarrierGain: 6,
  },
  {
    id: asStageId("lianqi-7"),
    tier: "lianqi",
    name: "练气七层",
    qiRequired: 10000,
    baseBarrier: 210,
    strikes: 3,
    totalDamage: 275,
    isMajor: false,
    keyBarrierGain: 6,
  },
  {
    id: asStageId("lianqi-8"),
    tier: "lianqi",
    name: "练气八层",
    qiRequired: 12000,
    baseBarrier: 235,
    strikes: 3,
    totalDamage: 310,
    isMajor: false,
    keyBarrierGain: 6,
  },
  {
    id: asStageId("lianqi-9"),
    tier: "lianqi",
    name: "练气九层",
    qiRequired: 16000,
    baseBarrier: 260,
    strikes: 5,
    totalDamage: 420,
    isMajor: true,
    keyBarrierGain: 6,
  },
  {
    id: asStageId("zhuji-1"),
    tier: "zhuji",
    name: "筑基初期",
    qiRequired: 35000,
    baseBarrier: 340,
    strikes: 3,
    totalDamage: 460,
    isMajor: false,
    keyBarrierGain: 14,
  },
  {
    id: asStageId("zhuji-2"),
    tier: "zhuji",
    name: "筑基中期",
    qiRequired: 50000,
    baseBarrier: 400,
    strikes: 3,
    totalDamage: 540,
    isMajor: false,
    keyBarrierGain: 14,
  },
  {
    id: asStageId("zhuji-3"),
    tier: "zhuji",
    name: "筑基后期",
    qiRequired: 70000,
    baseBarrier: 470,
    strikes: 3,
    totalDamage: 640,
    isMajor: false,
    keyBarrierGain: 14,
  },
  {
    id: asStageId("zhuji-4"),
    tier: "zhuji",
    name: "筑基圆满",
    qiRequired: 95000,
    baseBarrier: 550,
    strikes: 5,
    totalDamage: 860,
    isMajor: true,
    keyBarrierGain: 14,
  },
  {
    id: asStageId("jindan-1"),
    tier: "jindan",
    name: "金丹初期",
    qiRequired: 130000,
    baseBarrier: 680,
    strikes: 3,
    totalDamage: 920,
    isMajor: false,
    keyBarrierGain: 28,
  },
  {
    id: asStageId("jindan-2"),
    tier: "jindan",
    name: "金丹中期",
    qiRequired: 180000,
    baseBarrier: 800,
    strikes: 3,
    totalDamage: 1080,
    isMajor: false,
    keyBarrierGain: 28,
  },
  {
    id: asStageId("jindan-3"),
    tier: "jindan",
    name: "金丹后期",
    qiRequired: 240000,
    baseBarrier: 950,
    strikes: 3,
    totalDamage: 1280,
    isMajor: false,
    keyBarrierGain: 28,
  },
  {
    id: asStageId("jindan-4"),
    tier: "jindan",
    name: "金丹圆满",
    qiRequired: 320000,
    baseBarrier: 1150,
    strikes: 5,
    totalDamage: 1700,
    isMajor: true,
    keyBarrierGain: 28,
  },
];

export const ARTIFACTS: readonly ArtifactDefinition[] = [
  {
    id: ARTIFACT_IDS.bambooSword,
    name: "青竹木剑",
    slot: "sword",
    rarity: "common",
    summary: "击键灵气 +10%",
  },
  {
    id: ARTIFACT_IDS.galeSword,
    name: "疾风快剑",
    slot: "sword",
    rarity: "rare",
    summary: "3秒内连击≥10触发剑意，5秒内击键灵气 +35%",
  },
  {
    id: ARTIFACT_IDS.thunderKeySword,
    name: "惊鸿断键",
    slot: "sword",
    rarity: "epic",
    summary: "击键 4% 暴击，额外获 25 灵气与 15 灵石",
  },
  {
    id: ARTIFACT_IDS.tribulationBreakerSword,
    name: "断劫青锋",
    slot: "sword",
    rarity: "epic",
    summary: "渡劫击键罡气 +50%，法宝盾冷却 -2 秒",
  },
  {
    id: ARTIFACT_IDS.formlessKeyboardSword,
    name: "无相键盘剑",
    slot: "sword",
    rarity: "legendary",
    summary: "击键软上限升至 8/s，暴击收益倍率 +50%",
  },
  {
    id: ARTIFACT_IDS.warmWhiteJade,
    name: "温润白玉",
    slot: "jade",
    rarity: "common",
    summary: "渡劫基础护体罡气 +20%",
  },
  {
    id: ARTIFACT_IDS.turtleBreathJade,
    name: "龟息青玉",
    slot: "jade",
    rarity: "rare",
    summary: "闭关触发缩至 45s，闭关灵气速率 +60%",
  },
  {
    id: ARTIFACT_IDS.lightningWardJade,
    name: "避雷玄玉",
    slot: "jade",
    rarity: "epic",
    summary: "每抗1道劫雷反震20分钟闭关等效灵气与30灵石",
  },
  {
    id: ARTIFACT_IDS.returnHeartJade,
    name: "归心静玉",
    slot: "jade",
    rarity: "epic",
    summary: "闭关归来后 15 秒内主动灵气 +35%，护体罡气 +15%",
  },
  {
    id: ARTIFACT_IDS.taixuSlackerSeal,
    name: "太虚摸鱼玺",
    slot: "jade",
    rarity: "legendary",
    summary: "闭关速率 +100%，渡劫基础护体罡气 +30%",
  },
  {
    id: ARTIFACT_IDS.spiritGrassPendant,
    name: "聚气草佩",
    slot: "pendant",
    rarity: "common",
    summary: "鼠标点击与滚轮灵气 +15%",
  },
  {
    id: ARTIFACT_IDS.crimsonFurnacePendant,
    name: "控火赤佩",
    slot: "pendant",
    rarity: "rare",
    summary: "滚轮鼓风丹炉加速 +25%，每丹额外产 1 灵石",
  },
  {
    id: ARTIFACT_IDS.fortuneSpiritPendant,
    name: "招财灵佩",
    slot: "pendant",
    rarity: "epic",
    summary: "灵珠与小魔头刷新频率 +40%，拾取奖励翻倍",
  },
  {
    id: ARTIFACT_IDS.spiritPivotPendant,
    name: "灵枢玉佩",
    slot: "pendant",
    rarity: "epic",
    summary: "重铸保底进度翻倍，灵珠与奇遇灵石 +50%",
  },
  {
    id: ARTIFACT_IDS.heavenlyMeritPendant,
    name: "天道功德佩",
    slot: "pendant",
    rarity: "legendary",
    summary: "全局灵气 +20%，每次破境额外赠 2 枚重铸石",
  },
];

export const ARTIFACTS_BY_ID: Readonly<Record<string, ArtifactDefinition>> = Object.fromEntries(
  ARTIFACTS.map((artifact) => [artifact.id, artifact]),
);

export const SUBSTAT_COUNT_BY_RARITY: Readonly<Record<Rarity, number>> = {
  common: 0,
  rare: 1,
  epic: 2,
  legendary: 2,
};

/** 0-indexed substat tier floor for legendary artifacts (0=low, 1=mid, 2=high). */
export const LEGENDARY_MIN_SUBSTAT_TIER = 1;

export const SUBSTAT_POOL: Readonly<Record<SubstatKind, readonly [number, number, number]>> = {
  keyQiPct: [0.05, 0.08, 0.12],
  idleQiPct: [0.08, 0.15, 0.22],
  barrierPct: [0.1, 0.18, 0.25],
  critStoneChance: [0.01, 0.02, 0.03],
};

export const SUBSTAT_KINDS: readonly SubstatKind[] = [
  "keyQiPct",
  "idleQiPct",
  "barrierPct",
  "critStoneChance",
];
