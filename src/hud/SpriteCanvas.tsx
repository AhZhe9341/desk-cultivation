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
  if (isAscensionReady) return "#e5c165";
  if (tier === "jindan") return "#dfb15b";
  if (tier === "zhuji") return "#7bc4d8";
  return "#64c2a6";
}

function drawInkCultivator(
  ctx: CanvasRenderingContext2D,
  props: SpriteCanvasProps,
  timeSec: number,
  pool: FxPool,
): void {
  ctx.clearRect(0, 0, LOGICAL_SIZE, LOGICAL_SIZE);
  const trim = trimColorForTier(props.tier, props.isAscensionReady);

  // Subtle vertical breathing bob (slower in meditation)
  const bobSpeed = props.isMeditating ? 1.8 : 4.2;
  const bobAmp = props.isTribulation ? 0.6 : 1.1;
  const bobY = Math.round(Math.sin(timeSec * bobSpeed) * bobAmp);

  // 1. Storm cloud overhead during tribulation
  if (props.isTribulation) {
    ctx.fillStyle = "rgba(38, 43, 56, 0.9)";
    ctx.fillRect(6, 2, 28, 6);
    ctx.fillRect(10, 0, 20, 4);
    ctx.fillStyle = "rgba(224, 152, 74, 0.75)";
    const boltPhase = Math.floor(timeSec * 8) % 3;
    if (boltPhase === 0) {
      ctx.fillRect(19, 8, 2, 4);
      ctx.fillRect(17, 12, 2, 3);
    }
  }

  // 2. Meditation lotus aura halo
  if (props.isMeditating && !props.isTribulation) {
    const pulse = 0.22 + 0.14 * Math.sin(timeSec * 2.2);
    ctx.strokeStyle = `rgba(100, 194, 166, ${pulse.toFixed(2)})`;
    ctx.lineWidth = 1.25;
    ctx.beginPath();
    ctx.arc(20, 24 + bobY, 13, 0, Math.PI * 2);
    ctx.stroke();
  }

  // 3. Shield dome during tribulation
  if (props.isShieldActive) {
    ctx.strokeStyle = "rgba(116, 219, 190, 0.85)";
    ctx.fillStyle = "rgba(100, 194, 166, 0.16)";
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.arc(20, 22 + bobY, 15, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
  }

  // 4. Pixel-crisp ink cultivator body (centered at x=20)
  const baseY = 12 + bobY;

  // Hair bun + hair pin
  ctx.fillStyle = "#14161a";
  ctx.fillRect(17, baseY - 2, 6, 3);
  ctx.fillStyle = trim;
  ctx.fillRect(15, baseY - 1, 10, 1);

  // Head (warm rice-paper tone, slightly flushed if agitated)
  ctx.fillStyle = props.isAgitated ? "#f2d6c4" : "#efe6d5";
  ctx.fillRect(15, baseY + 1, 10, 8);

  // Eyes (closed serene dashes in meditation, open dots otherwise)
  ctx.fillStyle = "#1b1d22";
  if (props.isMeditating || props.isInjured) {
    ctx.fillRect(17, baseY + 4, 2, 1);
    ctx.fillRect(21, baseY + 4, 2, 1);
  } else {
    ctx.fillRect(17, baseY + 4, 2, 2);
    ctx.fillRect(21, baseY + 4, 2, 2);
  }

  // Ink Daoist robe & crossed sleeves
  ctx.fillStyle = props.isInjured ? "#3e3736" : "#252b34";
  ctx.fillRect(12, baseY + 9, 16, 11);
  ctx.fillRect(10, baseY + 15, 20, 6);

  // Jade / gold collar & belt sash
  ctx.fillStyle = props.isInjured ? "#c98b5b" : trim;
  ctx.fillRect(18, baseY + 9, 4, 4);
  ctx.fillRect(13, baseY + 14, 14, 2);

  // Floating miniature flying sword on active stance (non-meditating, non-injured)
  if (!props.isMeditating && !props.isInjured) {
    const swordLift = Math.round(Math.sin(timeSec * 6.5) * 1.5);
    ctx.fillStyle = "#ece7dc";
    ctx.fillRect(32, baseY + 5 + swordLift, 2, 10);
    ctx.fillStyle = trim;
    ctx.fillRect(30, baseY + 13 + swordLift, 6, 1.5);
  }

  // Agitated steam puffs above head
  if (props.isAgitated) {
    const puffOffset = Math.floor(timeSec * 6) % 4;
    ctx.fillStyle = "rgba(235, 138, 92, 0.85)";
    ctx.fillRect(12, baseY - 3 - puffOffset, 2, 2);
    ctx.fillRect(26, baseY - 4 - ((puffOffset + 2) % 4), 2, 2);
  }

  // 5. Render pooled particles (zero allocations)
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

  // Spawn pooled particles on state event signals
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

  // Adaptive 30 / 10 / 0 fps animation loop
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

    // 0 fps when hidden: draw nothing and schedule zero rAF callbacks.
    if (props.targetFps === 0) {
      return;
    }

    const minFrameMs = 1000 / props.targetFps;
    let rafId = 0;
    let lastDrawMs = 0;

    const frame = (nowMs: number) => {
      if (lastDrawMs === 0 || nowMs - lastDrawMs >= minFrameMs) {
        const dtSec = lastDrawMs === 0 ? 0.033 : (nowMs - lastDrawMs) / 1000;
        lastDrawMs = nowMs;
        poolRef.current.step(dtSec);
        drawInkCultivator(ctx, propsRef.current, nowMs / 1000, poolRef.current);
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
