import { describe, expect, it } from "vitest";
import { DEFAULT_FX_POOL_CAPACITY, FxPool } from "../../src/hud/fxPool";

describe("FxPool fixed-capacity particle pool", () => {
  it("pre-allocates fixed capacity and never grows under burst spawns", () => {
    const pool = new FxPool(8);
    expect(pool.capacity).toBe(8);
    expect(pool.entries()).toHaveLength(8);
    expect(pool.activeCount()).toBe(0);

    for (let i = 0; i < 20; i += 1) {
      const ok = pool.spawn({
        kind: "qi_mote",
        x: i,
        y: 10,
        vx: 1,
        vy: -2,
        lifetimeSec: 0.5,
        size: 2,
      });
      expect(ok).toBe(true);
    }

    expect(pool.entries()).toHaveLength(8);
    expect(pool.activeCount()).toBe(8);
  });

  it("advances positions, fades alpha, deactivates expired particles, and recycles slots", () => {
    const pool = new FxPool(DEFAULT_FX_POOL_CAPACITY);
    pool.spawn({
      kind: "lightning_arc",
      x: 10,
      y: 20,
      vx: 20,
      vy: -10,
      lifetimeSec: 0.4,
      size: 3,
    });
    expect(pool.activeCount()).toBe(1);

    pool.step(0.2);
    const active = pool.entries().find((p) => p.active);
    expect(active).toBeDefined();
    expect(active?.x).toBeCloseTo(14, 6);
    expect(active?.y).toBeCloseTo(18, 6);
    expect(active?.alpha).toBeCloseTo(0.5, 6);

    pool.step(0.25);
    expect(pool.activeCount()).toBe(0);

    expect(
      pool.spawn({
        kind: "qi_mote",
        x: 0,
        y: 0,
        vx: 0,
        vy: 0,
        lifetimeSec: 0,
        size: 1,
      }),
    ).toBe(false);

    pool.spawn({
      kind: "shield_ring",
      x: 5,
      y: 5,
      vx: 0,
      vy: 0,
      lifetimeSec: 1,
      size: 4,
    });
    expect(pool.activeCount()).toBe(1);
    pool.clear();
    expect(pool.activeCount()).toBe(0);
  });
});
