import type { DailyMerit, GameState, LifetimeStats, MeritHistoryEntry, Rarity } from "../core";
import { ARTIFACTS, ARTIFACTS_BY_ID, getCurrentStage, getSelectedSealText } from "../core";

export const CARD_LOGICAL_WIDTH = 480;
export const CARD_LOGICAL_HEIGHT = 640;
export const MAX_EXPORT_DPR = 2;

const DATE_KEY_RE = /^\d{4}-\d{2}-\d{2}$/;

const GENERAL_HEADLINES: readonly string[] = [
  "指尖起剑意，代码与灵气齐飞。",
  "敲的是需求，修的是长生。",
  "表面在改文档，暗中已在吐纳周天。",
  "鼠标一点聚灵砂，滚轮一转炼丹炉。",
  "工位方寸之间，亦有山海雷劫。",
  "今日无事，唯键盘声声入道。",
];

const CN_LIFE_NUMERALS: readonly string[] = [
  "",
  "一",
  "二",
  "三",
  "四",
  "五",
  "六",
  "七",
  "八",
  "九",
  "十",
];

export interface MeritEquippedItem {
  readonly name: string;
  readonly rarity: Rarity;
}

export interface MeritCardInput {
  readonly dailyMerit: DailyMerit;
  readonly realmName: string;
  readonly reincarnationCycle: number;
  readonly equippedNames: readonly MeritEquippedItem[];
  readonly isAscensionReady: boolean;
  readonly meritHistory?: readonly MeritHistoryEntry[];
  readonly lifetimeStats?: LifetimeStats;
  readonly collectionOwned?: number;
  readonly collectionTotal?: number;
  readonly selectedSealText?: string | null;
}

export interface MeritCardStat {
  readonly label: string;
  readonly value: string;
}

export interface MeritTrendPoint {
  readonly dateKey: string;
  readonly shortLabel: string;
  readonly qiGained: number;
  readonly ratio: number;
}

export interface MeritLifetimeSummary {
  readonly weeklyQiLabel: string;
  readonly monthlyQiLabel: string;
  readonly tribulationWinRateLabel: string;
  readonly collectionLabel: string;
  readonly fastestAscensionLabel: string;
}

export interface MeritCardModel {
  readonly dateLabel: string;
  readonly realmBadge: string;
  readonly ascensionNote: string | null;
  readonly headline: string;
  readonly stats: readonly MeritCardStat[];
  readonly trendPoints: readonly MeritTrendPoint[];
  readonly lifetimeSummary: MeritLifetimeSummary;
  readonly sealText: string;
  readonly equipmentLine: string;
  readonly footerNotice: string;
  readonly filename: string;
}

export type MeritExportMethod = "clipboard" | "download";

export type MeritShareErrorCode = "CANVAS_UNAVAILABLE" | "BLOB_ENCODE_FAILED" | "EXPORT_FAILED";

export interface MeritShareError {
  readonly code: MeritShareErrorCode;
  readonly message: string;
}

export type MeritShareResult<T> =
  | { readonly ok: true; readonly value: T }
  | { readonly ok: false; readonly error: MeritShareError };

export interface MeritExportReceipt {
  readonly method: MeritExportMethod;
  readonly filename: string;
  readonly byteLength: number;
  readonly fallbackFromClipboard: boolean;
}

/** Deterministic non-negative integer formatter with thousands separators (ICU-independent). */
export function formatCount(value: number): string {
  if (!Number.isFinite(value) || value <= 0) {
    return "0";
  }
  const whole = Math.floor(value);
  return String(whole).replace(/\B(?=(\d{3})+(?!\d))/g, ",");
}

/** Format an ascension duration in milliseconds into concise Chinese duration text. */
export function formatDurationMs(durationMs: number | null | undefined): string {
  if (durationMs === null || durationMs === undefined || !Number.isFinite(durationMs)) {
    return "--";
  }
  if (durationMs < 0) {
    return "--";
  }
  const totalMinutes = Math.max(1, Math.round(durationMs / 60_000));
  if (totalMinutes < 60) {
    return `${totalMinutes}分钟`;
  }
  const totalHours = Math.floor(totalMinutes / 60);
  const remMinutes = totalMinutes % 60;
  if (totalHours < 24) {
    return remMinutes > 0 ? `${totalHours}小时${remMinutes}分` : `${totalHours}小时`;
  }
  const days = Math.floor(totalHours / 24);
  const remHours = totalHours % 24;
  return remHours > 0 ? `${days}天${remHours}小时` : `${days}天`;
}

/** Format cumulative tribulation success rate safely without division-by-zero or NaN%. */
export function formatTribulationWinRate(passed: number, failed: number): string {
  const safePassed = Number.isFinite(passed) ? Math.max(0, Math.floor(passed)) : 0;
  const safeFailed = Number.isFinite(failed) ? Math.max(0, Math.floor(failed)) : 0;
  const total = safePassed + safeFailed;
  if (total <= 0) {
    return "--";
  }
  const pct = Math.round((safePassed / total) * 100);
  return `${pct}% (${safePassed}/${total})`;
}

/** Sanitize dateKey so generated filenames never contain path separators or traversal chars. */
export function sanitizeDateKey(rawDateKey: string): string {
  const trimmed = rawDateKey.trim();
  return DATE_KEY_RE.test(trimmed) ? trimmed : "unknown-date";
}

function shortDateLabel(dateKey: string): string {
  const safe = sanitizeDateKey(dateKey);
  if (safe === "unknown-date") {
    return "--";
  }
  return safe.slice(5);
}

function formatCycleSuffix(reincarnationCycle: number): string {
  const safeCycle = Number.isFinite(reincarnationCycle)
    ? Math.max(0, Math.floor(reincarnationCycle))
    : 0;
  if (safeCycle === 0) {
    return "";
  }
  const lifeNumber = safeCycle + 1;
  const cn = lifeNumber < CN_LIFE_NUMERALS.length ? CN_LIFE_NUMERALS[lifeNumber] : undefined;
  const label = cn !== undefined && cn.length > 0 ? cn : String(lifeNumber);
  return ` · ${label}世重修`;
}

function deterministicHash(seed: string): number {
  let hash = 0x811c9dc5;
  for (let i = 0; i < seed.length; i += 1) {
    hash ^= seed.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193) >>> 0;
  }
  return hash;
}

function pickHeadline(input: MeritCardInput, safeDate: string): string {
  const { keys, clicks, scrolls, tribulationsPassed, tribulationsFailed } = input.dailyMerit;
  const totalInputs =
    (Number.isFinite(keys) ? Math.max(0, keys) : 0) +
    (Number.isFinite(clicks) ? Math.max(0, clicks) : 0) +
    (Number.isFinite(scrolls) ? Math.max(0, scrolls) : 0);

  if (totalInputs === 0) {
    return "今日静坐闭关，寸键未动，道心稳如泰山。";
  }
  if (input.isAscensionReady) {
    return "金丹已成，工位已容不下这尊真身。";
  }
  if (tribulationsFailed > 0 && tribulationsPassed === 0) {
    return "劫雷虽猛，工位仍在，吐纳三分钟再战。";
  }
  if (tribulationsPassed >= 2) {
    return "连破数境，键盘微烫，同事以为在赶大版本。";
  }

  const fingerprint = `${safeDate}|${input.realmName}|${Math.floor(totalInputs)}|${input.reincarnationCycle}`;
  const index = deterministicHash(fingerprint) % GENERAL_HEADLINES.length;
  return GENERAL_HEADLINES[index] ?? GENERAL_HEADLINES[0] ?? "敲的是需求，修的是长生。";
}

function pickSealText(input: MeritCardInput): string {
  if (
    input.selectedSealText !== undefined &&
    input.selectedSealText !== null &&
    input.selectedSealText.trim().length > 0
  ) {
    return input.selectedSealText.trim();
  }
  const { keys, clicks, scrolls, tribulationsPassed } = input.dailyMerit;
  const totalInputs =
    (Number.isFinite(keys) ? Math.max(0, keys) : 0) +
    (Number.isFinite(clicks) ? Math.max(0, clicks) : 0) +
    (Number.isFinite(scrolls) ? Math.max(0, scrolls) : 0);

  if (input.isAscensionReady) {
    return "工位飞升";
  }
  if (Number.isFinite(input.reincarnationCycle) && input.reincarnationCycle >= 1) {
    return "重修大道";
  }
  if (Number.isFinite(tribulationsPassed) && tribulationsPassed > 0) {
    return "破境大吉";
  }
  if (totalInputs === 0) {
    return "闭关养气";
  }
  return "摸鱼得道";
}

function buildTrendAndLifetime(input: MeritCardInput): {
  readonly trendPoints: readonly MeritTrendPoint[];
  readonly lifetimeSummary: MeritLifetimeSummary;
} {
  const history = input.meritHistory ?? [];
  const combined: readonly DailyMerit[] = [
    ...history.filter((entry) => entry.dateKey !== input.dailyMerit.dateKey),
    input.dailyMerit,
  ];
  const last7 = combined.slice(-7);
  const last30 = combined.slice(-30);

  let maxQi = 0;
  for (const day of last7) {
    if (Number.isFinite(day.qiGained) && day.qiGained > maxQi) {
      maxQi = day.qiGained;
    }
  }

  const trendPoints: MeritTrendPoint[] = last7.map((day) => {
    const safeQi = Number.isFinite(day.qiGained) ? Math.max(0, day.qiGained) : 0;
    const ratio = maxQi > 0 ? Math.min(1, Math.max(0.08, safeQi / maxQi)) : 0.08;
    return {
      dateKey: sanitizeDateKey(day.dateKey),
      shortLabel: shortDateLabel(day.dateKey),
      qiGained: Math.floor(safeQi),
      ratio,
    };
  });

  const weeklyQi = last7.reduce(
    (sum, item) => sum + (Number.isFinite(item.qiGained) ? Math.max(0, item.qiGained) : 0),
    0,
  );
  const monthlyQi = last30.reduce(
    (sum, item) => sum + (Number.isFinite(item.qiGained) ? Math.max(0, item.qiGained) : 0),
    0,
  );

  const lifetimePassed =
    input.lifetimeStats?.totalTribulationsPassed ?? input.dailyMerit.tribulationsPassed;
  const lifetimeFailed =
    input.lifetimeStats?.totalTribulationsFailed ?? input.dailyMerit.tribulationsFailed;

  const totalCatalog =
    input.collectionTotal !== undefined && input.collectionTotal > 0
      ? Math.floor(input.collectionTotal)
      : ARTIFACTS.length;
  const ownedCatalog =
    input.collectionOwned !== undefined && input.collectionOwned >= 0
      ? Math.min(totalCatalog, Math.floor(input.collectionOwned))
      : Math.min(totalCatalog, input.equippedNames.length);

  return {
    trendPoints,
    lifetimeSummary: {
      weeklyQiLabel: formatCount(weeklyQi),
      monthlyQiLabel: formatCount(monthlyQi),
      tribulationWinRateLabel: formatTribulationWinRate(lifetimePassed, lifetimeFailed),
      collectionLabel: `${ownedCatalog}/${totalCatalog}`,
      fastestAscensionLabel: formatDurationMs(input.lifetimeStats?.fastestAscensionMs),
    },
  };
}

/** Build a pure, PII-free `MeritCardModel` ready for Canvas rendering or preview. */
export function buildMeritCardModel(input: MeritCardInput): MeritCardModel {
  const safeDate = sanitizeDateKey(input.dailyMerit.dateKey);
  const safeRealm = input.realmName.trim().length > 0 ? input.realmName.trim() : "练气一层";
  const realmBadge = `${safeRealm}${formatCycleSuffix(input.reincarnationCycle)}`;
  const passed = formatCount(input.dailyMerit.tribulationsPassed);
  const failed = formatCount(input.dailyMerit.tribulationsFailed);

  const equipmentNames = input.equippedNames
    .map((item) => item.name.trim())
    .filter((name) => name.length > 0);
  const equipmentLine = equipmentNames.length > 0 ? equipmentNames.join(" · ") : "赤手空拳";

  const stats: readonly MeritCardStat[] = [
    { label: "今日击键", value: formatCount(input.dailyMerit.keys) },
    { label: "鼠标点击", value: formatCount(input.dailyMerit.clicks) },
    { label: "滚轮鼓风", value: formatCount(input.dailyMerit.scrolls) },
    { label: "吸纳灵气", value: formatCount(input.dailyMerit.qiGained) },
    { label: "聚得灵石", value: formatCount(input.dailyMerit.stonesGained) },
    { label: "渡劫战绩", value: `胜 ${passed} / 败 ${failed}` },
  ];

  const { trendPoints, lifetimeSummary } = buildTrendAndLifetime(input);

  return {
    dateLabel: safeDate,
    realmBadge,
    ascensionNote: input.isAscensionReady ? "金丹大成 · 可随时兵解重修" : null,
    headline: pickHeadline(input, safeDate),
    stats,
    trendPoints,
    lifetimeSummary,
    sealText: pickSealText(input),
    equipmentLine,
    footerNotice: "纯本地计数 · 零键值留存 · 离线战报",
    filename: `merit-${safeDate}.png`,
  };
}

/** Project a read-only `GameState` snapshot into `MeritCardInput`. */
export function buildMeritCardInputFromState(state: GameState): MeritCardInput {
  const stage = getCurrentStage(state);
  const slotIds = [state.equipped.sword, state.equipped.jade, state.equipped.pendant];
  const equippedNames: MeritEquippedItem[] = [];

  for (const id of slotIds) {
    const def = ARTIFACTS_BY_ID[id];
    if (def !== undefined) {
      equippedNames.push({ name: def.name, rarity: def.rarity });
    }
  }

  return {
    dailyMerit: state.dailyMerit,
    realmName: stage.name,
    reincarnationCycle: state.reincarnationCycle,
    equippedNames,
    isAscensionReady: state.isAscensionReady,
    meritHistory: state.meritHistory,
    lifetimeStats: state.lifetimeStats,
    collectionOwned: Object.keys(state.ownedArtifacts).length,
    collectionTotal: ARTIFACTS.length,
    selectedSealText: getSelectedSealText(state),
  };
}
