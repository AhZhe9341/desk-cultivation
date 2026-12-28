import type { CSSProperties } from "react";
import { useEffect, useState } from "react";
import { computeDisguiseMetrics } from "./format";
import { CaveIcon, ClickThroughIcon, DisguiseIcon, SoundIcon } from "./HudIcons";

export interface DisguiseSkinProps {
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
 * Neutral system-monitor disguise strip (`CPU / RAM` sparkline).
 * Purely visual camouflage: zero cultivation terms, zero numerical modifiers.
 */
export function DisguiseSkin(props: DisguiseSkinProps) {
  const isLight = useSystemLightTheme();
  const metrics = computeDisguiseMetrics(props.recentPulses);

  const bgRgb = isLight ? "243, 244, 246" : "30, 33, 39";
  const bg = `rgba(${bgRgb}, ${props.opacity})`;
  const trayBg = `rgba(${bgRgb}, ${Math.min(1, props.opacity + 0.1)})`;
  const border = isLight ? "rgba(156, 163, 175, 0.6)" : "rgba(115, 124, 138, 0.45)";
  const textMain = isLight ? "#374151" : "#cfd4dc";
  const textMuted = isLight ? "#6b7280" : "#8b93a0";
  const lineColor = isLight ? "#6b7280" : "#9aa3b2";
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
        ? "rgba(255, 255, 255, 0.72)"
        : "rgba(42, 46, 54, 0.85)",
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
        borderRadius: "8px",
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
            stroke={lineColor}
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
            NET 0.4 KB/s · IDLE
          </span>
        </div>
      </div>

      <div
        style={{
          position: "absolute",
          right: "4px",
          top: "50%",
          transform: "translateY(-50%)",
          display: "flex",
          alignItems: "center",
          gap: "3px",
          padding: "3px 4px 3px 14px",
          borderRadius: "6px",
          background: `linear-gradient(90deg, rgba(${bgRgb}, 0) 0%, ${trayBg} 20%)`,
          opacity: props.hovered ? 1 : 0,
          pointerEvents: props.hovered ? "auto" : "none",
          transition: "opacity 140ms ease",
        }}
      >
        <button
          type="button"
          title="打开控制面板"
          aria-label="打开控制面板"
          onClick={props.onTogglePanel}
          style={btnStyle(false)}
        >
          <CaveIcon />
        </button>
        <button
          type="button"
          title="切换鼠标穿透"
          aria-label="切换鼠标穿透"
          onClick={props.onToggleClickThrough}
          style={btnStyle(props.isClickThroughLocked)}
        >
          <ClickThroughIcon locked={props.isClickThroughLocked} />
        </button>
        <button
          type="button"
          title="退出监控视图"
          aria-label="退出监控视图"
          onClick={props.onToggleDisguise}
          style={btnStyle(true)}
        >
          <DisguiseIcon active />
        </button>
        <button
          type="button"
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
            background: lineColor,
            opacity: 0.75,
          }}
        />
      ) : null}
    </div>
  );
}
