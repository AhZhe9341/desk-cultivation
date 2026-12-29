export const WOODFISH_MIN_INTERVAL_MS = 280;

export interface AudioParamLike {
  setValueAtTime(value: number, startTime: number): void;
  exponentialRampToValueAtTime(value: number, endTime: number): void;
}

export interface OscillatorNodeLike {
  type: OscillatorType;
  frequency: AudioParamLike;
  connect(destination: GainNodeLike): void;
  start(when?: number): void;
  stop(when?: number): void;
}

export interface GainNodeLike {
  gain: AudioParamLike;
  connect(destination: unknown): void;
}

export interface AudioContextLike {
  readonly currentTime: number;
  readonly state: string;
  readonly destination: unknown;
  createOscillator(): OscillatorNodeLike;
  createGain(): GainNodeLike;
  resume(): Promise<void>;
  suspend(): Promise<void>;
  close(): Promise<void>;
}

export type AudioContextFactory = () => AudioContextLike | null;

/** Adapt a native Web Audio `AudioContext` to `AudioContextLike` without unsafe casts. */
export function wrapBrowserAudioContext(raw: AudioContext): AudioContextLike {
  const gainNodes = new WeakMap<GainNodeLike, GainNode>();
  return {
    get currentTime() {
      return raw.currentTime;
    },
    get state() {
      return raw.state;
    },
    get destination() {
      return raw.destination;
    },
    createOscillator(): OscillatorNodeLike {
      const osc = raw.createOscillator();
      return {
        get type() {
          return osc.type;
        },
        set type(value: OscillatorType) {
          osc.type = value;
        },
        frequency: osc.frequency,
        connect(destination: GainNodeLike) {
          const nativeGain = gainNodes.get(destination);
          if (nativeGain !== undefined) {
            osc.connect(nativeGain);
          }
        },
        start(when?: number) {
          if (when === undefined) {
            osc.start();
          } else {
            osc.start(when);
          }
        },
        stop(when?: number) {
          if (when === undefined) {
            osc.stop();
          } else {
            osc.stop(when);
          }
        },
      };
    },
    createGain(): GainNodeLike {
      const gain = raw.createGain();
      const wrapper: GainNodeLike = {
        gain: gain.gain,
        connect(destination: unknown) {
          if (destination === raw.destination) {
            gain.connect(raw.destination);
          }
        },
      };
      gainNodes.set(wrapper, gain);
      return wrapper;
    },
    resume: () => raw.resume(),
    suspend: () => raw.suspend(),
    close: () => raw.close(),
  };
}

function defaultAudioContextFactory(): AudioContextLike | null {
  if (typeof globalThis === "undefined" || typeof globalThis.AudioContext !== "function") {
    return null;
  }
  try {
    return wrapBrowserAudioContext(new globalThis.AudioContext());
  } catch {
    return null;
  }
}

/**
 * Zero-asset synthesized SFX engine with a single lazily created `AudioContext`.
 * Starts muted by default and respects browser Autoplay rules by resuming only on user unmute.
 */
export class SfxController {
  private readonly createContext: AudioContextFactory;
  private ctx: AudioContextLike | null = null;
  private isMuted = true;
  private keyEventsOnly = false;
  private isHidden = false;
  private volume = 0.15;
  private lastWoodfishMs = -WOODFISH_MIN_INTERVAL_MS;

  constructor(createContext: AudioContextFactory = defaultAudioContextFactory) {
    this.createContext = createContext;
  }

  get muted(): boolean {
    return this.isMuted;
  }

  get isKeyEventsOnly(): boolean {
    return this.keyEventsOnly;
  }

  setKeyEventsOnly(enabled: boolean): void {
    this.keyEventsOnly = enabled;
  }

  setVolume(volume: number): void {
    if (!Number.isFinite(volume)) {
      return;
    }
    this.volume = Math.min(1, Math.max(0, volume));
  }

  /** Update mute flag; only creates/resumes AudioContext when user explicitly unmutes. */
  setMuted(muted: boolean): void {
    this.isMuted = muted;
    if (muted) {
      this.suspendIfRunning();
      return;
    }
    if (!this.isHidden) {
      const ctx = this.ensureContext();
      if (ctx !== null && ctx.state === "suspended") {
        void ctx.resume().catch(() => undefined);
      }
    }
  }

  /** Immediately silence audio when hidden by Boss Key or fullscreen auto-hide. */
  setHidden(hidden: boolean): void {
    this.isHidden = hidden;
    if (hidden) {
      this.suspendIfRunning();
    } else if (!this.isMuted && this.ctx !== null && this.ctx.state === "suspended") {
      void this.ctx.resume().catch(() => undefined);
    }
  }

  /** Soft wooden-fish pulse on keystroke bursts, rate-limited so typing never sounds busy. */
  playWoodfish(nowMs: number): boolean {
    if (this.keyEventsOnly || !this.canAudiblyPlay()) {
      return false;
    }
    if (nowMs - this.lastWoodfishMs < WOODFISH_MIN_INTERVAL_MS) {
      return false;
    }
    const ctx = this.ensureReadyContext();
    if (ctx === null) {
      return false;
    }
    this.lastWoodfishMs = nowMs;
    const t = ctx.currentTime;
    const peak = Math.max(0.002, this.volume * 0.18);

    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = "triangle";
    osc.frequency.setValueAtTime(340, t);
    osc.frequency.exponentialRampToValueAtTime(145, t + 0.045);

    gain.gain.setValueAtTime(peak, t);
    gain.gain.exponentialRampToValueAtTime(0.0008, t + 0.05);

    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(t);
    osc.stop(t + 0.055);
    return true;
  }

  /** Clear jade bell chime for realm breakthroughs, orb pickups, and reincarnation. */
  playChime(): boolean {
    if (!this.canAudiblyPlay()) {
      return false;
    }
    const ctx = this.ensureReadyContext();
    if (ctx === null) {
      return false;
    }
    const t = ctx.currentTime;
    const peak = Math.max(0.003, this.volume * 0.24);

    for (const freq of [784, 1176]) {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = "sine";
      osc.frequency.setValueAtTime(freq, t);
      gain.gain.setValueAtTime(freq === 784 ? peak : peak * 0.45, t);
      gain.gain.exponentialRampToValueAtTime(0.0008, t + 0.28);

      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(t);
      osc.stop(t + 0.3);
    }
    return true;
  }

  /** Muted low rumble for tribulation lightning strikes. */
  playThunder(): boolean {
    if (!this.canAudiblyPlay()) {
      return false;
    }
    const ctx = this.ensureReadyContext();
    if (ctx === null) {
      return false;
    }
    const t = ctx.currentTime;
    const peak = Math.max(0.003, this.volume * 0.26);

    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = "sawtooth";
    osc.frequency.setValueAtTime(118, t);
    osc.frequency.exponentialRampToValueAtTime(48, t + 0.19);

    gain.gain.setValueAtTime(peak, t);
    gain.gain.exponentialRampToValueAtTime(0.0008, t + 0.2);

    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(t);
    osc.stop(t + 0.21);
    return true;
  }

  dispose(): void {
    if (this.ctx !== null) {
      const ref = this.ctx;
      this.ctx = null;
      void ref.close().catch(() => undefined);
    }
  }

  private canAudiblyPlay(): boolean {
    return !this.isMuted && !this.isHidden && this.volume > 0;
  }

  private ensureContext(): AudioContextLike | null {
    if (this.ctx === null) {
      this.ctx = this.createContext();
    }
    return this.ctx;
  }

  private ensureReadyContext(): AudioContextLike | null {
    const ctx = this.ensureContext();
    if (ctx === null) {
      return null;
    }
    if (ctx.state === "suspended") {
      void ctx.resume().catch(() => undefined);
    }
    return ctx;
  }

  private suspendIfRunning(): void {
    if (this.ctx !== null && this.ctx.state !== "suspended") {
      void this.ctx.suspend().catch(() => undefined);
    }
  }
}
