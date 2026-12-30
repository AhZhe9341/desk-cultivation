import { useEffect, useRef } from "react";
import type { RealmTier } from "../core/types";
import { FxPool } from "./fxPool";
import type { TargetFps } from "./runtime";

export interface SpriteCanvasProps {
  readonly tier: RealmTier;
  readonly isMeditating: boolean;
  readonly isAgitated: boolean;
  readonly isInjured: boolean;
  readonly isTribulation: boolean;
  readonly isShieldActive: boolean;
  readonly isAscensionReady: boolean;
  readonly isSwordIntent?: boolean;
  readonly isReturnFocus?: boolean;
  readonly isIncenseActive?: boolean;
  readonly targetFps: TargetFps;
  readonly fxSignal: {
    readonly seq: number;
    readonly qiBurst: boolean;
    readonly critBurst: boolean;
    readonly strikeFlash: boolean;
    readonly shieldBurst: boolean;
  };
  readonly interactiveTitle?: string;
  readonly onClick?: () => void;
}

const LOGICAL_SIZE = 40;
const PIXEL_DPR = 2;

function trimColorForTier(tier: RealmTier, isAscensionReady: boolean): string {
  if (isAscensionReady) return "#ebca6e";
  if (tier === "jindan") return "#dfb15b";
  if (tier === "zhuji") return "#7bc4d8";
  return "#64c2a6";
}

function prefersReducedMotion(): boolean {
  if (typeof globalThis.matchMedia !== "function") {
    return false;
  }
  return globalThis.matchMedia("(prefers-reduced-motion: reduce)").matches;
}

function drawInkCultivator(
  ctx: CanvasRenderingContext2D,
  props: SpriteCanvasProps,
  timeSec: number,
  pool: FxPool,
  reducedMotion: boolean,
): void {
  ctx.clearRect(0, 0, LOGICAL_SIZE, LOGICAL_SIZE);
  const trim = trimColorForTier(props.tier, props.isAscensionReady);

  const bobSpeed = props.isMeditating ? 1.8 : 4.2;
  const bobAmp = reducedMotion ? 0 : props.isTribulation ? 0.5 : 1.0;
  const bobY = Math.round(Math.sin(timeSec * bobSpeed) * bobAmp);
  const sleeveSway = reducedMotion ? 0 : Math.round(Math.sin(timeSec * 3.1) * 0.8);

  // 1. Ascension golden halo ring behind cultivator
  if (props.isAscensionReady && !props.isTribulation) {
    const glow = reducedMotion ? 0.45 : 0.35 + 0.15 * Math.sin(timeSec * 2.4);
    ctx.strokeStyle = `rgba(235, 202, 110, ${glow.toFixed(2)})`;
    ctx.lineWidth = 1.25;
    ctx.beginPath();
    ctx.arc(20, 20 + bobY, 14.5, 0, Math.PI * 2);
    ctx.stroke();
  }

  // 2. Layered tribulation storm cloud & forked lightning
  if (props.isTribulation) {
    ctx.fillStyle = "rgba(32, 37, 49, 0.94)";
    ctx.fillRect(5, 3, 30, 5);
    ctx.fillRect(9, 1, 22, 4);
    ctx.fillStyle = "rgba(62, 70, 92, 0.72)";
    ctx.fillRect(8, 2, 16, 2);
    const boltPhase = reducedMotion ? 0 : Math.floor(timeSec * 9) % 4;
    if (boltPhase === 0) {
      ctx.fillStyle = "rgba(248, 198, 102, 0.92)";
      ctx.fillRect(19, 8, 2, 3);
      ctx.fillRect(17, 11, 2, 3);
      ctx.fillRect(20, 11, 1, 2);
    }
  }

  // 3. Meditation serene lotus aura ring
  if (props.isMeditating && !props.isTribulation && !props.isAscensionReady) {
    const pulse = reducedMotion ? 0.28 : 0.2 + 0.14 * Math.sin(timeSec * 2.2);
    ctx.strokeStyle = `rgba(100, 194, 166, ${pulse.toFixed(2)})`;
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.arc(20, 24 + bobY, 13, 0, Math.PI * 2);
    ctx.stroke();
  }

  // 3b. Return Heart focus warm-jade ripple & incense wisps
  if (props.isReturnFocus && !props.isTribulation) {
    const focusAlpha = reducedMotion ? 0.42 : 0.3 + 0.18 * Math.sin(timeSec * 4.5);
    ctx.strokeStyle = `rgba(123, 214, 192, ${focusAlpha.toFixed(2)})`;
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.arc(20, 25 + bobY, 14.5, 0, Math.PI * 2);
    ctx.stroke();
  }
  if (props.isIncenseActive && !props.isTribulation) {
    const rise = reducedMotion ? 0 : Math.floor(timeSec * 4) % 5;
    ctx.fillStyle = "rgba(235, 202, 110, 0.72)";
    ctx.fillRect(6, 26 - rise, 1.5, 1.5);
    ctx.fillStyle = "rgba(130, 224, 194, 0.62)";
    ctx.fillRect(7, 22 - ((rise + 2) % 5), 1.5, 1.5);
  }

  // 4. Woven meditation cushion (蒲团) anchored near bottom
  ctx.fillStyle = "rgba(12, 14, 18, 0.45)";
  ctx.fillRect(8, 35, 24, 3);
  ctx.fillStyle = "#6c573c";
  ctx.fillRect(9, 32, 22, 4);
  ctx.fillStyle = "#8e734e";
  ctx.fillRect(11, 31, 18, 2);
  ctx.fillStyle = "#b09266";
  ctx.fillRect(13, 31, 10, 1);

  // 5. Pixel-crisp Daoist cultivator (centered at x=20)
  const baseY = 11 + bobY;

  // Topknot hair bun + metallic hairpin with glint
  ctx.fillStyle = "#121418";
  ctx.fillRect(17, baseY - 2, 6, 3);
  ctx.fillRect(18, baseY - 3, 4, 1);
  ctx.fillStyle = trim;
  ctx.fillRect(14, baseY - 1, 12, 1);
  ctx.fillStyle = "#fff4d6";
  ctx.fillRect(24, baseY - 1, 1, 1);

  // Side hair bangs framing face
  ctx.fillStyle = "#181b21";
  ctx.fillRect(14, baseY + 1, 1, 5);
  ctx.fillRect(25, baseY + 1, 1, 5);

  // Face (warm rice-paper tone, slightly flushed if agitated)
  ctx.fillStyle = props.isAgitated ? "#f2d3be" : "#f0e7d6";
  ctx.fillRect(15, baseY + 1, 10, 8);
  // Soft cheek tint
  ctx.fillStyle = props.isAgitated ? "rgba(224, 114, 86, 0.45)" : "rgba(218, 162, 138, 0.25)";
  ctx.fillRect(15, baseY + 6, 2, 1);
  ctx.fillRect(23, baseY + 6, 2, 1);

  // Expressive eyes
  ctx.fillStyle = "#181a20";
  if (props.isInjured) {
    ctx.fillRect(16, baseY + 4, 3, 1);
    ctx.fillRect(21, baseY + 4, 3, 1);
    ctx.fillStyle = "#b65a4a";
    ctx.fillRect(19, baseY + 7, 2, 1);
  } else if (props.isMeditating) {
    ctx.fillRect(17, baseY + 5, 2, 1);
    ctx.fillRect(21, baseY + 5, 2, 1);
  } else {
    ctx.fillRect(17, baseY + 4, 2, 2);
    ctx.fillRect(21, baseY + 4, 2, 2);
    if (props.isTribulation) {
      ctx.fillRect(16, baseY + 3, 3, 1);
      ctx.fillRect(21, baseY + 3, 3, 1);
    }
  }

  // Ink Daoist robe body + layered flowing wide sleeves (道袍飘袖)
  const robeDark = props.isInjured ? "#3d3534" : "#222832";
  const robeMid = props.isInjured ? "#524644" : "#313a47";
  ctx.fillStyle = robeDark;
  ctx.fillRect(12, baseY + 9, 16, 12);
  ctx.fillRect(9, baseY + 14 + sleeveSway, 4, 6);
  ctx.fillRect(27, baseY + 14 - sleeveSway, 4, 6);
  ctx.fillStyle = robeMid;
  ctx.fillRect(13, baseY + 10, 14, 3);
  ctx.fillRect(10, baseY + 15 + sleeveSway, 2, 4);
  ctx.fillRect(28, baseY + 15 - sleeveSway, 2, 4);

  // Crossed-lapel inner collar + jade/gold sash & hanging belt ribbon
  ctx.fillStyle = "#ece6da";
  ctx.fillRect(18, baseY + 9, 4, 3);
  ctx.fillStyle = props.isInjured ? "#c98b5b" : trim;
  ctx.fillRect(17, baseY + 10, 2, 3);
  ctx.fillRect(21, baseY + 10, 2, 3);
  ctx.fillRect(13, baseY + 15, 14, 2);
  ctx.fillRect(19, baseY + 17, 2, 4);

  // Floating miniature flying sword + translucent sword-qi trail (active stance)
  if (!props.isMeditating && !props.isInjured) {
    const swordLift = reducedMotion ? 0 : Math.round(Math.sin(timeSec * 6.4) * 1.6);
    const sx = 33;
    const sy = baseY + 4 + swordLift;
    // Faint sword-qi trail beneath hilt (brighter jade-cyan glint when Gale Sword intent is active)
    if (props.isSwordIntent) {
      ctx.fillStyle = "rgba(138, 244, 214, 0.72)";
      ctx.fillRect(sx - 2, sy + 2, 1, 6);
      ctx.fillRect(sx + 3, sy + 1, 1, 7);
    }
    ctx.fillStyle = props.isSwordIntent
      ? "rgba(138, 244, 214, 0.62)"
      : `rgba(100, 194, 166, ${reducedMotion ? 0.25 : 0.35})`;
    ctx.fillRect(sx, sy + 11, 2, 4);
    ctx.fillStyle = "rgba(100, 194, 166, 0.16)";
    ctx.fillRect(sx, sy + 15, 2, 3);
    // Blade + guard + pommel
    ctx.fillStyle = "#f2eee6";
    ctx.fillRect(sx, sy, 2, 10);
    ctx.fillStyle = "#ffffff";
    ctx.fillRect(sx, sy, 1, 7);
    ctx.fillStyle = trim;
    ctx.fillRect(sx - 2, sy + 9, 6, 1.5);
    ctx.fillRect(sx, sy + 10.5, 2, 2);
  }

  // Agitated steam puffs above head
  if (props.isAgitated) {
    const puffOffset = reducedMotion ? 1 : Math.floor(timeSec * 6) % 4;
    ctx.fillStyle = "rgba(235, 138, 92, 0.88)";
    ctx.fillRect(11, baseY - 2 - puffOffset, 2, 2);
    ctx.fillRect(27, baseY - 3 - ((puffOffset + 2) % 4), 2, 2);
  }

  // 6. Double-ring translucent shield dome during tribulation
  if (props.isShieldActive) {
    ctx.fillStyle = "rgba(100, 194, 166, 0.14)";
    ctx.strokeStyle = "rgba(130, 232, 202, 0.9)";
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.arc(20, 22 + bobY, 15.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    ctx.strokeStyle = "rgba(216, 250, 240, 0.4)";
    ctx.lineWidth = 0.8;
    ctx.beginPath();
    ctx.arc(20, 22 + bobY, 13.5, 0, Math.PI * 2);
    ctx.stroke();
  }

  // 7. Render pooled particles (zero per-frame allocations)
  for (const p of pool.entries()) {
    if (!p.active || p.alpha <= 0.02) {
      continue;
    }
    if (p.kind === "crit_spark") {
      ctx.fillStyle = `rgba(236, 194, 96, ${p.alpha.toFixed(2)})`;
    } else if (p.kind === "lightning_arc") {
      ctx.fillStyle = `rgba(244, 174, 92, ${p.alpha.toFixed(2)})`;
    } else if (p.kind === "shield_ring") {
      ctx.fillStyle = `rgba(128, 226, 198, ${p.alpha.toFixed(2)})`;
    } else {
      ctx.fillStyle = `rgba(100, 194, 166, ${p.alpha.toFixed(2)})`;
    }
    ctx.fillRect(Math.round(p.x), Math.round(p.y), p.size, p.size);
  }
}

export function SpriteCanvas(props: SpriteCanvasProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const poolRef = useRef<FxPool>(new FxPool(36));
  const propsRef = useRef<SpriteCanvasProps>(props);
  propsRef.current = props;

  useEffect(() => {
    const { seq, qiBurst, critBurst, strikeFlash, shieldBurst } = props.fxSignal;
    if (seq === 0) {
      return;
    }
    const pool = poolRef.current;
    if (qiBurst) {
      const offset = (seq * 7) % 18;
      pool.spawn({
        kind: "qi_mote",
        x: 10 + offset,
        y: 34,
        vx: (offset - 9) * 0.6,
        vy: -24,
        lifetimeSec: 0.75,
        size: 2,
      });
    }
    if (critBurst) {
      for (let i = 0; i < 3; i += 1) {
        pool.spawn({
          kind: "crit_spark",
          x: 18 + i * 2,
          y: 20,
          vx: (i - 1) * 26,
          vy: -28 - i * 4,
          lifetimeSec: 0.55,
          size: 2,
        });
      }
    }
    if (strikeFlash) {
      for (let i = 0; i < 4; i += 1) {
        pool.spawn({
          kind: "lightning_arc",
          x: 14 + i * 4,
          y: 7 + (i % 2) * 3,
          vx: (i - 1.5) * 14,
          vy: 30,
          lifetimeSec: 0.32,
          size: 2,
        });
      }
    }
    if (shieldBurst) {
      for (let i = 0; i < 4; i += 1) {
        const angle = (Math.PI / 2) * i + 0.4;
        pool.spawn({
          kind: "shield_ring",
          x: 20 + Math.cos(angle) * 12,
          y: 22 + Math.sin(angle) * 12,
          vx: Math.cos(angle) * 8,
          vy: Math.sin(angle) * 8,
          lifetimeSec: 0.5,
          size: 2,
        });
      }
    }
  }, [props.fxSignal]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (canvas === null) {
      return;
    }
    canvas.width = LOGICAL_SIZE * PIXEL_DPR;
    canvas.height = LOGICAL_SIZE * PIXEL_DPR;
    const ctx = canvas.getContext("2d");
    if (ctx === null) {
      return;
    }

    ctx.setTransform(PIXEL_DPR, 0, 0, PIXEL_DPR, 0, 0);
    ctx.imageSmoothingEnabled = false;

    if (props.targetFps === 0) {
      return;
    }

    const reducedMotion = prefersReducedMotion();
    const minFrameMs = 1000 / props.targetFps;
    let rafId = 0;
    let lastDrawMs = 0;

    const frame = (nowMs: number) => {
      if (lastDrawMs === 0 || nowMs - lastDrawMs >= minFrameMs) {
        const dtSec = lastDrawMs === 0 ? 0.033 : (nowMs - lastDrawMs) / 1000;
        lastDrawMs = nowMs;
        poolRef.current.step(dtSec);
        drawInkCultivator(ctx, propsRef.current, nowMs / 1000, poolRef.current, reducedMotion);
      }
      rafId = globalThis.requestAnimationFrame(frame);
    };

    rafId = globalThis.requestAnimationFrame(frame);
    return () => {
      globalThis.cancelAnimationFrame(rafId);
    };
  }, [props.targetFps]);

  const clickable = props.onClick !== undefined;
  return (
    <button
      type="button"
      onClick={props.onClick}
      disabled={!clickable}
      title={props.interactiveTitle}
      aria-label={props.interactiveTitle ?? "修仙小人"}
      style={{
        width: `${LOGICAL_SIZE}px`,
        height: `${LOGICAL_SIZE}px`,
        padding: 0,
        margin: 0,
        border: "none",
        background: "transparent",
        cursor: clickable ? "pointer" : "grab",
        flexShrink: 0,
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
      }}
    >
      <canvas
        ref={canvasRef}
        style={{
          width: `${LOGICAL_SIZE}px`,
          height: `${LOGICAL_SIZE}px`,
          imageRendering: "pixelated",
          display: "block",
        }}
      />
    </button>
  );
}
