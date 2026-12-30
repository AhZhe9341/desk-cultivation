import { describe, expect, it } from "vitest";
import { ARTIFACT_IDS, createInitialState, serializeSaveForExport } from "../../src/core";
import {
  BASE_IDLE_QI_PER_SEC,
  CURRENT_SAVE_SCHEMA_VERSION,
  MAX_OFFLINE_SEC,
  OFFLINE_QI_MULTIPLIER,
} from "../../src/core/constants";
import type { EngineResult, GameState, SaveEnvelopeV1 } from "../../src/core/types";
import {
  DEFAULT_HUD_PREFERENCES,
  getNextDisguiseCyclePatch,
  sanitizeHudPreferences,
} from "../../src/hud/preferences";
import {
  FPS_ACTIVE,
  FPS_HIDDEN,
  FPS_MEDITATING,
  HudRuntime,
  IMPORTANT_SAVE_DEBOUNCE_MS,
  ROUTINE_SAVE_THROTTLE_MS,
} from "../../src/hud/runtime";
import type { SaveEnvelopeCodec } from "../../src/hud/save-adapter";
import {
  CORRUPTED_BACKUP_KEY,
  createMemoryKeyValueStore,
  ManagedSaveRepository,
  PRE_IMPORT_BACKUP_KEY,
  SAVE_ENVELOPE_KEY,
} from "../../src/hud/save-adapter";
import type { AppSnapshot, PanelCommandAck } from "../../src/shared/bridge-contracts";
import { parsePanelCommandAck, parsePanelCommandEnvelope } from "../../src/shared/bridge-contracts";

const START_MS = 1_766_900_000_000;

function makeTestCodec(): SaveEnvelopeCodec {
  return {
    encode(state: GameState, savedAtMs: number): SaveEnvelopeV1 {
      return {
        schemaVersion: CURRENT_SAVE_SCHEMA_VERSION,
        savedAtMs,
        checksum: `chk-${state.stageIndex}-${Math.floor(state.qi)}`,
        state,
      };
    },
    decode(raw: unknown): EngineResult<SaveEnvelopeV1> {
      if (typeof raw !== "object" || raw === null || Array.isArray(raw)) {
        return {
          ok: false,
          error: { code: "SAVE_CORRUPTED", message: "Envelope is not an object" },
        };
      }
      const rec = raw as Record<string, unknown>;
      if (rec.schemaVersion !== 1 || typeof rec.checksum !== "string" || rec.state === undefined) {
        return {
          ok: false,
          error: { code: "SAVE_CORRUPTED", message: "Missing required save fields" },
        };
      }
      if (rec.checksum === "BAD_CHECKSUM") {
        return {
          ok: false,
          error: { code: "SAVE_CORRUPTED", message: "Checksum mismatch" },
        };
      }
      return { ok: true, value: raw as SaveEnvelopeV1 };
    },
  };
}

describe("HudRuntime cold-start, backup recovery, throttling, and panel bridge", () => {
  it("resets batch cursor and applies 4h x0.5 offline catch-up without spawning orbs", async () => {
    let now = START_MS;
    const codec = makeTestCodec();
    const savedState: GameState = {
      ...createInitialState({ nowMs: START_MS, dateKey: "2026-12-28", seed: 11 }),
      stageIndex: 10,
      lastBatchId: 99,
      isMeditating: true,
      nextOrbCountdownSec: 1,
    };
    const store = createMemoryKeyValueStore({
      [SAVE_ENVELOPE_KEY]: codec.encode(savedState, START_MS),
    });

    now = START_MS + 10 * 3600 * 1000;
    const persistence = new ManagedSaveRepository({ store, codec, nowMs: () => now });
    const runtime = new HudRuntime({ persistence, codec, nowMs: () => now, seed: 11 });

    const snap = await runtime.bootstrap();
    expect(snap.lastSaveError).toBeNull();
    expect(snap.game.lastBatchId).toBe(0);
    expect(snap.game.qi).toBeCloseTo(
      MAX_OFFLINE_SEC * BASE_IDLE_QI_PER_SEC * OFFLINE_QI_MULTIPLIER,
      8,
    );
    expect(snap.game.activeOrb).toBeNull();
    expect(snap.preferences).toEqual(DEFAULT_HUD_PREFERENCES);
    expect(runtime.getTargetFps()).toBe(FPS_MEDITATING);

    const events = runtime.onPulseBatch({
      batchId: 1,
      timestampMs: now + 150,
      keys: 2,
      clicks: 0,
      scrolls: 0,
    });
    expect(events.some((e) => e.type === "qiGained")).toBe(true);
    expect(runtime.getSnapshot().game.lastBatchId).toBe(1);
    expect(runtime.getTargetFps()).toBe(FPS_ACTIVE);
  });

  it("backs up corrupted save and boots fresh without crashing", async () => {
    const now = START_MS;
    const codec = makeTestCodec();
    const corruptedPayload = {
      schemaVersion: 1,
      savedAtMs: START_MS,
      checksum: "BAD_CHECKSUM",
      state: {},
    };
    const store = createMemoryKeyValueStore({ [SAVE_ENVELOPE_KEY]: corruptedPayload });
    const persistence = new ManagedSaveRepository({ store, codec, nowMs: () => now });
    const runtime = new HudRuntime({ persistence, codec, nowMs: () => now, seed: 22 });

    const snap = await runtime.bootstrap();
    expect(snap.game.stageIndex).toBe(0);
    expect(snap.game.qi).toBe(0);
    expect(snap.lastSaveError).toContain(CORRUPTED_BACKUP_KEY);

    const backedUp = store.snapshot()[CORRUPTED_BACKUP_KEY] as
      | { readonly raw: unknown }
      | undefined;
    expect(backedUp?.raw).toEqual(corruptedPayload);
  });

  it("throttles routine saves to >= 15s and debounces important actions to <= 1s", async () => {
    let now = START_MS;
    const codec = makeTestCodec();
    const store = createMemoryKeyValueStore();
    const persistence = new ManagedSaveRepository({ store, codec, nowMs: () => now });
    const runtime = new HudRuntime({ persistence, codec, nowMs: () => now, seed: 33 });
    await runtime.bootstrap();

    expect(store.saveCount()).toBe(0);

    now += 1000;
    runtime.onPulseBatch({ batchId: 1, timestampMs: now, keys: 3, clicks: 0, scrolls: 0 });
    expect(await runtime.maybeFlushSave(now)).toBe(false);
    expect(store.saveCount()).toBe(0);

    now = START_MS + ROUTINE_SAVE_THROTTLE_MS;
    expect(await runtime.maybeFlushSave(now)).toBe(true);
    expect(store.saveCount()).toBe(1);

    now += 500;
    const ack = await runtime.handlePanelCommand({
      requestId: "req-equip",
      command: {
        type: "ENGINE_ACTION",
        action: { type: "EQUIP_ARTIFACT", slot: "sword", artifactId: ARTIFACT_IDS.bambooSword },
      },
    });
    expect(ack.ok).toBe(true);
    expect(await runtime.maybeFlushSave(now + 200)).toBe(false);
    expect(await runtime.maybeFlushSave(now + IMPORTANT_SAVE_DEBOUNCE_MS)).toBe(true);
    expect(store.saveCount()).toBe(2);
  });

  it("gates panel snapshots when closed and acks panel commands", async () => {
    let now = START_MS;
    const codec = makeTestCodec();
    const store = createMemoryKeyValueStore();
    const persistence = new ManagedSaveRepository({ store, codec, nowMs: () => now });
    const emittedSnapshots: AppSnapshot[] = [];
    const emittedAcks: PanelCommandAck[] = [];

    const runtime = new HudRuntime({
      persistence,
      codec,
      nowMs: () => now,
      seed: 44,
      callbacks: {
        onEmitSnapshotToPanel: (snap) => emittedSnapshots.push(snap),
        onEmitAckToPanel: (ack) => emittedAcks.push(ack),
      },
    });
    await runtime.bootstrap();

    now += 200;
    runtime.onPulseBatch({ batchId: 1, timestampMs: now, keys: 4, clicks: 0, scrolls: 0 });
    expect(emittedSnapshots).toHaveLength(0);

    const reqAck = await runtime.handlePanelCommand({
      requestId: "req-1",
      command: { type: "REQUEST_SNAPSHOT" },
    });
    expect(reqAck.ok).toBe(true);
    expect(emittedSnapshots).toHaveLength(1);
    expect(emittedSnapshots[0]?.game.dailyMerit.keys).toBe(4);

    const prefAck = await runtime.handlePanelCommand({
      requestId: "req-2",
      command: {
        type: "UPDATE_PREFERENCES",
        patch: { opacity: 0.1, volume: 2, isMuted: false, isDisguised: true },
      },
    });
    expect(prefAck.ok).toBe(true);
    expect(runtime.getSnapshot().preferences.opacity).toBe(0.35);
    expect(runtime.getSnapshot().preferences.volume).toBe(1);
    expect(runtime.getSnapshot().preferences.isMuted).toBe(false);
    expect(runtime.getSnapshot().preferences.isDisguised).toBe(true);

    const badAck = await runtime.handlePanelCommand({
      requestId: "req-3",
      command: {
        type: "ENGINE_ACTION",
        action: { type: "REINCARNATE" },
      },
    });
    expect(badAck.ok).toBe(false);
    expect(badAck.error?.code).toBe("INVALID_ACTION");

    // Closing panel stops snapshot pushes (0 Hz while hidden).
    const beforeCloseCount = emittedSnapshots.length;
    runtime.setPanelOpen(false);
    now += 200;
    runtime.onPulseBatch({ batchId: 2, timestampMs: now, keys: 2, clicks: 0, scrolls: 0 });
    expect(emittedSnapshots).toHaveLength(beforeCloseCount);

    // Fullscreen auto-hide also drops FPS to 0 (used to silence Web Audio too).
    runtime.onOverlayVisibilityChanged({
      visible: false,
      bossHidden: false,
      fullscreenHidden: true,
    });
    expect(runtime.getTargetFps()).toBe(FPS_HIDDEN);

    runtime.onOverlayVisibilityChanged({
      visible: false,
      bossHidden: true,
      fullscreenHidden: false,
    });
    expect(runtime.getTargetFps()).toBe(FPS_HIDDEN);

    const badImport = await runtime.handlePanelCommand({
      requestId: "req-import-bad",
      command: { type: "IMPORT_SAVE_JSON", rawJson: "{broken" },
    });
    expect(badImport.ok).toBe(false);
    expect(badImport.error?.code).toBe("SAVE_CORRUPTED");

    const importedState: GameState = {
      ...createInitialState({ nowMs: START_MS, dateKey: "2026-12-29", seed: 99 }),
      stageIndex: 5,
      qi: 777,
      lastBatchId: 42,
    };
    const validImport = await runtime.handlePanelCommand({
      requestId: "req-import-ok",
      command: {
        type: "IMPORT_SAVE_JSON",
        rawJson: serializeSaveForExport(importedState, START_MS),
      },
    });
    expect(validImport.ok).toBe(true);
    expect(runtime.getSnapshot().game.stageIndex).toBe(5);
    expect(runtime.getSnapshot().game.qi).toBe(777);
    expect(runtime.getSnapshot().game.lastBatchId).toBe(0);
    expect(store.snapshot()[PRE_IMPORT_BACKUP_KEY]).toBeDefined();

    const resetAck = await runtime.handlePanelCommand({
      requestId: "req-4",
      command: { type: "RESET_SAVE_DATA" },
    });
    expect(resetAck.ok).toBe(true);
    expect(runtime.getSnapshot().game.qi).toBe(0);
    expect(emittedAcks).toHaveLength(6);
  });

  it("boots cleanly when optional seed is omitted under exactOptionalPropertyTypes", async () => {
    const codec = makeTestCodec();
    const store = createMemoryKeyValueStore();
    const persistence = new ManagedSaveRepository({ store, codec, nowMs: () => START_MS });
    const runtime = new HudRuntime({ persistence, codec, nowMs: () => START_MS });

    const snap = await runtime.bootstrap();
    expect(snap.game.stageIndex).toBe(0);
    expect(snap.game.qi).toBe(0);
    expect(snap.lastSaveError).toBeNull();
  });

  it("validates bridge command/ack envelopes and sanitizes untrusted preferences", () => {
    expect(
      parsePanelCommandEnvelope({
        requestId: "r1",
        command: {
          type: "ENGINE_ACTION",
          action: { type: "EQUIP_ARTIFACT", slot: "sword", artifactId: "bamboo_sword" },
        },
      }),
    ).not.toBeNull();
    expect(
      parsePanelCommandEnvelope({ requestId: "", command: { type: "REQUEST_SNAPSHOT" } }),
    ).toBeNull();
    expect(
      parsePanelCommandEnvelope({
        requestId: "r2",
        command: {
          type: "ENGINE_ACTION",
          action: { type: "EQUIP_ARTIFACT", slot: "bad", artifactId: "x" },
        },
      }),
    ).toBeNull();

    expect(parsePanelCommandAck({ requestId: "r1", ok: true })).toEqual({
      requestId: "r1",
      ok: true,
    });
    expect(parsePanelCommandAck({ requestId: "r1", ok: "yes" })).toBeNull();

    expect(
      sanitizeHudPreferences({
        opacity: 0.2,
        volume: -1,
        bossShortcut: "  ",
        disguiseSkin: "ide",
        sfxKeyEventsOnly: true,
      }),
    ).toEqual({
      ...DEFAULT_HUD_PREFERENCES,
      opacity: 0.35,
      volume: 0,
      disguiseSkin: "ide",
      sfxKeyEventsOnly: true,
    });

    expect(sanitizeHudPreferences({ disguiseSkin: "invalid_skin" })).toEqual(
      DEFAULT_HUD_PREFERENCES,
    );
    expect(sanitizeHudPreferences({ hudPosition: { x: -420, y: 180 } }).hudPosition).toEqual({
      x: -420,
      y: 180,
    });
    expect(sanitizeHudPreferences({ hudPosition: { x: 1.2, y: 0 } })).toEqual(
      DEFAULT_HUD_PREFERENCES,
    );

    expect(getNextDisguiseCyclePatch(DEFAULT_HUD_PREFERENCES)).toEqual({
      isDisguised: true,
      disguiseSkin: "monitor",
    });
    expect(
      getNextDisguiseCyclePatch({
        ...DEFAULT_HUD_PREFERENCES,
        isDisguised: true,
        disguiseSkin: "monitor",
      }),
    ).toEqual({ isDisguised: true, disguiseSkin: "ide" });
    expect(
      getNextDisguiseCyclePatch({
        ...DEFAULT_HUD_PREFERENCES,
        isDisguised: true,
        disguiseSkin: "ide",
      }),
    ).toEqual({ isDisguised: true, disguiseSkin: "terminal" });
    expect(
      getNextDisguiseCyclePatch({
        ...DEFAULT_HUD_PREFERENCES,
        isDisguised: true,
        disguiseSkin: "terminal",
      }),
    ).toEqual({ isDisguised: false, disguiseSkin: "monitor" });
  });
});
