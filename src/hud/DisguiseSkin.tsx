import type { CSSProperties } from "react";
import { useEffect, useState } from "react";
import type { DisguiseSkinId } from "../shared/bridge-contracts";
import { computeDisguiseMetrics } from "./format";
import { CaveIcon, ClickThroughIcon, DisguiseIcon, SoundIcon } from "./HudIcons";

export interface DisguiseSkinProps {
  readonly skin: DisguiseSkinId;
  readonly opacity: number;
  readonly recentPulses: readonly number[];
  readonly tribulationProgressRatio: number | null;
  readonly isClickThroughLocked: boolean;
  readonly isMuted: boolean;
  readonly hovered: boolean;
  readonly onTogglePanel: () => void;
  readonly onToggleClickThrough: () => void;
  readonly onToggleDisguise: () => void;
  readonly onToggleMute: () => void;
}

function useSystemLightTheme(): boolean {
  const [isLight, setIsLight] = useState<boolean>(() => {
    if (typeof globalThis.matchMedia !== "function") {
      return false;
    }
    return globalThis.matchMedia("(prefers-color-scheme: light)").matches;
  });

  useEffect(() => {
    if (typeof globalThis.matchMedia !== "function") {
      return;
    }
    const query = globalThis.matchMedia("(prefers-color-scheme: light)");
    const listener = (ev: MediaQueryListEvent) => setIsLight(ev.matches);
    query.addEventListener("change", listener);
    return () => query.removeEventListener("change", listener);
  }, []);

  return isLight;
}

/**
 * Neutral workplace camouflage strip (`monitor` / `ide` / `terminal`).
 * Purely visual camouflage: zero cultivation terms, zero numerical modifiers.
 */
export function DisguiseSkin(props: DisguiseSkinProps) {
  const isLight = useSystemLightTheme();
  const metrics = computeDisguiseMetrics(props.recentPulses);

  const bgRgb =
    props.skin === "terminal"
      ? isLight
        ? "246, 247, 249"
        : "20, 23, 28"
      : props.skin === "ide"
        ? isLight
          ? "241, 245, 249"
          : "26, 30, 38"
        : isLight
          ? "243, 244, 246"
          : "30, 33, 39";
  const bg = `rgba(${bgRgb}, ${props.opacity})`;
  const trayBg = `rgba(${bgRgb}, ${Math.min(1, props.opacity + 0.12)})`;
  const border = isLight ? "rgba(148, 163, 184, 0.62)" : "rgba(115, 124, 138, 0.48)";
  const textMain = isLight ? "#1f2937" : "#d5dae2";
  const textMuted = isLight ? "#4b5563" : "#9aa3b2";
  const accentLine =
    props.skin === "ide"
      ? isLight
        ? "#2563eb"
        : "#60a5fa"
      : props.skin === "terminal"
        ? isLight
          ? "#15803d"
          : "#4ade80"
        : isLight
          ? "#6b7280"
          : "#9aa3b2";
  const areaColor = isLight ? "rgba(107, 114, 128, 0.14)" : "rgba(154, 163, 178, 0.16)";
  const gridColor = isLight ? "rgba(156, 163, 175, 0.35)" : "rgba(115, 124, 138, 0.25)";

  const width = 56;
  const height = 18;
  const stepX = width / Math.max(1, metrics.sparkline.length - 1);
  const points = metrics.sparkline.map((val, idx) => {
    const x = (idx * stepX).toFixed(1);
    const y = (height - val * (height - 3) - 1.5).toFixed(1);
    return `${x},${y}`;
  });
  const polylinePoints = points.join(" ");
  const areaPoints = `0,${height} ${polylinePoints} ${width},${height}`;

  const btnStyle = (active: boolean): CSSProperties => ({
    width: "21px",
    height: "21px",
    padding: 0,
    display: "inline-flex",
    alignItems: "center",
    justifyContent: "center",
    border: `1px solid ${border}`,
    borderRadius: "4px",
    background: active
      ? isLight
        ? "rgba(55, 65, 81, 0.16)"
        : "rgba(255, 255, 255, 0.18)"
      : isLight
        ? "rgba(255, 255, 255, 0.82)"
        : "rgba(42, 46, 54, 0.9)",
    color: textMain,
    cursor: "pointer",
  });

  return (
    <div
      data-tauri-drag-region
      style={{
        position: "relative",
        overflow: "hidden",
        width: "252px",
        height: "42px",
        borderRadius: props.skin === "ide" ? "6px" : "8px",
        background: bg,
        border: `1px solid ${border}`,
        color: textMain,
        display: "flex",
        alignItems: "center",
        justifyContent: "space-between",
        padding: "0 9px",
        boxSizing: "border-box",
        cursor: "grab",
        fontFamily: 'Consolas, "Cascadia Mono", ui-monospace, monospace',
      }}
    >
      {props.skin === "ide" ? (
        <div
          data-tauri-drag-region
          style={{
            display: "flex",
            flexDirection: "column",
            gap: "2px",
            minWidth: 0,
            fontVariantNumeric: "tabular-nums",
          }}
        >
          <div
            data-tauri-drag-region
            style={{ display: "flex", alignItems: "center", gap: "6px", fontSize: "10.5px" }}
          >
            <span
              data-tauri-drag-region
              style={{
                width: "6px",
                height: "6px",
                borderRadius: "50%",
                background: accentLine,
                flexShrink: 0,
              }}
            />
            <span data-tauri-drag-region style={{ fontWeight: 600 }}>
              main* · TS 7.1
            </span>
            <span data-tauri-drag-region style={{ color: textMuted }}>
              0 Err
            </span>
          </div>
          <span
            data-tauri-drag-region
            style={{ fontSize: "9.5px", color: textMuted, whiteSpace: "nowrap" }}
          >
            Ln {metrics.lineNumber}, Col {metrics.colNumber} · UTF-8 · LF
          </span>
        </div>
      ) : props.skin === "terminal" ? (
        <div
          data-tauri-drag-region
          style={{
            display: "flex",
            flexDirection: "column",
            gap: "2px",
            minWidth: 0,
            fontVariantNumeric: "tabular-nums",
          }}
        >
          <span
            data-tauri-drag-region
            style={{ fontSize: "10.5px", fontWeight: 600, whiteSpace: "nowrap" }}
          >
            <span style={{ color: accentLine }}>$</span> watch --check ·{" "}
            {metrics.isActive ? "sync" : "idle"}
          </span>
          <span
            data-tauri-drag-region
            style={{ fontSize: "9.5px", color: textMuted, whiteSpace: "nowrap" }}
          >
            ok · {metrics.latencyMs}ms · 0 warnings
          </span>
        </div>
      ) : (
        <div
          data-tauri-drag-region
          style={{ display: "flex", alignItems: "center", gap: "8px", minWidth: 0 }}
        >
          <svg
            width={width}
            height={height}
            viewBox={`0 0 ${width} ${height}`}
            aria-hidden="true"
            style={{ flexShrink: 0, pointerEvents: "none" }}
          >
            <line x1="0" y1={height / 2} x2={width} y2={height / 2} stroke={gridColor} />
            <polygon fill={areaColor} points={areaPoints} />
            <polyline
              fill="none"
              stroke={accentLine}
              strokeWidth="1.4"
              strokeLinejoin="round"
              points={polylinePoints}
            />
          </svg>
          <div
            data-tauri-drag-region
            style={{
              display: "flex",
              flexDirection: "column",
              lineHeight: 1.25,
              fontVariantNumeric: "tabular-nums",
            }}
          >
            <span data-tauri-drag-region style={{ fontSize: "11px", fontWeight: 600 }}>
              CPU {String(metrics.cpuPct).padStart(2, "0")}% · RAM {metrics.ramPct}%
            </span>
            <span data-tauri-drag-region style={{ fontSize: "9.5px", color: textMuted }}>
              NET 0.4 KB/s · {metrics.isActive ? "SYNC" : "IDLE"}
            </span>
          </div>
        </div>
      )}

      <div
        style={{
          position: "absolute",
          right: "4px",
          top: "50%",
          transform: "translateY(-50%)",
          display: "flex",
          alignItems: "center",
          gap: "3px",
          padding: "3px 4px 3px 16px",
          borderRadius: "6px",
          background: `linear-gradient(90deg, rgba(${bgRgb}, 0) 0%, ${trayBg} 24%)`,
          opacity: props.hovered ? 1 : 0,
          pointerEvents: props.hovered ? "auto" : "none",
          transition: "opacity 140ms ease",
        }}
      >
        <button
          type="button"
          className="dc-hud-btn"
          title="打开控制面板"
          aria-label="打开控制面板"
          onClick={props.onTogglePanel}
          style={btnStyle(false)}
        >
          <CaveIcon />
        </button>
        <button
          type="button"
          className="dc-hud-btn"
          title={props.isClickThroughLocked ? "解除鼠标穿透锁" : "锁定鼠标穿透"}
          aria-label={props.isClickThroughLocked ? "解除鼠标穿透锁" : "锁定鼠标穿透"}
          onClick={props.onToggleClickThrough}
          style={btnStyle(props.isClickThroughLocked)}
        >
          <ClickThroughIcon locked={props.isClickThroughLocked} />
        </button>
        <button
          type="button"
          className="dc-hud-btn"
          title="退出伪装视图"
          aria-label="退出伪装视图"
          onClick={props.onToggleDisguise}
          style={btnStyle(true)}
        >
          <DisguiseIcon active />
        </button>
        <button
          type="button"
          className="dc-hud-btn"
          title={props.isMuted ? "取消静音" : "静音"}
          aria-label={props.isMuted ? "取消静音" : "静音"}
          onClick={props.onToggleMute}
          style={btnStyle(!props.isMuted)}
        >
          <SoundIcon muted={props.isMuted} />
        </button>
      </div>

      {props.tribulationProgressRatio !== null ? (
        <div
          style={{
            position: "absolute",
            left: 0,
            bottom: 0,
            height: "1.5px",
            width: `${Math.min(100, Math.max(0, props.tribulationProgressRatio * 100))}%`,
            background: accentLine,
            opacity: 0.75,
          }}
        />
      ) : null}
    </div>
  );
}
