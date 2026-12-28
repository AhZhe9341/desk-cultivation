import type { CSSProperties } from "react";
import { useEffect, useRef, useState } from "react";
import { getCurrentStage } from "../core/tribulation";
import type { AppSnapshot } from "../shared/bridge-contracts";
import type { ListenerStatus, LogicalRect } from "../shared/ipc-contracts";
import { DisguiseSkin } from "./DisguiseSkin";
import { formatHudSubline, formatShortRealm } from "./format";
import { CaveIcon, ClickThroughIcon, DisguiseIcon, SoundIcon } from "./HudIcons";
import type { TargetFps } from "./runtime";
import { SpriteCanvas } from "./SpriteCanvas";

export interface FloatBarFxSignal {
  readonly seq: number;
  readonly qiBurst: boolean;
  readonly critBurst: boolean;
  readonly strikeFlash: boolean;
  readonly shieldBurst: boolean;
}

export interface FloatBarProps {
  readonly snapshot: AppSnapshot;
  readonly targetFps: TargetFps;
  readonly recentPulses: readonly number[];
  readonly fxSignal: FloatBarFxSignal;
  readonly showFirstLaunchHint: boolean;
  readonly onDismissHint: () => void;
  readonly onReportHitboxes: (rects: readonly LogicalRect[]) => void;
  readonly onTogglePanel: () => void;
  readonly onToggleClickThrough: () => void;
  readonly onToggleDisguise: () => void;
  readonly onToggleMute: () => void;
  readonly onActivateShield: () => void;
  readonly onRetryTribulation: () => void;
  readonly onClickOrb: (orbId: string) => void;
}

const HITBOX_PAD_PX = 2;

function statusDotColor(status: ListenerStatus): string {
  if (status.state === "ACTIVE") return "#64c2a6";
  if (status.state === "PAUSED") return "#8a929e";
  return "#e0a958";
}

export function FloatBar(props: FloatBarProps) {
  const { snapshot } = props;
  const { game, preferences, listenerStatus } = snapshot;
  const [hovered, setHovered] = useState(false);
  const capsuleRef = useRef<HTMLDivElement | null>(null);

  // Measure capsule hitbox and report to Rust dynamic click-through controller
  useEffect(() => {
    const report = () => {
      const el = capsuleRef.current;
      if (el === null) {
        return;
      }
      const bounds = el.getBoundingClientRect();
      if (bounds.width <= 0 || bounds.height <= 0) {
        return;
      }
      props.onReportHitboxes([
        {
          x: Math.max(0, bounds.left - HITBOX_PAD_PX),
          y: Math.max(0, bounds.top - HITBOX_PAD_PX),
          width: bounds.width + HITBOX_PAD_PX * 2,
          height: bounds.height + HITBOX_PAD_PX * 2,
        },
      ]);
    };

    report();
    const observer = new ResizeObserver(report);
    if (capsuleRef.current !== null) {
      observer.observe(capsuleRef.current);
    }
    return () => observer.disconnect();
  }, [props.onReportHitboxes]);

  // Track pointer hover & keyboard focus-within for micro-bar visibility, plus hint dismissal
  useEffect(() => {
    const el = capsuleRef.current;
    if (el === null) {
      return;
    }
    const onEnter = () => setHovered(true);
    const onLeave = () => setHovered(false);
    const onFocusIn = () => setHovered(true);
    const onFocusOut = (ev: FocusEvent) => {
      const next = ev.relatedTarget;
      if (!(next instanceof Node) || !el.contains(next)) {
        setHovered(false);
      }
    };
    const onPointerDown = () => {
      if (props.showFirstLaunchHint) {
        props.onDismissHint();
      }
    };

    el.addEventListener("mouseenter", onEnter);
    el.addEventListener("mouseleave", onLeave);
    el.addEventListener("focusin", onFocusIn);
    el.addEventListener("focusout", onFocusOut);
    el.addEventListener("pointerdown", onPointerDown);
    return () => {
      el.removeEventListener("mouseenter", onEnter);
      el.removeEventListener("mouseleave", onLeave);
      el.removeEventListener("focusin", onFocusIn);
      el.removeEventListener("focusout", onFocusOut);
      el.removeEventListener("pointerdown", onPointerDown);
    };
  }, [props.onDismissHint, props.showFirstLaunchHint]);

  const stage = getCurrentStage(game);
  const realmShort = formatShortRealm(stage.name, game.isAscensionReady);
  const subline = props.showFirstLaunchHint ? "敲字即纳气 · 悬停打开洞府" : formatHudSubline(game);

  const tribulationRatio =
    game.tribulation !== null
      ? Math.min(1, Math.max(0, game.tribulation.elapsedSec / game.tribulation.durationSec))
      : null;

  const progressPct =
    tribulationRatio !== null
      ? tribulationRatio * 100
      : Math.min(100, Math.max(0, (game.qi / stage.qiRequired) * 100));

  const canRetry =
    game.tribulation === null &&
    !game.isAscensionReady &&
    game.injuryRemainingSec === 0 &&
    game.qi >= stage.qiRequired;

  const handleSpriteClick =
    game.tribulation !== null
      ? () => {
          props.onDismissHint();
          props.onActivateShield();
        }
      : canRetry
        ? () => {
            props.onDismissHint();
            props.onRetryTribulation();
          }
        : undefined;

  const spriteTitle =
    game.tribulation !== null
      ? game.shieldCooldownSec > 0
        ? `法宝盾冷却中 (${Math.ceil(game.shieldCooldownSec)}s)`
        : "点击开启法宝盾 (-35% 劫雷)"
      : canRetry
        ? "点击重新渡劫"
        : `${stage.name} · 拖拽可移动`;

  const microBtnStyle = (active: boolean): CSSProperties => ({
    width: "22px",
    height: "22px",
    padding: 0,
    display: "inline-flex",
    alignItems: "center",
    justifyContent: "center",
    border: active ? "1px solid rgba(100, 194, 166, 0.75)" : "1px solid rgba(244, 239, 230, 0.18)",
    borderRadius: "5px",
    background: active ? "rgba(53, 93, 82, 0.92)" : "rgba(32, 36, 44, 0.9)",
    color: active ? "#aef0da" : "#ece7dc",
    cursor: "pointer",
    transition: "background 120ms ease, border-color 120ms ease",
  });

  return (
    <div
      style={{
        width: "280px",
        height: "56px",
        boxSizing: "border-box",
        background: "transparent",
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
      }}
    >
      <div ref={capsuleRef} style={{ display: "inline-flex" }}>
        {preferences.isDisguised ? (
          <DisguiseSkin
            opacity={preferences.opacity}
            recentPulses={props.recentPulses}
            tribulationProgressRatio={tribulationRatio}
            isClickThroughLocked={preferences.isClickThroughLocked}
            isMuted={preferences.isMuted}
            hovered={hovered}
            onTogglePanel={props.onTogglePanel}
            onToggleClickThrough={props.onToggleClickThrough}
            onToggleDisguise={props.onToggleDisguise}
            onToggleMute={props.onToggleMute}
          />
        ) : (
          <div
            data-tauri-drag-region
            style={{
              position: "relative",
              overflow: "hidden",
              width: "252px",
              height: "42px",
              borderRadius: "10px",
              background: `rgba(22, 25, 30, ${preferences.opacity})`,
              border:
                game.tribulation !== null
                  ? "1px solid rgba(224, 130, 86, 0.65)"
                  : "1px solid rgba(114, 189, 163, 0.42)",
              color: "#f4efe6",
              display: "flex",
              alignItems: "center",
              gap: "8px",
              padding: "0 10px 0 6px",
              boxSizing: "border-box",
              cursor: "grab",
            }}
          >
            {/* 1. 40x40 pixel ink-wash cultivator canvas */}
            <SpriteCanvas
              tier={stage.tier}
              isMeditating={game.isMeditating}
              isAgitated={game.isAgitated}
              isInjured={game.injuryRemainingSec > 0}
              isTribulation={game.tribulation !== null}
              isShieldActive={game.shieldActiveSec > 0}
              isAscensionReady={game.isAscensionReady}
              targetFps={props.targetFps}
              fxSignal={props.fxSignal}
              interactiveTitle={spriteTitle}
              {...(handleSpriteClick !== undefined ? { onClick: handleSpriteClick } : {})}
            />

            {/* 2. Compact realm badge & live status sub-line */}
            <div
              data-tauri-drag-region
              style={{
                flex: 1,
                minWidth: 0,
                display: "flex",
                flexDirection: "column",
                justifyContent: "center",
                gap: "1px",
              }}
            >
              <div
                data-tauri-drag-region
                style={{
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "space-between",
                  gap: "6px",
                }}
              >
                <div
                  data-tauri-drag-region
                  style={{ display: "flex", alignItems: "center", gap: "5px", minWidth: 0 }}
                >
                  <span
                    data-tauri-drag-region
                    title={`监听状态: ${listenerStatus.state}`}
                    style={{
                      width: "6px",
                      height: "6px",
                      borderRadius: "50%",
                      background: statusDotColor(listenerStatus),
                      flexShrink: 0,
                    }}
                  />
                  <span
                    data-tauri-drag-region
                    style={{
                      fontSize: "12px",
                      fontWeight: 600,
                      letterSpacing: "0.03em",
                      whiteSpace: "nowrap",
                    }}
                  >
                    {realmShort}
                  </span>
                </div>

                {/* 3. Clickable Spirit Orb / Inner Demon (only visible when spawned) */}
                {game.activeOrb !== null ? (
                  <button
                    type="button"
                    onClick={() => {
                      if (game.activeOrb !== null) {
                        props.onClickOrb(game.activeOrb.orbId);
                      }
                    }}
                    title={
                      game.activeOrb.kind === "spirit_orb"
                        ? "拾取灵珠 (+灵气 +灵石)"
                        : "点破心魔 (+灵气 +灵石)"
                    }
                    style={{
                      border: "none",
                      borderRadius: "999px",
                      padding: "1px 6px",
                      fontSize: "10px",
                      fontWeight: 600,
                      cursor: "pointer",
                      background:
                        game.activeOrb.kind === "spirit_orb"
                          ? "rgba(100, 194, 166, 0.25)"
                          : "rgba(208, 92, 76, 0.3)",
                      color: game.activeOrb.kind === "spirit_orb" ? "#9ef0d6" : "#ffbeb3",
                      flexShrink: 0,
                    }}
                  >
                    {game.activeOrb.kind === "spirit_orb" ? "✦灵珠" : "◈心魔"}
                  </button>
                ) : null}
              </div>

              <span
                data-tauri-drag-region
                style={{
                  fontSize: "10px",
                  fontVariantNumeric: "tabular-nums",
                  color: props.showFirstLaunchHint ? "#9ed8c6" : "#b9b4a8",
                  whiteSpace: "nowrap",
                  overflow: "hidden",
                  textOverflow: "ellipsis",
                }}
              >
                {subline}
              </span>
            </div>

            {/* 4. Hover-only 4 compact SVG icon buttons with soft left fade mask */}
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
                background:
                  "linear-gradient(90deg, rgba(22, 25, 30, 0) 0%, " +
                  `rgba(22, 25, 30, ${Math.min(1, preferences.opacity + 0.1)}) 18%)`,
                opacity: hovered ? 1 : 0,
                pointerEvents: hovered ? "auto" : "none",
                transition: "opacity 140ms ease",
              }}
            >
              <button
                type="button"
                title="掌中洞府"
                aria-label="打开掌中洞府"
                onClick={props.onTogglePanel}
                style={microBtnStyle(false)}
              >
                <CaveIcon />
              </button>
              <button
                type="button"
                title={preferences.isClickThroughLocked ? "已锁定穿透" : "鼠标全穿透锁"}
                aria-label="切换鼠标穿透"
                onClick={props.onToggleClickThrough}
                style={microBtnStyle(preferences.isClickThroughLocked)}
              >
                <ClickThroughIcon locked={preferences.isClickThroughLocked} />
              </button>
              <button
                type="button"
                title="一键监控伪装"
                aria-label="一键伪装"
                onClick={props.onToggleDisguise}
                style={microBtnStyle(preferences.isDisguised)}
              >
                <DisguiseIcon active={false} />
              </button>
              <button
                type="button"
                title={preferences.isMuted ? "已静音，点击开启音效" : "点击静音"}
                aria-label={preferences.isMuted ? "开启音效" : "静音"}
                onClick={props.onToggleMute}
                style={microBtnStyle(!preferences.isMuted)}
              >
                <SoundIcon muted={preferences.isMuted} />
              </button>
            </div>

            {/* Bottom 2.5px Qi / tribulation hairline progress bar */}
            <div
              style={{
                position: "absolute",
                left: 0,
                bottom: 0,
                height: "2.5px",
                width: `${progressPct}%`,
                background:
                  game.tribulation !== null
                    ? "#e08256"
                    : game.isAscensionReady
                      ? "#e5c165"
                      : "#64c2a6",
                transition: "width 120ms linear",
              }}
            />
          </div>
        )}
      </div>
    </div>
  );
}
