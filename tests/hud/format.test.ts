import { describe, expect, it } from "vitest";
import { createInitialState } from "../../src/core";
import {
  computeDisguiseMetrics,
  formatCountdownSec,
  formatHudSubline,
  formatShortRealm,
} from "../../src/hud/format";

describe("HUD compact formatting and disguise metrics", () => {
  it("maps full realm names to compact HUD badges and ascension tag", () => {
    expect(formatShortRealm("练气一层", false)).toBe("练气·一");
    expect(formatShortRealm("筑基中期", false)).toBe("筑基·中");
    expect(formatShortRealm("金丹圆满", false)).toBe("金丹·圆");
    expect(formatShortRealm("金丹圆满", true)).toBe("金丹·大成");
  });

  it("formats countdowns and state-specific HUD sublines cleanly", () => {
    expect(formatCountdownSec(0)).toBe("0s");
    expect(formatCountdownSec(12.2)).toBe("13s");
    expect(formatCountdownSec(125)).toBe("2:05");

    const base = createInitialState({ nowMs: 1000, dateKey: "2026-12-28", seed: 1 });
    expect(formatHudSubline(base)).toBe("0 / 2500");
    expect(formatHudSubline({ ...base, isMeditating: true, qi: 120 })).toBe("闭关纳气 · 120/2500");
    expect(formatHudSubline({ ...base, injuryRemainingSec: 95 })).toBe("轻伤吐纳 · 1:35");
    expect(formatHudSubline({ ...base, qi: 2500 })).toBe("气海已满 · 点击小人再渡劫");
  });

  it("produces bounded CPU/RAM disguise metrics with 16 normalized sparkline samples", () => {
    const idle = computeDisguiseMetrics([]);
    expect(idle.sparkline).toHaveLength(16);
    expect(idle.cpuPct).toBeGreaterThanOrEqual(6);
    expect(idle.cpuPct).toBeLessThanOrEqual(68);
    expect(idle.ramPct).toBeGreaterThanOrEqual(38);
    expect(idle.ramPct).toBeLessThanOrEqual(72);

    const active = computeDisguiseMetrics([5, 10, 12, 18, 22]);
    expect(active.sparkline).toHaveLength(16);
    expect(active.cpuPct).toBeGreaterThan(idle.cpuPct);
    expect(active.sparkline.every((p) => p >= 0.12 && p <= 0.95)).toBe(true);
  });
});
