import { getCurrentStage } from "../core/tribulation";
import type { GameState } from "../core/types";

const SHORT_REALM_MAP: Readonly<Record<string, string>> = {
  练气一层: "练气·一",
  练气二层: "练气·二",
  练气三层: "练气·三",
  练气四层: "练气·四",
  练气五层: "练气·五",
  练气六层: "练气·六",
  练气七层: "练气·七",
  练气八层: "练气·八",
  练气九层: "练气·九",
  筑基初期: "筑基·初",
  筑基中期: "筑基·中",
  筑基后期: "筑基·后",
  筑基圆满: "筑基·圆",
  金丹初期: "金丹·初",
  金丹中期: "金丹·中",
  金丹后期: "金丹·后",
  金丹圆满: "金丹·圆",
};

export interface ActiveBuffBadge {
  readonly label: string;
  readonly title: string;
  readonly tone: "sword" | "focus" | "incense";
}

export interface DisguiseMetrics {
  readonly cpuPct: number;
  readonly ramPct: number;
  readonly sparkline: readonly number[];
  readonly lineNumber: number;
  readonly colNumber: number;
  readonly latencyMs: number;
  readonly isActive: boolean;
}

/** Compact realm tag tailored for the 280x56 floating capsule. */
export function formatShortRealm(stageName: string, isAscensionReady: boolean): string {
  if (isAscensionReady) {
    return "金丹·大成";
  }
  return SHORT_REALM_MAP[stageName] ?? stageName;
}

/** Keep HUD Qi numbers crisp so mid/late-game values never collide with hover controls. */
export function formatCompactQi(value: number): string {
  if (!Number.isFinite(value) || value <= 0) {
    return "0";
  }
  const whole = Math.floor(value);
  if (whole < 10_000) {
    return String(whole);
  }
  if (whole < 1_000_000) {
    const k = whole / 1000;
    return whole >= 100_000 ? `${Math.round(k)}k` : `${Number(k.toFixed(1))}k`;
  }
  const m = whole / 1_000_000;
  return `${Number(m.toFixed(2))}m`;
}

/** Format remaining seconds as compact `m:ss` or `ss` countdown. */
export function formatCountdownSec(seconds: number): string {
  if (!Number.isFinite(seconds) || seconds <= 0) {
    return "0s";
  }
  const whole = Math.ceil(seconds);
  if (whole < 60) {
    return `${whole}s`;
  }
  const mins = Math.floor(whole / 60);
  const secs = String(whole % 60).padStart(2, "0");
  return `${mins}:${secs}`;
}

/** Derive the highest-priority temporary buff micro-badge for the HUD capsule. */
export function formatActiveBuffBadge(game: GameState): ActiveBuffBadge | null {
  if (game.swordIntentRemainingSec > 0) {
    return {
      label: "剑意",
      title: `疾风剑意：击键灵气 +35%（剩余 ${formatCountdownSec(game.swordIntentRemainingSec)}）`,
      tone: "sword",
    };
  }
  if (game.returnFocusRemainingSec > 0) {
    return {
      label: "归心",
      title: `归心专注：主动灵气 +35%（剩余 ${formatCountdownSec(game.returnFocusRemainingSec)}）`,
      tone: "focus",
    };
  }
  if (game.incenseRemainingSec > 0) {
    return {
      label: "聚香",
      title: `凝神聚气香：全局灵气 +25%（剩余 ${formatCountdownSec(game.incenseRemainingSec)}）`,
      tone: "incense",
    };
  }
  return null;
}

/** Derive compact secondary status line for the cultivator HUD capsule. */
export function formatHudSubline(game: GameState, compact = false): string {
  const stage = getCurrentStage(game);
  const qiLabel = formatCompactQi(game.qi);
  const reqLabel = formatCompactQi(stage.qiRequired);

  if (game.tribulation !== null) {
    const remainSec = Math.max(0, game.tribulation.durationSec - game.tribulation.elapsedSec);
    const barrier = Math.max(0, Math.round(game.tribulation.currentBarrier));
    if (compact) {
      return `劫 ${formatCountdownSec(remainSec)} · ${barrier}`;
    }
    return `渡劫 ${formatCountdownSec(remainSec)} · 罡气 ${barrier}`;
  }
  if (game.injuryRemainingSec > 0) {
    return compact
      ? `轻伤 ${formatCountdownSec(game.injuryRemainingSec)}`
      : `轻伤吐纳 · ${formatCountdownSec(game.injuryRemainingSec)}`;
  }
  if (!game.isAscensionReady && game.qi >= stage.qiRequired) {
    return compact ? "气满·点小人" : "气海已满 · 点击小人再渡劫";
  }
  if (game.isMeditating) {
    return compact ? `闭关 ${qiLabel}/${reqLabel}` : `闭关纳气 · ${qiLabel}/${reqLabel}`;
  }
  if (game.isAgitated) {
    return compact ? `微躁 ${qiLabel}/${reqLabel}` : `真气微躁 · ${qiLabel}/${reqLabel}`;
  }
  if (game.isAscensionReady) {
    return compact ? `大成 · ${qiLabel}` : `灵气 ${qiLabel} · 可兵解重修`;
  }
  return compact ? `${qiLabel}/${reqLabel}` : `${qiLabel} / ${reqLabel}`;
}

/**
 * Derive neutral, plausible developer/monitor metrics from recent pulse counts for `DisguiseSkin`.
 * Pure visual projection; zero numerical game effect.
 */
export function computeDisguiseMetrics(recentPulses: readonly number[]): DisguiseMetrics {
  const sampleCount = 16;
  const padded: number[] = [];
  const start = Math.max(0, recentPulses.length - sampleCount);
  const padNeeded = Math.max(0, sampleCount - (recentPulses.length - start));

  for (let i = 0; i < padNeeded; i += 1) {
    padded.push(0);
  }
  for (let i = start; i < recentPulses.length; i += 1) {
    const val = recentPulses[i];
    padded.push(val !== undefined && Number.isFinite(val) && val > 0 ? val : 0);
  }

  let recentSum = 0;
  for (let i = Math.max(0, padded.length - 4); i < padded.length; i += 1) {
    recentSum += padded[i] ?? 0;
  }

  const latest = padded[padded.length - 1] ?? 0;
  const cpuPct = Math.min(68, Math.max(6, Math.round(8 + recentSum * 1.6 + latest * 1.2)));
  const ramPct = Math.min(72, Math.max(38, Math.round(41 + (recentSum % 9))));

  const sparkline = padded.map((v, idx) => {
    const baseline = 0.18 + ((idx * 7) % 5) * 0.03;
    return Math.min(0.95, Math.max(0.12, baseline + Math.min(0.68, v * 0.06)));
  });

  const lineNumber = 120 + (recentSum % 88);
  const colNumber = 4 + ((latest * 3 + recentSum) % 42);
  const latencyMs = Math.min(96, Math.max(11, 14 + (recentSum % 28)));

  return {
    cpuPct,
    ramPct,
    sparkline,
    lineNumber,
    colNumber,
    latencyMs,
    isActive: recentSum > 0,
  };
}
