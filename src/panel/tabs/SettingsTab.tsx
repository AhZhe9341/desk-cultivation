import { useEffect, useState } from "react";
import { DISGUISE_SKINS } from "../../hud/preferences";
import type { AppSnapshot, DisguiseSkinId, HudPreferences } from "../../shared/bridge-contracts";
import type { ShortcutUpdateOutcome } from "../panel-bridge";
import type { PanelTheme } from "../theme";
import {
  formatRecordedShortcut,
  presentListenerStatus,
  validateBossShortcutInput,
} from "../view-model";

export interface SettingsTabProps {
  readonly snapshot: AppSnapshot;
  readonly theme: PanelTheme;
  readonly autostartEnabled: boolean | null;
  readonly onUpdatePreferences: (patch: Partial<HudPreferences>) => void;
  readonly onUpdateBossShortcut: (shortcut: string) => Promise<ShortcutUpdateOutcome>;
  readonly onToggleAutostart: (enabled: boolean) => Promise<void>;
  readonly onToggleListenerPaused: (paused: boolean) => Promise<void>;
  readonly onResetHudPosition: () => Promise<void>;
  readonly onResetSaveData: () => Promise<void>;
}

export function SettingsTab(props: SettingsTabProps) {
  const { preferences, listenerStatus, lastSaveError } = props.snapshot;
  const [shortcutDraft, setShortcutDraft] = useState(preferences.bossShortcut);
  const [shortcutFeedback, setShortcutFeedback] = useState<string | null>(null);
  const [confirmReset, setConfirmReset] = useState(false);

  useEffect(() => {
    setShortcutDraft(preferences.bossShortcut);
  }, [preferences.bossShortcut]);

  const statusInfo = presentListenerStatus(listenerStatus);

  const handleSaveShortcut = async () => {
    const validated = validateBossShortcutInput(shortcutDraft);
    if (!validated.ok || validated.normalized === undefined) {
      setShortcutFeedback(validated.error ?? "快捷键格式无效");
      return;
    }
    const applied = await props.onUpdateBossShortcut(validated.normalized);
    if (!applied.ok) {
      setShortcutFeedback(applied.error);
      return;
    }
    setShortcutFeedback(`老板键已更新：${applied.shortcut}`);
    props.onUpdatePreferences({ bossShortcut: applied.shortcut });
  };

  const rowStyle = {
    display: "flex",
    alignItems: "center",
    justifyContent: "space-between",
    gap: "8px",
    fontSize: "11px",
  } as const;

  const pillBtnStyle = (active: boolean) =>
    ({
      border: `1px solid ${active ? props.theme.accent : props.theme.border}`,
      borderRadius: "4px",
      background: active ? props.theme.accentBg : props.theme.surfaceAlt,
      color: active ? props.theme.accent : props.theme.text,
      fontSize: "10.5px",
      padding: "2px 7px",
      cursor: "pointer",
    }) as const;

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: "7px" }}>
      <div
        style={{
          padding: "7px 8px",
          borderRadius: "6px",
          background: props.theme.surface,
          border: `1px solid ${props.theme.border}`,
          display: "flex",
          flexDirection: "column",
          gap: "6px",
        }}
      >
        <div style={rowStyle}>
          <span>快速隐蔽</span>
          <div style={{ display: "flex", gap: "4px" }}>
            <button
              type="button"
              className="dc-btn"
              onClick={() => props.onUpdatePreferences({ isDisguised: !preferences.isDisguised })}
              style={pillBtnStyle(preferences.isDisguised)}
            >
              {preferences.isDisguised ? "伪装中" : "伪装皮肤"}
            </button>
            <button
              type="button"
              className="dc-btn"
              onClick={() =>
                props.onUpdatePreferences({
                  isClickThroughLocked: !preferences.isClickThroughLocked,
                })
              }
              style={pillBtnStyle(preferences.isClickThroughLocked)}
            >
              {preferences.isClickThroughLocked ? "穿透锁定" : "穿透未锁"}
            </button>
            <button
              type="button"
              className="dc-btn"
              onClick={() =>
                props.onUpdatePreferences({ autoHideFullscreen: !preferences.autoHideFullscreen })
              }
              style={pillBtnStyle(preferences.autoHideFullscreen)}
            >
              全屏避让
            </button>
          </div>
        </div>

        <div style={rowStyle}>
          <label htmlFor="disguise-skin-select">伪装样式</label>
          <select
            id="disguise-skin-select"
            value={preferences.disguiseSkin}
            onChange={(ev) =>
              props.onUpdatePreferences({ disguiseSkin: ev.target.value as DisguiseSkinId })
            }
            style={{
              background: props.theme.surfaceAlt,
              color: props.theme.text,
              border: `1px solid ${props.theme.border}`,
              borderRadius: "4px",
              fontSize: "10.5px",
              padding: "2px 6px",
            }}
          >
            {DISGUISE_SKINS.map((item) => (
              <option key={item.id} value={item.id}>
                {item.label}
              </option>
            ))}
          </select>
        </div>

        <div style={rowStyle}>
          <label htmlFor="hud-opacity-range" style={{ fontVariantNumeric: "tabular-nums" }}>
            透明度 ({Math.round(preferences.opacity * 100)}%)
          </label>
          <input
            id="hud-opacity-range"
            type="range"
            min={35}
            max={100}
            step={5}
            value={Math.round(preferences.opacity * 100)}
            onChange={(ev) => props.onUpdatePreferences({ opacity: Number(ev.target.value) / 100 })}
            style={{ width: "130px", accentColor: props.theme.accent }}
          />
        </div>

        <div style={rowStyle}>
          <label htmlFor="boss-shortcut-input" style={{ flexShrink: 0 }}>
            老板键
          </label>
          <div style={{ display: "flex", gap: "4px", flex: 1, justifyContent: "flex-end" }}>
            <input
              id="boss-shortcut-input"
              type="text"
              placeholder="按下组合键录入或手动输入"
              value={shortcutDraft}
              onKeyDown={(ev) => {
                const recorded = formatRecordedShortcut(ev);
                if (recorded !== null) {
                  ev.preventDefault();
                  setShortcutDraft(recorded);
                  setShortcutFeedback(null);
                }
              }}
              onChange={(ev) => {
                setShortcutDraft(ev.target.value);
                setShortcutFeedback(null);
              }}
              style={{
                width: "148px",
                background: props.theme.surfaceAlt,
                color: props.theme.text,
                border: `1px solid ${props.theme.border}`,
                borderRadius: "4px",
                fontSize: "10.5px",
                padding: "2px 6px",
              }}
            />
            <button
              type="button"
              className="dc-btn"
              onClick={() => void handleSaveShortcut()}
              style={pillBtnStyle(false)}
            >
              保存
            </button>
          </div>
        </div>
        {shortcutFeedback !== null ? (
          <div
            role="status"
            aria-live="polite"
            style={{ fontSize: "10px", color: props.theme.warn }}
          >
            {shortcutFeedback}
          </div>
        ) : null}
      </div>

      <div
        style={{
          padding: "7px 8px",
          borderRadius: "6px",
          background: props.theme.surface,
          border: `1px solid ${props.theme.border}`,
          display: "flex",
          flexDirection: "column",
          gap: "6px",
        }}
      >
        <div style={rowStyle}>
          <div style={{ display: "flex", alignItems: "center", gap: "4px" }}>
            <button
              type="button"
              className="dc-btn"
              onClick={() => props.onUpdatePreferences({ isMuted: !preferences.isMuted })}
              style={pillBtnStyle(!preferences.isMuted)}
            >
              {preferences.isMuted ? "已静音" : "音效开"}
            </button>
            <button
              type="button"
              className="dc-btn"
              disabled={preferences.isMuted}
              title="静音日常木鱼敲击，仅保留雷劫、破境、灵珠与奇遇提示音"
              onClick={() =>
                props.onUpdatePreferences({ sfxKeyEventsOnly: !preferences.sfxKeyEventsOnly })
              }
              style={{
                ...pillBtnStyle(!preferences.isMuted && preferences.sfxKeyEventsOnly),
                opacity: preferences.isMuted ? 0.55 : 1,
                cursor: preferences.isMuted ? "not-allowed" : "pointer",
              }}
            >
              仅关键事件
            </button>
          </div>
          <div style={{ display: "flex", alignItems: "center", gap: "4px" }}>
            <label
              htmlFor="hud-volume-range"
              style={{ color: props.theme.textMuted, fontVariantNumeric: "tabular-nums" }}
            >
              {Math.round(preferences.volume * 100)}%
            </label>
            <input
              id="hud-volume-range"
              aria-label="音效音量"
              type="range"
              min={0}
              max={100}
              step={5}
              disabled={preferences.isMuted}
              value={Math.round(preferences.volume * 100)}
              onChange={(ev) =>
                props.onUpdatePreferences({ volume: Number(ev.target.value) / 100 })
              }
              style={{ width: "78px", accentColor: props.theme.accent }}
            />
          </div>
        </div>

        <div style={rowStyle}>
          <span style={{ color: props.theme.textMuted }}>监听：{statusInfo.label}</span>
          <div style={{ display: "flex", gap: "4px" }}>
            <button
              type="button"
              className="dc-btn"
              onClick={() => void props.onToggleListenerPaused(listenerStatus.state !== "PAUSED")}
              style={pillBtnStyle(listenerStatus.state === "PAUSED")}
            >
              {listenerStatus.state === "PAUSED" ? "恢复监听" : "暂停监听"}
            </button>
            <button
              type="button"
              className="dc-btn"
              disabled={props.autostartEnabled === null}
              onClick={() => void props.onToggleAutostart(!(props.autostartEnabled ?? false))}
              style={pillBtnStyle(props.autostartEnabled === true)}
            >
              {props.autostartEnabled === true ? "自启已开" : "开机自启"}
            </button>
            <button
              type="button"
              className="dc-btn"
              onClick={() => void props.onResetHudPosition()}
              style={pillBtnStyle(false)}
            >
              归位
            </button>
          </div>
        </div>
      </div>

      <div
        style={{
          padding: "6px 8px",
          borderRadius: "6px",
          background: props.theme.surface,
          border: `1px solid ${props.theme.border}`,
          display: "flex",
          flexDirection: "column",
          gap: "5px",
        }}
      >
        <div style={{ fontSize: "10px", color: props.theme.textMuted }}>
          隐私承诺：仅计数发生次数，不读取键码/字符/窗口内容，零联网。
        </div>

        {lastSaveError !== null ? (
          <div style={{ fontSize: "10px", color: props.theme.warn }}>{lastSaveError}</div>
        ) : null}

        <div style={rowStyle}>
          <span style={{ color: props.theme.danger, fontSize: "10.5px" }}>
            {confirmReset ? "将清空境界、法宝与今日功德，不可撤销" : "危险操作"}
          </span>
          {confirmReset ? (
            <div style={{ display: "flex", gap: "4px" }}>
              <button
                type="button"
                className="dc-btn"
                onClick={() => {
                  setConfirmReset(false);
                  void props.onResetSaveData();
                }}
                style={{
                  border: "none",
                  borderRadius: "4px",
                  background: props.theme.danger,
                  color: props.theme.dangerText,
                  fontSize: "10.5px",
                  padding: "2px 7px",
                  cursor: "pointer",
                }}
              >
                确认清空
              </button>
              <button
                type="button"
                className="dc-btn"
                onClick={() => setConfirmReset(false)}
                style={pillBtnStyle(false)}
              >
                取消
              </button>
            </div>
          ) : (
            <button
              type="button"
              className="dc-btn"
              onClick={() => setConfirmReset(true)}
              style={{
                border: `1px solid ${props.theme.danger}`,
                borderRadius: "4px",
                background: props.theme.dangerBg,
                color: props.theme.danger,
                fontSize: "10.5px",
                padding: "2px 7px",
                cursor: "pointer",
              }}
            >
              重置存档
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
