import type {
  MeritCardModel,
  MeritExportMethod,
  MeritExportReceipt,
  MeritShareResult,
} from "./layout";
import { CARD_LOGICAL_HEIGHT, CARD_LOGICAL_WIDTH, MAX_EXPORT_DPR } from "./layout";

const COLOR_PAPER = "#f4efe6";
const COLOR_PAPER_CARD = "rgba(30, 29, 26, 0.035)";
const COLOR_INK = "#1e1d1a";
const COLOR_INK_MUTED = "#5e5950";
const COLOR_INK_FAINT = "#7d766a";
const COLOR_RULE = "#d6cebe";
const COLOR_FRAME_OUTER = "#cfc5b2";
const COLOR_SEAL = "#a8382b";
const COLOR_BAR = "#397a66";
const COLOR_BAR_MUTED = "#9ab5aa";

const FONT_SERIF =
  '"Songti SC", "STSong", "Noto Serif CJK SC", "SimSun", "Source Han Serif SC", Georgia, serif';
const FONT_SANS =
  '"Microsoft YaHei UI", "PingFang SC", "Noto Sans CJK SC", system-ui, -apple-system, sans-serif';

const DOWNLOAD_REVOKE_DELAY_MS = 1500;

export interface CanvasLike {
  width: number;
  height: number;
  getContext(contextId: "2d"): CanvasRenderingContext2D | null;
  toBlob(callback: (blob: Blob | null) => void, type?: string): void;
  toDataURL(type?: string): string;
}

export interface MeritRenderEnv {
  readonly createCanvas?: () => CanvasLike | null;
  readonly getDevicePixelRatio?: () => number;
  readonly writeClipboardPng?: (blob: Blob) => Promise<void>;
  readonly downloadPng?: (blob: Blob, filename: string) => void;
}

export interface ExportMeritCardOptions {
  readonly preferredMethod?: MeritExportMethod;
}

function clampDpr(rawDpr: number): number {
  if (!Number.isFinite(rawDpr) || rawDpr < 1) {
    return 1;
  }
  return Math.min(MAX_EXPORT_DPR, Math.round(rawDpr * 100) / 100);
}

function defaultCreateCanvas(): CanvasLike | null {
  if (typeof document === "undefined" || typeof document.createElement !== "function") {
    return null;
  }
  return document.createElement("canvas");
}

function defaultGetDpr(): number {
  if (typeof globalThis !== "undefined" && "devicePixelRatio" in globalThis) {
    const val = (globalThis as { readonly devicePixelRatio?: unknown }).devicePixelRatio;
    if (typeof val === "number") {
      return val;
    }
  }
  return 1;
}

async function defaultWriteClipboardPng(blob: Blob): Promise<void> {
  if (
    typeof navigator === "undefined" ||
    navigator.clipboard === undefined ||
    typeof navigator.clipboard.write !== "function" ||
    typeof ClipboardItem === "undefined"
  ) {
    throw new Error("Async Clipboard PNG API unavailable");
  }
  const item = new ClipboardItem({ "image/png": blob });
  await navigator.clipboard.write([item]);
}

function defaultDownloadPng(blob: Blob, filename: string): void {
  if (
    typeof document === "undefined" ||
    typeof URL === "undefined" ||
    typeof URL.createObjectURL !== "function"
  ) {
    throw new Error("DOM download API unavailable");
  }
  const objectUrl = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = objectUrl;
  anchor.download = filename;
  anchor.style.display = "none";
  document.body?.appendChild(anchor);
  anchor.click();
  anchor.remove();
  globalThis.setTimeout(() => {
    URL.revokeObjectURL(objectUrl);
  }, DOWNLOAD_REVOKE_DELAY_MS);
}

function drawRoundedRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number,
): void {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.lineTo(x + w - r, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + r);
  ctx.lineTo(x + w, y + h - r);
  ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
  ctx.lineTo(x + r, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - r);
  ctx.lineTo(x, y + r);
  ctx.quadraticCurveTo(x, y, x + r, y);
  ctx.closePath();
}

function drawWrappedText(
  ctx: CanvasRenderingContext2D,
  text: string,
  x: number,
  y: number,
  maxWidth: number,
  lineHeight: number,
  maxLines: number,
): void {
  const chars = Array.from(text);
  let line = "";
  let lineIndex = 0;

  for (const ch of chars) {
    const candidate = `${line}${ch}`;
    if (ctx.measureText(candidate).width > maxWidth && line.length > 0) {
      if (lineIndex + 1 >= maxLines) {
        ctx.fillText(
          `${line.slice(0, Math.max(0, line.length - 1))}…`,
          x,
          y + lineIndex * lineHeight,
        );
        return;
      }
      ctx.fillText(line, x, y + lineIndex * lineHeight);
      line = ch;
      lineIndex += 1;
    } else {
      line = candidate;
    }
  }

  if (line.length > 0) {
    ctx.fillText(line, x, y + lineIndex * lineHeight);
  }
}

function drawCinnabarSeal(
  ctx: CanvasRenderingContext2D,
  sealText: string,
  centerX: number,
  centerY: number,
): void {
  const chars = Array.from(sealText);
  const size = 54;
  const half = size / 2;

  ctx.save();
  ctx.translate(centerX, centerY);
  ctx.rotate((-4 * Math.PI) / 180);

  ctx.strokeStyle = COLOR_SEAL;
  ctx.lineWidth = 2;
  drawRoundedRect(ctx, -half, -half, size, size, 4);
  ctx.stroke();

  ctx.lineWidth = 0.8;
  drawRoundedRect(ctx, -half + 3.5, -half + 3.5, size - 7, size - 7, 2);
  ctx.stroke();

  ctx.fillStyle = COLOR_SEAL;
  ctx.font = `700 17px ${FONT_SERIF}`;
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";

  // Traditional Chinese 2x2 vertical seal order: right column top->bottom, left column top->bottom.
  const coords: readonly [number, number][] = [
    [11, -11],
    [11, 11],
    [-11, -11],
    [-11, 11],
  ];
  for (let i = 0; i < 4; i += 1) {
    const ch = chars[i];
    const pos = coords[i];
    if (ch !== undefined && pos !== undefined) {
      ctx.fillText(ch, pos[0], pos[1]);
    }
  }

  ctx.restore();
}

/** Paint the rice-paper ink-wash merit card onto a 2D canvas context. */
export function drawMeritCard(ctx: CanvasRenderingContext2D, model: MeritCardModel, dpr = 1): void {
  const scale = clampDpr(dpr);
  ctx.save();
  ctx.scale(scale, scale);

  // 1. Rice-paper base & subtle double ink frame
  ctx.fillStyle = COLOR_PAPER;
  ctx.fillRect(0, 0, CARD_LOGICAL_WIDTH, CARD_LOGICAL_HEIGHT);

  ctx.strokeStyle = COLOR_FRAME_OUTER;
  ctx.lineWidth = 1.25;
  ctx.strokeRect(18, 18, CARD_LOGICAL_WIDTH - 36, CARD_LOGICAL_HEIGHT - 36);

  ctx.strokeStyle = COLOR_RULE;
  ctx.lineWidth = 0.75;
  ctx.strokeRect(24, 24, CARD_LOGICAL_WIDTH - 48, CARD_LOGICAL_HEIGHT - 48);

  // 2. Top header bar
  ctx.textAlign = "left";
  ctx.textBaseline = "alphabetic";
  ctx.fillStyle = COLOR_INK_MUTED;
  ctx.font = `500 12px ${FONT_SANS}`;
  ctx.fillText("工位飞升录 · 今日修仙战报", 42, 56);

  ctx.textAlign = "right";
  ctx.fillText(model.dateLabel, CARD_LOGICAL_WIDTH - 42, 56);

  ctx.strokeStyle = COLOR_RULE;
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(42, 68);
  ctx.lineTo(CARD_LOGICAL_WIDTH - 42, 68);
  ctx.stroke();

  // 3. Realm badge, headline & cinnabar seal
  ctx.textAlign = "left";
  ctx.fillStyle = COLOR_INK;
  ctx.font = `700 26px ${FONT_SERIF}`;
  ctx.fillText(model.realmBadge, 42, 114, 315);

  if (model.ascensionNote !== null) {
    ctx.fillStyle = COLOR_SEAL;
    ctx.font = `600 11.5px ${FONT_SANS}`;
    ctx.fillText(model.ascensionNote, 42, 136, 315);
  }

  ctx.fillStyle = COLOR_INK_MUTED;
  ctx.font = `400 13.5px ${FONT_SERIF}`;
  const headlineY = model.ascensionNote !== null ? 160 : 144;
  drawWrappedText(ctx, model.headline, 42, headlineY, 315, 20, 2);

  drawCinnabarSeal(ctx, model.sealText, CARD_LOGICAL_WIDTH - 76, 124);

  // 4. 2x3 Daily Stats Grid
  const gridTop = 196;
  const colGap = 12;
  const rowGap = 10;
  const cardW = (CARD_LOGICAL_WIDTH - 84 - colGap) / 2;
  const cardH = 62;

  for (let i = 0; i < model.stats.length; i += 1) {
    const stat = model.stats[i];
    if (stat === undefined) {
      continue;
    }
    const col = i % 2;
    const row = Math.floor(i / 2);
    const x = 42 + col * (cardW + colGap);
    const y = gridTop + row * (cardH + rowGap);

    ctx.fillStyle = COLOR_PAPER_CARD;
    drawRoundedRect(ctx, x, y, cardW, cardH, 6);
    ctx.fill();

    ctx.strokeStyle = COLOR_RULE;
    ctx.lineWidth = 1;
    ctx.stroke();

    ctx.textAlign = "left";
    ctx.fillStyle = COLOR_INK_FAINT;
    ctx.font = `500 11px ${FONT_SANS}`;
    ctx.fillText(stat.label, x + 12, y + 21);

    ctx.fillStyle = COLOR_INK;
    ctx.font = `700 19px ${FONT_SERIF}`;
    ctx.fillText(stat.value, x + 12, y + 48, cardW - 24);
  }

  // 5. Weekly/Monthly Qi Trend & Lifetime Chronicle Panel
  const trendTop = 414;
  const trendH = 84;
  const trendW = CARD_LOGICAL_WIDTH - 84;
  ctx.fillStyle = COLOR_PAPER_CARD;
  drawRoundedRect(ctx, 42, trendTop, trendW, trendH, 6);
  ctx.fill();
  ctx.strokeStyle = COLOR_RULE;
  ctx.lineWidth = 1;
  ctx.stroke();

  // Left half: 7-day Qi trend mini bars
  ctx.textAlign = "left";
  ctx.fillStyle = COLOR_INK_FAINT;
  ctx.font = `500 10.5px ${FONT_SANS}`;
  ctx.fillText(
    `近7日灵气 · 周 ${model.lifetimeSummary.weeklyQiLabel} / 月 ${model.lifetimeSummary.monthlyQiLabel}`,
    54,
    trendTop + 19,
    210,
  );

  const barsLeft = 54;
  const barsWidth = 196;
  const barsBottom = trendTop + 72;
  const barsMaxH = 38;
  const points = model.trendPoints;
  const barCount = Math.max(1, points.length);
  const slotW = barsWidth / barCount;
  const barW = Math.min(20, Math.max(8, slotW - 6));

  for (let i = 0; i < points.length; i += 1) {
    const pt = points[i];
    if (pt === undefined) continue;
    const h = Math.max(3, Math.round(pt.ratio * barsMaxH));
    const bx = barsLeft + i * slotW + (slotW - barW) / 2;
    const by = barsBottom - h;
    ctx.fillStyle = i === points.length - 1 ? COLOR_BAR : COLOR_BAR_MUTED;
    ctx.fillRect(bx, by, barW, h);
  }

  // Vertical divider inside trend panel
  ctx.strokeStyle = COLOR_RULE;
  ctx.lineWidth = 0.8;
  ctx.beginPath();
  ctx.moveTo(266, trendTop + 12);
  ctx.lineTo(266, trendTop + trendH - 12);
  ctx.stroke();

  // Right half: Lifetime win-rate, artifact catalog, fastest ascension
  const metaRows: readonly [string, string][] = [
    ["渡劫胜率", model.lifetimeSummary.tribulationWinRateLabel],
    ["法宝图鉴", model.lifetimeSummary.collectionLabel],
    ["最快飞升", model.lifetimeSummary.fastestAscensionLabel],
  ];
  for (let i = 0; i < metaRows.length; i += 1) {
    const row = metaRows[i];
    if (row === undefined) continue;
    const ry = trendTop + 24 + i * 22;
    ctx.textAlign = "left";
    ctx.fillStyle = COLOR_INK_FAINT;
    ctx.font = `500 10.5px ${FONT_SANS}`;
    ctx.fillText(row[0], 278, ry);

    ctx.textAlign = "right";
    ctx.fillStyle = COLOR_INK;
    ctx.font = `600 11px ${FONT_SANS}`;
    ctx.fillText(row[1], CARD_LOGICAL_WIDTH - 54, ry, 102);
  }

  // 6. Equipped artifacts panel
  const equipTop = 510;
  ctx.fillStyle = COLOR_PAPER_CARD;
  drawRoundedRect(ctx, 42, equipTop, CARD_LOGICAL_WIDTH - 84, 58, 6);
  ctx.fill();
  ctx.strokeStyle = COLOR_RULE;
  ctx.lineWidth = 1;
  ctx.stroke();

  ctx.textAlign = "left";
  ctx.fillStyle = COLOR_INK_FAINT;
  ctx.font = `500 10.5px ${FONT_SANS}`;
  ctx.fillText("本命法宝", 56, equipTop + 20);

  ctx.fillStyle = COLOR_INK;
  ctx.font = `600 13.5px ${FONT_SERIF}`;
  ctx.fillText(model.equipmentLine, 56, equipTop + 44, CARD_LOGICAL_WIDTH - 112);

  // 7. Privacy signature footer
  ctx.textAlign = "center";
  ctx.fillStyle = COLOR_INK_FAINT;
  ctx.font = `400 11px ${FONT_SANS}`;
  ctx.fillText(model.footerNotice, CARD_LOGICAL_WIDTH / 2, 598);

  ctx.restore();
}

function prepareRenderedCanvas(
  model: MeritCardModel,
  env?: MeritRenderEnv,
): MeritShareResult<CanvasLike> {
  const canvas = (env?.createCanvas ?? defaultCreateCanvas)();
  if (canvas === null) {
    return {
      ok: false,
      error: {
        code: "CANVAS_UNAVAILABLE",
        message: "当前环境不支持离屏 Canvas 渲染。",
      },
    };
  }

  const dpr = clampDpr((env?.getDevicePixelRatio ?? defaultGetDpr)());
  canvas.width = Math.round(CARD_LOGICAL_WIDTH * dpr);
  canvas.height = Math.round(CARD_LOGICAL_HEIGHT * dpr);

  const ctx = canvas.getContext("2d");
  if (ctx === null) {
    return {
      ok: false,
      error: {
        code: "CANVAS_UNAVAILABLE",
        message: "无法获取 2D Canvas 绘图上下文。",
      },
    };
  }

  drawMeritCard(ctx, model, dpr);
  return { ok: true, value: canvas };
}

/** Render the merit card to an `image/png` Blob (up to 960x1280 at 2x DPR). */
export async function renderMeritCardPng(
  model: MeritCardModel,
  env?: MeritRenderEnv,
): Promise<MeritShareResult<Blob>> {
  const prepared = prepareRenderedCanvas(model, env);
  if (!prepared.ok) {
    return prepared;
  }

  const blob = await new Promise<Blob | null>((resolve) => {
    prepared.value.toBlob((encoded) => resolve(encoded), "image/png");
  });
  if (blob === null) {
    return {
      ok: false,
      error: {
        code: "BLOB_ENCODE_FAILED",
        message: "战报 PNG 编码失败。",
      },
    };
  }
  return { ok: true, value: blob };
}

/** Render a lightweight PNG data URL for in-panel thumbnail preview. */
export function renderMeritCardPreviewUrl(
  model: MeritCardModel,
  env?: MeritRenderEnv,
): MeritShareResult<string> {
  const prepared = prepareRenderedCanvas(model, env);
  if (!prepared.ok) {
    return prepared;
  }
  try {
    return { ok: true, value: prepared.value.toDataURL("image/png") };
  } catch (err) {
    const detail = err instanceof Error ? err.message : String(err);
    return {
      ok: false,
      error: {
        code: "BLOB_ENCODE_FAILED",
        message: `战报预览生成失败：${detail}`,
      },
    };
  }
}

/**
 * Render and export the merit card PNG.
 * Defaults to clipboard copy and transparently falls back to PNG download if clipboard is blocked.
 */
export async function exportMeritCard(
  model: MeritCardModel,
  options?: ExportMeritCardOptions,
  env?: MeritRenderEnv,
): Promise<MeritShareResult<MeritExportReceipt>> {
  const rendered = await renderMeritCardPng(model, env);
  if (!rendered.ok) {
    return rendered;
  }

  const blob = rendered.value;
  const preferred: MeritExportMethod = options?.preferredMethod ?? "clipboard";
  const writeClipboard = env?.writeClipboardPng ?? defaultWriteClipboardPng;
  const download = env?.downloadPng ?? defaultDownloadPng;

  if (preferred === "clipboard") {
    try {
      await writeClipboard(blob);
      return {
        ok: true,
        value: {
          method: "clipboard",
          filename: model.filename,
          byteLength: blob.size,
          fallbackFromClipboard: false,
        },
      };
    } catch {
      try {
        download(blob, model.filename);
        return {
          ok: true,
          value: {
            method: "download",
            filename: model.filename,
            byteLength: blob.size,
            fallbackFromClipboard: true,
          },
        };
      } catch (downloadErr) {
        const detail = downloadErr instanceof Error ? downloadErr.message : String(downloadErr);
        return {
          ok: false,
          error: {
            code: "EXPORT_FAILED",
            message: `剪贴板写入与文件下载均失败：${detail}`,
          },
        };
      }
    }
  }

  try {
    download(blob, model.filename);
    return {
      ok: true,
      value: {
        method: "download",
        filename: model.filename,
        byteLength: blob.size,
        fallbackFromClipboard: false,
      },
    };
  } catch (downloadErr) {
    const detail = downloadErr instanceof Error ? downloadErr.message : String(downloadErr);
    return {
      ok: false,
      error: {
        code: "EXPORT_FAILED",
        message: `战报 PNG 下载失败：${detail}`,
      },
    };
  }
}
