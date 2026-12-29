import { describe, expect, it } from "vitest";
import { createInitialState } from "../../src/core";
import type { CanvasLike, MeritCardInput, MeritRenderEnv } from "../../src/share";
import {
  buildMeritCardInputFromState,
  buildMeritCardModel,
  CARD_LOGICAL_HEIGHT,
  CARD_LOGICAL_WIDTH,
  exportMeritCard,
  formatCount,
  formatDurationMs,
  formatTribulationWinRate,
  renderMeritCardPng,
  renderMeritCardPreviewUrl,
  sanitizeDateKey,
} from "../../src/share";

function makeInput(overrides?: Partial<MeritCardInput>): MeritCardInput {
  return {
    dailyMerit: {
      dateKey: "2026-12-28",
      keys: 18420,
      clicks: 2310,
      scrolls: 3640,
      qiGained: 26880.9,
      stonesGained: 145,
      tribulationsPassed: 2,
      tribulationsFailed: 1,
    },
    realmName: "筑基中期",
    reincarnationCycle: 0,
    equippedNames: [
      { name: "疾风快剑", rarity: "rare" },
      { name: "龟息青玉", rarity: "rare" },
      { name: "招财灵佩", rarity: "epic" },
    ],
    isAscensionReady: false,
    ...overrides,
  };
}

function makeFakeCanvas(options?: { readonly failBlob?: boolean }): {
  readonly canvas: CanvasLike;
  readonly drawnTexts: string[];
} {
  const drawnTexts: string[] = [];
  const noop = () => undefined;
  const fakeCtx = {
    fillStyle: "",
    strokeStyle: "",
    lineWidth: 1,
    font: "",
    textAlign: "left",
    textBaseline: "alphabetic",
    save: noop,
    restore: noop,
    scale: noop,
    translate: noop,
    rotate: noop,
    fillRect: noop,
    strokeRect: noop,
    beginPath: noop,
    closePath: noop,
    moveTo: noop,
    lineTo: noop,
    quadraticCurveTo: noop,
    fill: noop,
    stroke: noop,
    measureText: (text: string) => ({ width: text.length * 14 }),
    fillText: (text: string) => {
      drawnTexts.push(text);
    },
  } as unknown as CanvasRenderingContext2D;

  const canvas: CanvasLike = {
    width: 0,
    height: 0,
    getContext: () => fakeCtx,
    toBlob: (cb) => {
      if (options?.failBlob === true) {
        cb(null);
        return;
      }
      cb(new Blob([new Uint8Array([137, 80, 78, 71])], { type: "image/png" }));
    },
    toDataURL: () => "data:image/png;base64,iVBORw0KGgo=",
  };
  return { canvas, drawnTexts };
}

describe("merit-share layout model (pure, zero DOM)", () => {
  it("formats counts safely with thousands separators and zero/NaN guards", () => {
    expect(formatCount(0)).toBe("0");
    expect(formatCount(-42)).toBe("0");
    expect(formatCount(Number.NaN)).toBe("0");
    expect(formatCount(Number.POSITIVE_INFINITY)).toBe("0");
    expect(formatCount(999.9)).toBe("999");
    expect(formatCount(18420)).toBe("18,420");
    expect(formatCount(1234567.8)).toBe("1,234,567");
  });

  it("omits cycle suffix on first life and formats reincarnation cycles cleanly", () => {
    const firstLife = buildMeritCardModel(makeInput({ reincarnationCycle: 0 }));
    expect(firstLife.realmBadge).toBe("筑基中期");
    expect(firstLife.ascensionNote).toBeNull();
    expect(firstLife.equipmentLine).toBe("疾风快剑 · 龟息青玉 · 招财灵佩");
    expect(firstLife.filename).toBe("merit-2026-12-28.png");
    expect(firstLife.stats).toEqual([
      { label: "今日击键", value: "18,420" },
      { label: "鼠标点击", value: "2,310" },
      { label: "滚轮鼓风", value: "3,640" },
      { label: "吸纳灵气", value: "26,880" },
      { label: "聚得灵石", value: "145" },
      { label: "渡劫战绩", value: "胜 2 / 败 1" },
    ]);

    const secondLife = buildMeritCardModel(makeInput({ reincarnationCycle: 1 }));
    expect(secondLife.realmBadge).toBe("筑基中期 · 二世重修");
    expect(secondLife.sealText).toBe("重修大道");

    const twelfthLife = buildMeritCardModel(makeInput({ reincarnationCycle: 11 }));
    expect(twelfthLife.realmBadge).toBe("筑基中期 · 12世重修");
  });

  it("handles zero-activity day cleanly without NaN and produces deterministic headlines", () => {
    const zeroInput = makeInput({
      dailyMerit: {
        dateKey: "2026-12-28",
        keys: 0,
        clicks: 0,
        scrolls: 0,
        qiGained: 0,
        stonesGained: 0,
        tribulationsPassed: 0,
        tribulationsFailed: 0,
      },
      equippedNames: [],
    });

    const a = buildMeritCardModel(zeroInput);
    const b = buildMeritCardModel(zeroInput);
    expect(a).toEqual(b);
    expect(a.sealText).toBe("闭关养气");
    expect(a.equipmentLine).toBe("赤手空拳");
    expect(a.stats.every((s) => !s.value.includes("NaN"))).toBe(true);

    const steadyA = buildMeritCardModel(
      makeInput({
        dailyMerit: {
          dateKey: "2026-12-28",
          keys: 500,
          clicks: 80,
          scrolls: 120,
          qiGained: 720,
          stonesGained: 5,
          tribulationsPassed: 0,
          tribulationsFailed: 0,
        },
      }),
    );
    const steadyB = buildMeritCardModel(
      makeInput({
        dailyMerit: {
          dateKey: "2026-12-28",
          keys: 500,
          clicks: 80,
          scrolls: 120,
          qiGained: 720,
          stonesGained: 5,
          tribulationsPassed: 0,
          tribulationsFailed: 0,
        },
      }),
    );
    expect(steadyA.headline).toBe(steadyB.headline);
    expect(steadyA.sealText).toBe("摸鱼得道");
  });

  it("sanitizes unsafe dateKey strings so filename has no path separators", () => {
    expect(sanitizeDateKey("../etc/passwd")).toBe("unknown-date");
    expect(sanitizeDateKey("2026/12/28")).toBe("unknown-date");
    expect(sanitizeDateKey(" 2026-12-28 ")).toBe("2026-12-28");

    const model = buildMeritCardModel(
      makeInput({
        dailyMerit: {
          dateKey: "..\\bad/path",
          keys: 1,
          clicks: 0,
          scrolls: 0,
          qiGained: 1,
          stonesGained: 0,
          tribulationsPassed: 0,
          tribulationsFailed: 0,
        },
      }),
    );
    expect(model.filename).toBe("merit-unknown-date.png");
    expect(model.filename).not.toMatch(/[/\\]/);
  });

  it("projects GameState directly via buildMeritCardInputFromState", () => {
    const state = createInitialState({ nowMs: 1_766_560_000_000, dateKey: "2026-12-28", seed: 7 });
    const input = buildMeritCardInputFromState({ ...state, isAscensionReady: true });
    const model = buildMeritCardModel(input);

    expect(model.dateLabel).toBe("2026-12-28");
    expect(model.sealText).toBe("工位飞升");
    expect(model.ascensionNote).not.toBeNull();
    expect(model.equipmentLine).toBe("青竹木剑 · 温润白玉 · 聚气草佩");
    expect(model.trendPoints).toHaveLength(1);
    expect(model.lifetimeSummary.collectionLabel).toBe("3/15");
    expect(model.lifetimeSummary.tribulationWinRateLabel).toBe("--");
    expect(model.lifetimeSummary.fastestAscensionLabel).toBe("--");

    expect(formatTribulationWinRate(0, 0)).toBe("--");
    expect(formatTribulationWinRate(3, 1)).toBe("75% (3/4)");
    expect(formatDurationMs(null)).toBe("--");
    expect(formatDurationMs(45 * 60_000)).toBe("45分钟");
    expect(formatDurationMs((3 * 60 + 12) * 60_000)).toBe("3小时12分");
    expect(formatDurationMs((2 * 24 + 5) * 3600_000)).toBe("2天5小时");

    const customSealState = {
      ...state,
      unlockedAchievements: ["artifact_full" as const],
      selectedSealId: "artifact_full" as const,
    };
    const customModel = buildMeritCardModel(buildMeritCardInputFromState(customSealState));
    expect(customModel.sealText).toBe("万宝归宗");
  });
});

describe("merit-share canvas renderer and export fallback", () => {
  it("caps canvas export resolution at 2x DPR (960x1280) and draws key model texts", async () => {
    const { canvas, drawnTexts } = makeFakeCanvas();
    const model = buildMeritCardModel(makeInput());
    const env: MeritRenderEnv = {
      createCanvas: () => canvas,
      getDevicePixelRatio: () => 3,
    };

    const png = await renderMeritCardPng(model, env);
    expect(png.ok).toBe(true);
    expect(canvas.width).toBe(CARD_LOGICAL_WIDTH * 2);
    expect(canvas.height).toBe(CARD_LOGICAL_HEIGHT * 2);
    expect(drawnTexts).toContain("筑基中期");
    expect(drawnTexts).toContain("18,420");
    expect(drawnTexts).toContain("疾风快剑 · 龟息青玉 · 招财灵佩");

    const preview = renderMeritCardPreviewUrl(model, env);
    expect(preview.ok).toBe(true);
    if (preview.ok) {
      expect(preview.value.startsWith("data:image/png;base64,")).toBe(true);
    }
  });

  it("copies to clipboard on success and falls back to download when blocked", async () => {
    const model = buildMeritCardModel(makeInput());
    let clipboardWrites = 0;
    const downloads: string[] = [];

    const { canvas: c1 } = makeFakeCanvas();
    const okClipboard = await exportMeritCard(
      model,
      { preferredMethod: "clipboard" },
      {
        createCanvas: () => c1,
        getDevicePixelRatio: () => 2,
        writeClipboardPng: async () => {
          clipboardWrites += 1;
        },
        downloadPng: (_blob, name) => {
          downloads.push(name);
        },
      },
    );
    expect(okClipboard.ok).toBe(true);
    if (okClipboard.ok) {
      expect(okClipboard.value.method).toBe("clipboard");
      expect(okClipboard.value.fallbackFromClipboard).toBe(false);
    }
    expect(clipboardWrites).toBe(1);
    expect(downloads).toHaveLength(0);

    const { canvas: c2 } = makeFakeCanvas();
    const fallbackDownload = await exportMeritCard(
      model,
      { preferredMethod: "clipboard" },
      {
        createCanvas: () => c2,
        getDevicePixelRatio: () => 1,
        writeClipboardPng: async () => {
          throw new Error("NotAllowedError");
        },
        downloadPng: (_blob, name) => {
          downloads.push(name);
        },
      },
    );
    expect(fallbackDownload.ok).toBe(true);
    if (fallbackDownload.ok) {
      expect(fallbackDownload.value.method).toBe("download");
      expect(fallbackDownload.value.fallbackFromClipboard).toBe(true);
      expect(fallbackDownload.value.filename).toBe("merit-2026-12-28.png");
    }
    expect(downloads).toEqual(["merit-2026-12-28.png"]);
  });

  it("surfaces typed errors cleanly when canvas or blob encoding is unavailable", async () => {
    const model = buildMeritCardModel(makeInput());

    const noCanvas = await exportMeritCard(model, undefined, { createCanvas: () => null });
    expect(noCanvas.ok).toBe(false);
    if (!noCanvas.ok) {
      expect(noCanvas.error.code).toBe("CANVAS_UNAVAILABLE");
    }

    const { canvas } = makeFakeCanvas({ failBlob: true });
    const badBlob = await renderMeritCardPng(model, { createCanvas: () => canvas });
    expect(badBlob.ok).toBe(false);
    if (!badBlob.ok) {
      expect(badBlob.error.code).toBe("BLOB_ENCODE_FAILED");
    }
  });
});
