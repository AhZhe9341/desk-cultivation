export type FxKind = "qi_mote" | "crit_spark" | "lightning_arc" | "shield_ring";

export interface FxParticle {
  active: boolean;
  kind: FxKind;
  x: number;
  y: number;
  vx: number;
  vy: number;
  ageSec: number;
  lifetimeSec: number;
  size: number;
  alpha: number;
}

export interface FxSpawnOptions {
  readonly kind: FxKind;
  readonly x: number;
  readonly y: number;
  readonly vx: number;
  readonly vy: number;
  readonly lifetimeSec: number;
  readonly size: number;
}

export const DEFAULT_FX_POOL_CAPACITY = 48;

function createInactiveParticle(): FxParticle {
  return {
    active: false,
    kind: "qi_mote",
    x: 0,
    y: 0,
    vx: 0,
    vy: 0,
    ageSec: 0,
    lifetimeSec: 0,
    size: 1,
    alpha: 0,
  };
}

/**
 * Fixed-capacity particle object pool for `SpriteCanvas`.
 * Pre-allocates every slot upfront so continuous typing/tribulation bursts incur zero array growth.
 */
export class FxPool {
  readonly capacity: number;
  private readonly slots: FxParticle[];
  private cursor = 0;

  constructor(capacity: number = DEFAULT_FX_POOL_CAPACITY) {
    const safeCapacity = Number.isFinite(capacity) ? Math.max(1, Math.floor(capacity)) : 1;
    this.capacity = safeCapacity;
    this.slots = Array.from({ length: safeCapacity }, () => createInactiveParticle());
  }

  /** Activate a free slot, or recycle the oldest slot if the pool is saturated. */
  spawn(options: FxSpawnOptions): boolean {
    if (!Number.isFinite(options.lifetimeSec) || options.lifetimeSec <= 0) {
      return false;
    }

    let target: FxParticle | undefined;
    for (let i = 0; i < this.capacity; i += 1) {
      const idx = (this.cursor + i) % this.capacity;
      const candidate = this.slots[idx];
      if (candidate !== undefined && !candidate.active) {
        target = candidate;
        this.cursor = (idx + 1) % this.capacity;
        break;
      }
    }

    if (target === undefined) {
      let oldest = this.slots[0];
      let oldestRatio = -1;
      for (const slot of this.slots) {
        const ratio = slot.lifetimeSec > 0 ? slot.ageSec / slot.lifetimeSec : 1;
        if (ratio > oldestRatio) {
          oldestRatio = ratio;
          oldest = slot;
        }
      }
      target = oldest;
    }

    if (target === undefined) {
      return false;
    }

    target.active = true;
    target.kind = options.kind;
    target.x = Number.isFinite(options.x) ? options.x : 0;
    target.y = Number.isFinite(options.y) ? options.y : 0;
    target.vx = Number.isFinite(options.vx) ? options.vx : 0;
    target.vy = Number.isFinite(options.vy) ? options.vy : 0;
    target.ageSec = 0;
    target.lifetimeSec = options.lifetimeSec;
    target.size = Number.isFinite(options.size) && options.size > 0 ? options.size : 1;
    target.alpha = 1;
    return true;
  }

  /** Advance active particles in place and deactivate expired ones. */
  step(dtSec: number): void {
    if (!Number.isFinite(dtSec) || dtSec <= 0) {
      return;
    }
    const clampedDt = Math.min(0.25, dtSec);
    for (const p of this.slots) {
      if (!p.active) {
        continue;
      }
      p.ageSec += clampedDt;
      if (p.ageSec >= p.lifetimeSec) {
        p.active = false;
        p.alpha = 0;
        continue;
      }
      p.x += p.vx * clampedDt;
      p.y += p.vy * clampedDt;
      p.alpha = Math.max(0, 1 - p.ageSec / p.lifetimeSec);
    }
  }

  /** Reset all slots to inactive without reallocating storage. */
  clear(): void {
    for (const p of this.slots) {
      p.active = false;
      p.ageSec = 0;
      p.alpha = 0;
    }
    this.cursor = 0;
  }

  activeCount(): number {
    let count = 0;
    for (const p of this.slots) {
      if (p.active) count += 1;
    }
    return count;
  }

  /** Read-only view over the fixed backing array for zero-copy Canvas rendering. */
  entries(): readonly FxParticle[] {
    return this.slots;
  }
}
