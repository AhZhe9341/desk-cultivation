import type { CSSProperties } from "react";
import { useEffect, useState } from "react";
import { computeDisguiseMetrics } from "./format";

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

  const bg = isLight
    ? `rgba(243, 244, 246, ${props.opacity})`
    : `rgba(30, 33, 39, ${props.opacity})`;
  const border = isLight ? "rgba(156, 163, 175, 0.6)" : "rgba(115, 124, 138, 0.45)";
  const textMain = isLight ? "#374151" : "#cfd4dc";
  const textMuted = isLight ? "#6b7280" : "#8b93a0";
  const lineColor = isLight ? "#6b7280" : "#9aa3b2";

  const width = 56;
  const height = 18;
  const stepX = width / Math.max(1, metrics.sparkline.length - 1);
  const polylinePoints = metrics.sparkline
    .map((val, idx) => {
      const x = (idx * stepX).toFixed(1);
      const y = (height - val * (height - 2) - 1).toFixed(1);
      return `${x},${y}`;
    })
    .join(" ");

  const btnStyle = (active: boolean): CSSProperties => ({
    border: `1px solid ${border}`,
    borderRadius: "4px",
    background: active
      ? isLight
        ? "rgba(55, 65, 81, 0.16)"
        : "rgba(255, 255, 255, 0.18)"
      : "transparent",
    color: textMain,
    fontSize: "10px",
    padding: "1px 4px",
    lineHeight: "14px",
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
          <polyline fill="none" stroke={lineColor} strokeWidth="1.4" points={polylinePoints} />
        </svg>
        <div
          data-tauri-drag-region
          style={{ display: "flex", flexDirection: "column", lineHeight: 1.25 }}
        >
          <span data-tauri-drag-region style={{ fontSize: "11px", fontWeight: 600 }}>
            CPU {metrics.cpuPct}% · RAM {metrics.ramPct}%
          </span>
          <span data-tauri-drag-region style={{ fontSize: "9.5px", color: textMuted }}>
            NET 0.4 KB/s · IDLE
          </span>
        </div>
      </div>

      <div
        style={{
          position: "absolute",
          right: "6px",
          top: "50%",
          transform: "translateY(-50%)",
          display: "flex",
          alignItems: "center",
          gap: "3px",
          padding: "2px 4px",
          borderRadius: "6px",
          background: bg,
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
          面
        </button>
        <button
          type="button"
          title="切换鼠标穿透"
          aria-label="切换鼠标穿透"
          onClick={props.onToggleClickThrough}
          style={btnStyle(props.isClickThroughLocked)}
        >
          穿
        </button>
        <button
          type="button"
          title="退出监控视图"
          aria-label="退出监控视图"
          onClick={props.onToggleDisguise}
          style={btnStyle(true)}
        >
          还
        </button>
        <button
          type="button"
          title={props.isMuted ? "取消静音" : "静音"}
          aria-label={props.isMuted ? "取消静音" : "静音"}
          onClick={props.onToggleMute}
          style={btnStyle(!props.isMuted)}
        >
          {props.isMuted ? "静" : "音"}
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
