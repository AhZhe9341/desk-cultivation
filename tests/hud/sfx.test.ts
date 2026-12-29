import { describe, expect, it } from "vitest";
import type { AudioContextLike, GainNodeLike, OscillatorNodeLike } from "../../src/hud/sfx";
import {
  SfxController,
  WOODFISH_MIN_INTERVAL_MS,
  wrapBrowserAudioContext,
} from "../../src/hud/sfx";

function createFakeAudioEnv() {
  let createdCount = 0;
  let resumeCount = 0;
  let suspendCount = 0;
  let oscillatorStarts = 0;
  let state = "running";

  const makeParam = () => ({
    setValueAtTime: () => undefined,
    exponentialRampToValueAtTime: () => undefined,
  });

  const factory = (): AudioContextLike => {
    createdCount += 1;
    return {
      currentTime: 1,
      get state() {
        return state;
      },
      destination: {},
      createOscillator: (): OscillatorNodeLike => ({
        type: "sine",
        frequency: makeParam(),
        connect: () => undefined,
        start: () => {
          oscillatorStarts += 1;
        },
        stop: () => undefined,
      }),
      createGain: (): GainNodeLike => ({
        gain: makeParam(),
        connect: () => undefined,
      }),
      resume: async () => {
        resumeCount += 1;
        state = "running";
      },
      suspend: async () => {
        suspendCount += 1;
        state = "suspended";
      },
      close: async () => {
        state = "closed";
      },
    };
  };

  return {
    factory,
    stats: () => ({ createdCount, resumeCount, suspendCount, oscillatorStarts, state }),
  };
}

describe("SfxController muted-by-default Web Audio synthesis", () => {
  it("never creates an AudioContext while muted by default", () => {
    const env = createFakeAudioEnv();
    const sfx = new SfxController(env.factory);

    expect(sfx.muted).toBe(true);
    expect(sfx.playWoodfish(1000)).toBe(false);
    expect(sfx.playChime()).toBe(false);
    expect(sfx.playThunder()).toBe(false);
    expect(env.stats().createdCount).toBe(0);
  });

  it("synthesizes rate-limited woodfish, chime, and thunder after user unmutes", () => {
    const env = createFakeAudioEnv();
    const sfx = new SfxController(env.factory);

    sfx.setVolume(0.2);
    sfx.setMuted(false);
    expect(env.stats().createdCount).toBe(1);

    expect(sfx.playWoodfish(1000)).toBe(true);
    expect(sfx.playWoodfish(1000 + WOODFISH_MIN_INTERVAL_MS - 10)).toBe(false);
    expect(sfx.playWoodfish(1000 + WOODFISH_MIN_INTERVAL_MS)).toBe(true);
    expect(sfx.playChime()).toBe(true);
    expect(sfx.playThunder()).toBe(true);
    // 2 woodfish + 2 harmonic chime oscillators + 1 thunder = 5 starts
    expect(env.stats().oscillatorStarts).toBe(5);
    expect(env.stats().createdCount).toBe(1);
  });

  it("suspends immediately on boss hide or re-mute and resumes when restored", () => {
    const env = createFakeAudioEnv();
    const sfx = new SfxController(env.factory);

    sfx.setMuted(false);
    sfx.setHidden(true);
    expect(env.stats().suspendCount).toBe(1);
    expect(sfx.playChime()).toBe(false);

    sfx.setHidden(false);
    expect(env.stats().resumeCount).toBe(1);
    expect(sfx.playChime()).toBe(true);

    sfx.setMuted(true);
    expect(env.stats().suspendCount).toBe(2);
    sfx.dispose();
  });

  it("silences routine woodfish while preserving chime and thunder in key-events-only mode", () => {
    const env = createFakeAudioEnv();
    const sfx = new SfxController(env.factory);

    sfx.setMuted(false);
    sfx.setKeyEventsOnly(true);
    expect(sfx.isKeyEventsOnly).toBe(true);
    expect(sfx.playWoodfish(1000)).toBe(false);
    expect(sfx.playChime()).toBe(true);
    expect(sfx.playThunder()).toBe(true);
    expect(env.stats().oscillatorStarts).toBe(3);

    sfx.setKeyEventsOnly(false);
    expect(sfx.playWoodfish(2000)).toBe(true);
    expect(env.stats().oscillatorStarts).toBe(4);
  });

  it("adapts a native browser AudioContext through wrapBrowserAudioContext cleanly", () => {
    const connectedTargets: unknown[] = [];
    const destination = { id: "dest" };
    const nativeGain = {
      gain: {
        setValueAtTime: () => undefined,
        exponentialRampToValueAtTime: () => undefined,
      },
      connect: (target: unknown) => {
        connectedTargets.push(target);
      },
    };
    const nativeOsc = {
      type: "sine" as OscillatorType,
      frequency: {
        setValueAtTime: () => undefined,
        exponentialRampToValueAtTime: () => undefined,
      },
      connect: (target: unknown) => {
        connectedTargets.push(target);
      },
      start: () => undefined,
      stop: () => undefined,
    };
    const fakeNative = {
      currentTime: 2.5,
      state: "running",
      destination,
      createOscillator: () => nativeOsc,
      createGain: () => nativeGain,
      resume: async () => undefined,
      suspend: async () => undefined,
      close: async () => undefined,
    } as unknown as AudioContext;

    const sfx = new SfxController(() => wrapBrowserAudioContext(fakeNative));
    sfx.setMuted(false);
    expect(sfx.playWoodfish(2000)).toBe(true);
    expect(connectedTargets).toEqual([nativeGain, destination]);
  });
});
