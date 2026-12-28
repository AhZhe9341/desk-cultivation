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

export interface DisguiseMetrics {
  readonly cpuPct: number;
  readonly ramPct: number;
  readonly sparkline: readonly number[];
}

/** Compact realm tag tailored for the 280x56 floating capsule. */
export function formatShortRealm(stageName: string, isAscensionReady: boolean): string {
  if (isAscensionReady) {
    return "金丹·大成";
  }
  return SHORT_REALM_MAP[stageName] ?? stageName;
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

/** Derive compact secondary status line for the cultivator HUD capsule. */
export function formatHudSubline(game: GameState): string {
  const stage = getCurrentStage(game);
  if (game.tribulation !== null) {
    const remainSec = Math.max(0, game.tribulation.durationSec - game.tribulation.elapsedSec);
    const barrier = Math.max(0, Math.round(game.tribulation.currentBarrier));
    return `渡劫 ${formatCountdownSec(remainSec)} · 罡气 ${barrier}`;
  }
  if (game.injuryRemainingSec > 0) {
    return `轻伤吐纳 · ${formatCountdownSec(game.injuryRemainingSec)}`;
  }
  if (!game.isAscensionReady && game.qi >= stage.qiRequired) {
    return "气海已满 · 点击小人再渡劫";
  }
  if (game.isMeditating) {
    return `闭关纳气 · ${Math.floor(game.qi)}/${stage.qiRequired}`;
  }
  if (game.isAgitated) {
    return `真气微躁 · ${Math.floor(game.qi)}/${stage.qiRequired}`;
  }
  if (game.isAscensionReady) {
    return `灵气 ${Math.floor(game.qi)} · 可兵解重修`;
  }
  return `${Math.floor(game.qi)} / ${stage.qiRequired}`;
}

/**
 * Derive neutral, plausible CPU / RAM metrics from recent pulse counts for `DisguiseSkin`.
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

  return { cpuPct, ramPct, sparkline };
}
