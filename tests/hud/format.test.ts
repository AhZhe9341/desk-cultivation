import { describe, expect, it } from "vitest";
import { createInitialState } from "../../src/core";
import {
  computeDisguiseMetrics,
  formatActiveBuffBadge,
  formatCompactQi,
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

  it("formats compact Qi numbers and state-specific HUD sublines cleanly", () => {
    expect(formatCompactQi(0)).toBe("0");
    expect(formatCompactQi(9999)).toBe("9999");
    expect(formatCompactQi(12_500)).toBe("12.5k");
    expect(formatCompactQi(320_000)).toBe("320k");
    expect(formatCompactQi(1_250_000)).toBe("1.25m");

    expect(formatCountdownSec(0)).toBe("0s");
    expect(formatCountdownSec(12.2)).toBe("13s");
    expect(formatCountdownSec(125)).toBe("2:05");

    const base = createInitialState({ nowMs: 1000, dateKey: "2026-12-28", seed: 1 });
    expect(formatHudSubline(base)).toBe("0 / 2500");
    expect(formatHudSubline(base, true)).toBe("0/2500");
    expect(formatHudSubline({ ...base, isMeditating: true, qi: 120 })).toBe("闭关纳气 · 120/2500");
    expect(formatHudSubline({ ...base, isMeditating: true, qi: 120 }, true)).toBe("闭关 120/2500");
    expect(formatHudSubline({ ...base, injuryRemainingSec: 95 })).toBe("轻伤吐纳 · 1:35");
    expect(formatHudSubline({ ...base, qi: 2500 })).toBe("气海已满 · 点击小人再渡劫");
    expect(formatHudSubline({ ...base, stageIndex: 16, qi: 180_000 })).toBe("180k / 320k");

    expect(formatActiveBuffBadge(base)).toBeNull();
    expect(formatActiveBuffBadge({ ...base, incenseRemainingSec: 120 })?.label).toBe("聚香");
    expect(
      formatActiveBuffBadge({ ...base, incenseRemainingSec: 120, returnFocusRemainingSec: 10 })
        ?.label,
    ).toBe("归心");
    expect(
      formatActiveBuffBadge({
        ...base,
        incenseRemainingSec: 120,
        returnFocusRemainingSec: 10,
        swordIntentRemainingSec: 4,
      })?.label,
    ).toBe("剑意");
  });

  it("produces bounded monitor/IDE/terminal disguise metrics with 16 sparkline samples", () => {
    const idle = computeDisguiseMetrics([]);
    expect(idle.sparkline).toHaveLength(16);
    expect(idle.cpuPct).toBeGreaterThanOrEqual(6);
    expect(idle.cpuPct).toBeLessThanOrEqual(68);
    expect(idle.ramPct).toBeGreaterThanOrEqual(38);
    expect(idle.ramPct).toBeLessThanOrEqual(72);
    expect(idle.isActive).toBe(false);
    expect(idle.lineNumber).toBeGreaterThanOrEqual(120);
    expect(idle.latencyMs).toBeGreaterThanOrEqual(11);

    const active = computeDisguiseMetrics([5, 10, 12, 18, 22]);
    expect(active.sparkline).toHaveLength(16);
    expect(active.cpuPct).toBeGreaterThan(idle.cpuPct);
    expect(active.isActive).toBe(true);
    expect(active.sparkline.every((p) => p >= 0.12 && p <= 0.95)).toBe(true);
  });
});
