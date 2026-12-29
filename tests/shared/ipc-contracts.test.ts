import { describe, expect, it } from "vitest";
import { applyPulseBatch, createInitialState } from "../../src/core";
import {
  CMD_GET_LISTENER_STATUS,
  CMD_OPEN_RELEASE_URL,
  CMD_RESTORE_HUD_POSITION,
  CMD_UPDATE_BOSS_SHORTCUT,
  EVENT_INPUT_PULSE_BATCH,
  EVENT_OVERLAY_CYCLE_DISGUISE,
  EVENT_OVERLAY_PANEL_VISIBILITY,
  EVENT_OVERLAY_POSITION_CHANGED,
  EVENT_OVERLAY_REQUEST_QUIT,
  EVENT_OVERLAY_VISIBILITY,
  parseCounterBatch,
  parseHudPositionPayload,
  parseListenerStatus,
  parseOverlayVisibility,
  parsePanelVisibility,
} from "../../src/shared/ipc-contracts";

describe("ipc-contracts CounterBatch", () => {
  it("parses valid Rust camelCase payloads, strips forbidden fields, and feeds core engine", () => {
    const rawFromIpc = {
      batchId: 1,
      timestampMs: 1_766_560_001_000,
      keys: 4,
      clicks: 2,
      scrolls: 1,
      keyCode: "KeyA",
      windowTitle: "Secret Doc",
    };

    const parsed = parseCounterBatch(rawFromIpc);
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;

    expect(parsed.value).toEqual({
      batchId: 1,
      timestampMs: 1_766_560_001_000,
      keys: 4,
      clicks: 2,
      scrolls: 1,
    });
    expect("keyCode" in parsed.value).toBe(false);
    expect("windowTitle" in parsed.value).toBe(false);

    const initial = createInitialState({
      nowMs: 1_766_560_000_000,
      dateKey: "2026-12-24",
      seed: 1,
    });
    const stepped = applyPulseBatch(initial, parsed.value);
    expect(stepped.ok).toBe(true);
  });

  it("rejects out-of-range or malformed IPC batches", () => {
    expect(parseCounterBatch(null).ok).toBe(false);
    expect(
      parseCounterBatch({
        batchId: 0,
        timestampMs: 1000,
        keys: 1,
        clicks: 0,
        scrolls: 0,
      }).ok,
    ).toBe(false);
    expect(
      parseCounterBatch({
        batchId: 1,
        timestampMs: 1000,
        keys: 1001,
        clicks: 0,
        scrolls: 0,
      }).ok,
    ).toBe(false);
  });
});

describe("ipc-contracts ListenerStatus, OverlayVisibility, and constants", () => {
  it("parses all valid listener states with and without optional reason", () => {
    expect(parseListenerStatus({ state: "ACTIVE", platform: "windows" })).toEqual({
      state: "ACTIVE",
      platform: "windows",
    });

    expect(
      parseListenerStatus({
        state: "PERMISSION_REQUIRED",
        platform: "macos",
        reason: "Input Monitoring permission required",
        extraField: "ignored",
      }),
    ).toEqual({
      state: "PERMISSION_REQUIRED",
      platform: "macos",
      reason: "Input Monitoring permission required",
    });

    expect(parseListenerStatus({ state: "PAUSED", platform: "linux" })).toEqual({
      state: "PAUSED",
      platform: "linux",
    });

    expect(parseListenerStatus({ state: "DEGRADED", platform: "unknown", reason: "init" })).toEqual(
      {
        state: "DEGRADED",
        platform: "unknown",
        reason: "init",
      },
    );
  });

  it("rejects unknown listener states, platforms, or non-string reasons", () => {
    expect(parseListenerStatus(null)).toBeNull();
    expect(parseListenerStatus({ state: "RUNNING", platform: "windows" })).toBeNull();
    expect(parseListenerStatus({ state: "ACTIVE", platform: "ios" })).toBeNull();
    expect(parseListenerStatus({ state: "DEGRADED", platform: "windows", reason: 42 })).toBeNull();
  });

  it("validates OverlayVisibility payloads cleanly", () => {
    expect(
      parseOverlayVisibility({ visible: false, bossHidden: true, fullscreenHidden: false }),
    ).toEqual({ visible: false, bossHidden: true, fullscreenHidden: false });
    expect(
      parseOverlayVisibility({ visible: "yes", bossHidden: false, fullscreenHidden: false }),
    ).toBeNull();
    expect(parseOverlayVisibility(null)).toBeNull();
  });

  it("exposes stable event and command names", () => {
    expect(EVENT_INPUT_PULSE_BATCH).toBe("input-pulse://batch");
    expect(EVENT_OVERLAY_VISIBILITY).toBe("overlay://visibility");
    expect(EVENT_OVERLAY_PANEL_VISIBILITY).toBe("overlay://panel-visibility");
    expect(EVENT_OVERLAY_CYCLE_DISGUISE).toBe("overlay://cycle-disguise");
    expect(parsePanelVisibility({ visible: true })).toEqual({ visible: true });
    expect(parsePanelVisibility({ visible: "yes" })).toBeNull();
    expect(CMD_GET_LISTENER_STATUS).toBe("get_listener_status");
    expect(EVENT_OVERLAY_POSITION_CHANGED).toBe("overlay://position-changed");
    expect(EVENT_OVERLAY_REQUEST_QUIT).toBe("overlay://request-quit");
    expect(CMD_RESTORE_HUD_POSITION).toBe("restore_hud_position");
    expect(CMD_OPEN_RELEASE_URL).toBe("open_release_url");
    expect(CMD_UPDATE_BOSS_SHORTCUT).toBe("update_boss_shortcut");

    expect(parseHudPositionPayload(null)).toEqual({ valid: true, position: null });
    expect(parseHudPositionPayload({ x: -1200, y: 300 })).toEqual({
      valid: true,
      position: { x: -1200, y: 300 },
    });
    expect(parseHudPositionPayload({ x: 1.5, y: 0 })).toEqual({ valid: false });
    expect(parseHudPositionPayload("bad")).toEqual({ valid: false });
  });
});
