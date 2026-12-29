import {
  applyPulseBatch,
  createInitialState,
  dispatchAction,
  parseImportedSaveJson,
  resetBatchCursor,
  tick,
} from "../core";
import type { EngineEvent, GameState } from "../core/types";
import type {
  AppSnapshot,
  HudPreferences,
  PanelCommandAck,
  PanelCommandEnvelope,
} from "../shared/bridge-contracts";
import type { ListenerStatus, OverlayVisibility } from "../shared/ipc-contracts";
import { parseCounterBatch } from "../shared/ipc-contracts";
import { DEFAULT_HUD_PREFERENCES, mergeHudPreferences } from "./preferences";
import type { HudPersistence, SaveEnvelopeCodec } from "./save-adapter";

export const IMPORTANT_SAVE_DEBOUNCE_MS = 800;
export const ROUTINE_SAVE_THROTTLE_MS = 15_000;

export const FPS_ACTIVE = 30;
export const FPS_MEDITATING = 10;
export const FPS_HIDDEN = 0;

export type TargetFps = typeof FPS_ACTIVE | typeof FPS_MEDITATING | typeof FPS_HIDDEN;

export interface HudRuntimeCallbacks {
  readonly onLocalStateChange?: (snapshot: AppSnapshot, events: readonly EngineEvent[]) => void;
  readonly onEmitSnapshotToPanel?: (snapshot: AppSnapshot) => void;
  readonly onEmitAckToPanel?: (ack: PanelCommandAck) => void;
}

export interface HudRuntimeOptions {
  readonly persistence: HudPersistence;
  readonly codec: SaveEnvelopeCodec;
  readonly nowMs: () => number;
  readonly dateKeyForMs?: (ms: number) => string;
  readonly initialListenerStatus?: ListenerStatus;
  readonly seed?: number;
  readonly callbacks?: HudRuntimeCallbacks;
}

const DEFAULT_LISTENER_STATUS: ListenerStatus = {
  state: "DEGRADED",
  platform: "unknown",
  reason: "waiting for input-pulse status",
};

function defaultDateKeyForMs(ms: number): string {
  const date = new Date(ms);
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, "0");
  const d = String(date.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

function hasImportantEvent(events: readonly EngineEvent[]): boolean {
  return events.some(
    (ev) =>
      ev.type === "tribulationStarted" ||
      ev.type === "tribulationResolved" ||
      ev.type === "reincarnated",
  );
}

/**
 * Single Source of Truth (SSOT) runtime controller hosted exclusively inside `float-hud`.
 * Owns `GameState`, `HudPreferences`, throttled persistence, offline catch-up, and panel IPC.
 */
export class HudRuntime {
  private readonly persistence: HudPersistence;
  private readonly codec: SaveEnvelopeCodec;
  private readonly nowMs: () => number;
  private readonly dateKeyForMs: (ms: number) => string;
  private readonly seed: number | undefined;
  private readonly callbacks: HudRuntimeCallbacks;

  private game: GameState;
  private preferences: HudPreferences = DEFAULT_HUD_PREFERENCES;
  private listenerStatus: ListenerStatus;
  private visibility: OverlayVisibility = {
    visible: true,
    bossHidden: false,
    fullscreenHidden: false,
  };
  private revision = 1;
  private isPanelOpen = false;
  private lastSaveError: string | null = null;

  private dirtyLevel: "none" | "routine" | "important" = "none";
  private dirtySinceMs: number | null = null;
  private lastSavedMs: number;
  private saveInFlight: Promise<void> | null = null;

  constructor(options: HudRuntimeOptions) {
    this.persistence = options.persistence;
    this.codec = options.codec;
    this.nowMs = options.nowMs;
    this.dateKeyForMs = options.dateKeyForMs ?? defaultDateKeyForMs;
    this.seed = options.seed;
    this.callbacks = options.callbacks ?? {};
    this.listenerStatus = options.initialListenerStatus ?? DEFAULT_LISTENER_STATUS;

    const bootMs = this.nowMs();
    this.lastSavedMs = bootMs;
    this.game = this.createFreshState(bootMs, this.dateKeyForMs(bootMs));
  }

  /**
   * Cold-start boot sequence:
   * 1. Load preferences and save envelope.
   * 2. On `SAVE_CORRUPTED`, boot fresh (backup already persisted by `ManagedSaveRepository`).
   * 3. Reset `lastBatchId` cursor for fresh Rust `input-pulse` numbering.
   * 4. Apply offline catch-up (`4h` cap, `0.5x` rate, no offline orb spawn).
   */
  async bootstrap(): Promise<AppSnapshot> {
    const bootMs = this.nowMs();
    const dateKey = this.dateKeyForMs(bootMs);
    this.preferences = await this.persistence.loadPreferences();

    const loaded = await this.persistence.load();
    if (!loaded.ok) {
      this.lastSaveError =
        loaded.error.code === "SAVE_CORRUPTED"
          ? "检测到损坏存档，已保留备份至 save_corrupted_backup 并以新档启动。"
          : loaded.error.message;
      this.game = this.createFreshState(bootMs, dateKey);
      this.markDirty("important", bootMs);
    } else if (loaded.value !== null) {
      this.lastSaveError = null;
      const envelope = loaded.value;
      const resetState = resetBatchCursor(envelope.state);
      const anchorState: GameState =
        envelope.savedAtMs > resetState.lastTickMs
          ? { ...resetState, lastTickMs: envelope.savedAtMs }
          : resetState;
      const caughtUp = tick(anchorState, bootMs, dateKey, { isOffline: true });
      this.game = caughtUp.state;
      this.lastSavedMs = bootMs;
      if (caughtUp.events.length > 0 || anchorState.lastTickMs < bootMs) {
        this.markDirty("routine", bootMs);
      }
    } else {
      this.lastSaveError = null;
      this.game = this.createFreshState(bootMs, dateKey);
      this.lastSavedMs = bootMs;
    }

    return this.commitChange([], false);
  }

  getSnapshot(): AppSnapshot {
    return {
      revision: this.revision,
      game: this.game,
      listenerStatus: this.listenerStatus,
      preferences: this.preferences,
      isBossHidden: this.visibility.bossHidden,
      lastSaveError: this.lastSaveError,
    };
  }

  /** Compute target Canvas render FPS per `SPEC-float-hud.md` (30 / 10 / 0 fps). */
  getTargetFps(): TargetFps {
    if (!this.visibility.visible) {
      return FPS_HIDDEN;
    }
    if (this.game.isMeditating && this.game.tribulation === null && this.game.activeOrb === null) {
      return FPS_MEDITATING;
    }
    return FPS_ACTIVE;
  }

  setPanelOpen(open: boolean): void {
    const changed = this.isPanelOpen !== open;
    this.isPanelOpen = open;
    if (open && changed) {
      this.callbacks.onEmitSnapshotToPanel?.(this.getSnapshot());
    }
  }

  onListenerStatusChanged(status: ListenerStatus): void {
    this.listenerStatus = status;
    this.commitChange([], true);
  }

  onOverlayVisibilityChanged(next: OverlayVisibility): void {
    this.visibility = next;
    if (!next.visible) {
      this.isPanelOpen = false;
    }
    this.commitChange([], true);
  }

  /** Consume a read-only `input-pulse://batch` payload. */
  onPulseBatch(rawBatch: unknown): readonly EngineEvent[] {
    const parsed = parseCounterBatch(rawBatch);
    if (!parsed.ok) {
      return [];
    }
    const now = parsed.value.timestampMs;
    const result = applyPulseBatch(this.game, parsed.value, this.dateKeyForMs(now));
    if (!result.ok) {
      return [];
    }

    this.game = result.value.state;
    const level = hasImportantEvent(result.value.events) ? "important" : "routine";
    this.markDirty(level, this.nowMs());
    this.commitChange(result.value.events, true);
    void this.maybeFlushSave(this.nowMs());
    return result.value.events;
  }

  /** Periodic 1Hz host tick for meditation, tribulation strikes, cooldowns, and save flushing. */
  onTick(nowOverrideMs?: number): readonly EngineEvent[] {
    const now = nowOverrideMs ?? this.nowMs();
    const stepped = tick(this.game, now, this.dateKeyForMs(now));
    const stateChanged = stepped.state !== this.game;
    this.game = stepped.state;

    if (stepped.events.length > 0) {
      const level = hasImportantEvent(stepped.events) ? "important" : "routine";
      this.markDirty(level, now);
    }
    if (stateChanged || stepped.events.length > 0) {
      this.commitChange(stepped.events, true);
    }

    void this.maybeFlushSave(now);
    return stepped.events;
  }

  /** Execute a `panel://command` from `cave-panel` and emit a deterministic `PanelCommandAck`. */
  async handlePanelCommand(envelope: PanelCommandEnvelope): Promise<PanelCommandAck> {
    const { requestId, command } = envelope;
    const now = this.nowMs();

    switch (command.type) {
      case "REQUEST_SNAPSHOT": {
        this.isPanelOpen = true;
        this.callbacks.onEmitSnapshotToPanel?.(this.getSnapshot());
        const ack: PanelCommandAck = { requestId, ok: true };
        this.callbacks.onEmitAckToPanel?.(ack);
        return ack;
      }

      case "UPDATE_PREFERENCES": {
        this.preferences = mergeHudPreferences(this.preferences, command.patch);
        const saved = await this.persistence.savePreferences(this.preferences);
        if (!saved.ok) {
          this.lastSaveError = saved.error.message;
        }
        this.commitChange([], true);
        const ack: PanelCommandAck = saved.ok
          ? { requestId, ok: true }
          : { requestId, ok: false, error: saved.error };
        this.callbacks.onEmitAckToPanel?.(ack);
        return ack;
      }

      case "IMPORT_SAVE_JSON": {
        const parsed = parseImportedSaveJson(command.rawJson);
        if (!parsed.ok) {
          const ack: PanelCommandAck = { requestId, ok: false, error: parsed.error };
          this.callbacks.onEmitAckToPanel?.(ack);
          return ack;
        }
        const prevEnvelope = this.codec.encode(this.game, now);
        await this.persistence.backupBeforeImport?.(prevEnvelope);
        this.game = resetBatchCursor(parsed.value.state);
        this.lastSaveError = null;
        this.markDirty("important", now);
        await this.flushSave();
        this.commitChange([], true);
        const ack: PanelCommandAck = { requestId, ok: true };
        this.callbacks.onEmitAckToPanel?.(ack);
        return ack;
      }

      case "RESET_SAVE_DATA": {
        this.game = this.createFreshState(now, this.dateKeyForMs(now));
        this.lastSaveError = null;
        this.markDirty("important", now);
        await this.flushSave();
        this.commitChange([], true);
        const ack: PanelCommandAck = { requestId, ok: true };
        this.callbacks.onEmitAckToPanel?.(ack);
        return ack;
      }

      case "ENGINE_ACTION": {
        const result = dispatchAction(this.game, command.action);
        if (!result.ok) {
          const ack: PanelCommandAck = { requestId, ok: false, error: result.error };
          this.callbacks.onEmitAckToPanel?.(ack);
          return ack;
        }
        this.game = result.value.state;
        this.markDirty("important", now);
        this.commitChange(result.value.events, true);
        const ack: PanelCommandAck = { requestId, ok: true };
        this.callbacks.onEmitAckToPanel?.(ack);
        return ack;
      }
    }
  }

  /** Flush pending state to disk if debounce/throttle window has elapsed. */
  async maybeFlushSave(nowOverrideMs?: number): Promise<boolean> {
    if (this.dirtyLevel === "none" || this.dirtySinceMs === null) {
      return false;
    }
    const now = nowOverrideMs ?? this.nowMs();
    const shouldFlush =
      this.dirtyLevel === "important"
        ? now - this.dirtySinceMs >= IMPORTANT_SAVE_DEBOUNCE_MS
        : now - this.lastSavedMs >= ROUTINE_SAVE_THROTTLE_MS;

    if (!shouldFlush) {
      return false;
    }
    await this.flushSave();
    return true;
  }

  /** Immediately persist the latest `GameState` (used on shutdown or reset). */
  async flushSave(): Promise<void> {
    if (this.saveInFlight !== null) {
      await this.saveInFlight;
    }
    const writeTask = (async () => {
      const now = this.nowMs();
      const envelope = this.codec.encode(this.game, now);
      const res = await this.persistence.save(envelope);
      if (res.ok) {
        this.dirtyLevel = "none";
        this.dirtySinceMs = null;
        this.lastSavedMs = now;
      } else {
        this.lastSaveError = res.error.message;
      }
    })();

    this.saveInFlight = writeTask;
    try {
      await writeTask;
    } finally {
      if (this.saveInFlight === writeTask) {
        this.saveInFlight = null;
      }
    }
  }

  private createFreshState(nowMs: number, dateKey: string): GameState {
    return this.seed !== undefined
      ? createInitialState({ nowMs, dateKey, seed: this.seed })
      : createInitialState({ nowMs, dateKey });
  }

  private markDirty(level: "routine" | "important", now: number): void {
    if (this.dirtyLevel === "none") {
      this.dirtyLevel = level;
      this.dirtySinceMs = now;
      return;
    }
    if (level === "important" && this.dirtyLevel !== "important") {
      this.dirtyLevel = "important";
      this.dirtySinceMs = now;
    }
  }

  private commitChange(events: readonly EngineEvent[], emitToPanelIfOpen: boolean): AppSnapshot {
    this.revision += 1;
    const snapshot = this.getSnapshot();
    this.callbacks.onLocalStateChange?.(snapshot, events);
    if (emitToPanelIfOpen && this.isPanelOpen) {
      this.callbacks.onEmitSnapshotToPanel?.(snapshot);
    }
    return snapshot;
  }
}
