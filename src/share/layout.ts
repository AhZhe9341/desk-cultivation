import type { DailyMerit, GameState, Rarity } from "../core";
import { ARTIFACTS_BY_ID, getCurrentStage } from "../core";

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
}

export interface MeritCardStat {
  readonly label: string;
  readonly value: string;
}

export interface MeritCardModel {
  readonly dateLabel: string;
  readonly realmBadge: string;
  readonly ascensionNote: string | null;
  readonly headline: string;
  readonly stats: readonly MeritCardStat[];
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

/** Sanitize dateKey so generated filenames never contain path separators or traversal chars. */
export function sanitizeDateKey(rawDateKey: string): string {
  const trimmed = rawDateKey.trim();
  return DATE_KEY_RE.test(trimmed) ? trimmed : "unknown-date";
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

  return {
    dateLabel: safeDate,
    realmBadge,
    ascensionNote: input.isAscensionReady ? "金丹大成 · 可随时兵解重修" : null,
    headline: pickHeadline(input, safeDate),
    stats,
    sealText: pickSealText(input),
    equipmentLine,
    footerNotice: "纯本地计数 · 零键值留存 · 零联网",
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
  };
}
