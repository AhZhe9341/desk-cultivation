export interface RngStep<T> {
  readonly value: T;
  readonly nextState: number;
}

/** Deterministic mulberry32 step returning a float in [0, 1) and the updated 32-bit state. */
export function nextRandom(rngState: number): RngStep<number> {
  const nextState = (rngState + 0x6d2b79f5) >>> 0;
  let t = Math.imul(nextState ^ (nextState >>> 15), 1 | nextState);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  const value = ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  return { value, nextState };
}

export function randomRange(rngState: number, min: number, max: number): RngStep<number> {
  const step = nextRandom(rngState);
  return {
    value: min + step.value * (max - min),
    nextState: step.nextState,
  };
}

export function randomInt(
  rngState: number,
  minInclusive: number,
  maxInclusive: number,
): RngStep<number> {
  const step = nextRandom(rngState);
  const span = Math.max(1, maxInclusive - minInclusive + 1);
  return {
    value: minInclusive + Math.floor(step.value * span),
    nextState: step.nextState,
  };
}
