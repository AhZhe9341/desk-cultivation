import { useEffect, useMemo, useRef, useState } from "react";
import type { EngineAction, GameState } from "../../core/types";
import type { MeritExportMethod } from "../../share";
import {
  buildMeritCardInputFromState,
  buildMeritCardModel,
  exportMeritCard,
  renderMeritCardPreviewUrl,
} from "../../share";
import type { PanelTheme } from "../theme";
import { buildAchievementsViewModel } from "../view-model";

export interface MeritTabProps {
  readonly game: GameState;
  readonly theme: PanelTheme;
  readonly onEngineAction: (action: EngineAction) => void;
}

const NOTICE_AUTO_CLEAR_MS = 3500;

export function MeritTab(props: MeritTabProps) {
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [zoomOpen, setZoomOpen] = useState(false);
  const [sealsOpen, setSealsOpen] = useState(false);
  const closePreviewRef = useRef<HTMLButtonElement | null>(null);
  const zoomTriggerRef = useRef<HTMLButtonElement | null>(null);
  const zoomDialogRef = useRef<HTMLDivElement | null>(null);
  const wasZoomOpenRef = useRef(false);

  const model = useMemo(
    () => buildMeritCardModel(buildMeritCardInputFromState(props.game)),
    [props.game],
  );
  const achievementsVm = useMemo(() => buildAchievementsViewModel(props.game), [props.game]);

  const previewUrl = useMemo(() => {
    const rendered = renderMeritCardPreviewUrl(model);
    return rendered.ok ? rendered.value : null;
  }, [model]);

  useEffect(() => {
    if (notice === null) return;
    const timer = globalThis.setTimeout(() => setNotice(null), NOTICE_AUTO_CLEAR_MS);
    return () => globalThis.clearTimeout(timer);
  }, [notice]);

  useEffect(() => {
    if (!zoomOpen) {
      if (wasZoomOpenRef.current) {
        wasZoomOpenRef.current = false;
        zoomTriggerRef.current?.focus();
      }
      return;
    }
    wasZoomOpenRef.current = true;
    closePreviewRef.current?.focus();
    const onKeyCapture = (ev: KeyboardEvent) => {
      if (ev.key === "Escape") {
        ev.preventDefault();
        setZoomOpen(false);
        return;
      }
      if (ev.key === "Tab" && zoomDialogRef.current !== null) {
        const focusables = Array.from(
          zoomDialogRef.current.querySelectorAll<HTMLElement>("button:not(:disabled)"),
        );
        if (focusables.length === 0) return;
        const first = focusables[0];
        const last = focusables[focusables.length - 1];
        if (ev.shiftKey && document.activeElement === first) {
          ev.preventDefault();
          last?.focus();
        } else if (!ev.shiftKey && document.activeElement === last) {
          ev.preventDefault();
          first?.focus();
        }
      }
    };
    globalThis.addEventListener("keydown", onKeyCapture, true);
    return () => globalThis.removeEventListener("keydown", onKeyCapture, true);
  }, [zoomOpen]);

  const handleExport = async (preferredMethod: MeritExportMethod) => {
    if (busy) return;
    setBusy(true);
    setNotice(null);
    const res = await exportMeritCard(model, { preferredMethod });
    setBusy(false);

    if (!res.ok) {
      setNotice(res.error.message);
      return;
    }
    if (res.value.method === "clipboard") {
      setNotice("已复制战报图片到剪贴板");
    } else if (res.value.fallbackFromClipboard) {
      setNotice(`剪贴板受限，已自动保存 ${res.value.filename}`);
    } else {
      setNotice(`已保存 ${res.value.filename}`);
    }
  };

  return (
    <div style={{ position: "relative", display: "flex", flexDirection: "column", gap: "8px" }}>
      <div style={{ display: "flex", gap: "8px", alignItems: "stretch" }}>
        <div
          style={{
            flex: 1,
            display: "grid",
            gridTemplateColumns: "1fr 1fr",
            gap: "5px",
          }}
        >
          {model.stats.map((item) => (
            <div
              key={item.label}
              style={{
                padding: "5px 7px",
                borderRadius: "6px",
                background: props.theme.surface,
                border: `1px solid ${props.theme.border}`,
              }}
            >
              <div style={{ fontSize: "10px", color: props.theme.textMuted }}>{item.label}</div>
              <div
                style={{
                  fontSize: "12.5px",
                  fontWeight: 600,
                  fontVariantNumeric: "tabular-nums",
                  marginTop: "2px",
                  whiteSpace: "nowrap",
                  overflow: "hidden",
                  textOverflow: "ellipsis",
                }}
              >
                {item.value}
              </div>
            </div>
          ))}
        </div>

        {previewUrl !== null ? (
          <button
            ref={zoomTriggerRef}
            type="button"
            className="dc-btn"
            title="点击放大预览战报"
            aria-label="放大预览今日修仙战报"
            onClick={() => setZoomOpen(true)}
            style={{
              position: "relative",
              width: "92px",
              flexShrink: 0,
              padding: 0,
              borderRadius: "6px",
              overflow: "hidden",
              border: `1px solid ${props.theme.border}`,
              background: "#f4efe6",
              cursor: "zoom-in",
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
            }}
          >
            <img
              src={previewUrl}
              alt="今日修仙战报预览"
              style={{ width: "100%", height: "100%", objectFit: "cover", display: "block" }}
            />
            <span
              style={{
                position: "absolute",
                right: "3px",
                bottom: "3px",
                padding: "0 4px",
                borderRadius: "3px",
                background: "rgba(22, 25, 30, 0.72)",
                color: "#f4efe6",
                fontSize: "9px",
                lineHeight: "14px",
              }}
            >
              预览
            </span>
          </button>
        ) : null}
      </div>

      <div
        style={{
          padding: "5px 8px",
          borderRadius: "6px",
          background: props.theme.surface,
          border: `1px solid ${props.theme.border}`,
          display: "flex",
          alignItems: "center",
          justifyContent: "space-between",
          gap: "8px",
          fontSize: "10px",
          fontVariantNumeric: "tabular-nums",
        }}
      >
        <div style={{ display: "flex", alignItems: "flex-end", gap: "3px", height: "18px" }}>
          {model.trendPoints.map((pt, idx) => (
            <span
              key={pt.dateKey}
              title={`${pt.shortLabel} · 灵气 ${pt.qiGained}`}
              style={{
                width: "6px",
                height: `${Math.max(3, Math.round(pt.ratio * 18))}px`,
                borderRadius: "1.5px",
                background:
                  idx === model.trendPoints.length - 1 ? props.theme.accent : props.theme.border,
                display: "inline-block",
              }}
            />
          ))}
        </div>
        <div
          style={{
            display: "flex",
            alignItems: "center",
            gap: "8px",
            color: props.theme.textMuted,
            whiteSpace: "nowrap",
            overflow: "hidden",
            textOverflow: "ellipsis",
          }}
        >
          <span>胜率 {model.lifetimeSummary.tribulationWinRateLabel}</span>
          <span>图鉴 {model.lifetimeSummary.collectionLabel}</span>
          <span>飞升 {model.lifetimeSummary.fastestAscensionLabel}</span>
        </div>
      </div>

      <div
        style={{
          padding: "5px 8px",
          borderRadius: "6px",
          background: props.theme.surface,
          border: `1px solid ${props.theme.border}`,
          display: "flex",
          flexDirection: "column",
          gap: "5px",
        }}
      >
        <div
          style={{
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            fontSize: "10.5px",
          }}
        >
          <span>
            成就印章 ({achievementsVm.unlockedCount}/{achievementsVm.totalCount}) · 当前：
            <strong style={{ color: props.theme.accent }}>{model.sealText}</strong>
          </span>
          <button
            type="button"
            className="dc-btn"
            aria-expanded={sealsOpen}
            onClick={() => setSealsOpen((v) => !v)}
            style={{
              border: `1px solid ${props.theme.border}`,
              borderRadius: "4px",
              background: props.theme.surfaceAlt,
              color: props.theme.text,
              fontSize: "10px",
              padding: "1px 6px",
              cursor: "pointer",
            }}
          >
            {sealsOpen ? "收起" : "选印章"}
          </button>
        </div>

        {sealsOpen ? (
          <div style={{ display: "flex", flexDirection: "column", gap: "4px" }}>
            <div style={{ display: "flex", flexWrap: "wrap", gap: "4px" }}>
              <button
                type="button"
                className="dc-btn"
                aria-pressed={achievementsVm.selectedSealId === null}
                onClick={() => props.onEngineAction({ type: "SELECT_MERIT_SEAL", sealId: null })}
                style={{
                  border: `1px solid ${
                    achievementsVm.selectedSealId === null ? props.theme.accent : props.theme.border
                  }`,
                  borderRadius: "4px",
                  background:
                    achievementsVm.selectedSealId === null
                      ? props.theme.accentBg
                      : props.theme.surfaceAlt,
                  color:
                    achievementsVm.selectedSealId === null
                      ? props.theme.accent
                      : props.theme.textMuted,
                  fontSize: "10px",
                  padding: "1px 6px",
                  cursor: "pointer",
                }}
              >
                自动印章
              </button>
              {achievementsVm.items.map((item) => (
                <button
                  key={item.id}
                  type="button"
                  className="dc-btn"
                  disabled={!item.unlocked}
                  aria-pressed={item.selected}
                  title={`${item.name}：${item.condition}`}
                  onClick={() =>
                    props.onEngineAction({ type: "SELECT_MERIT_SEAL", sealId: item.id })
                  }
                  style={{
                    border: `1px solid ${item.selected ? props.theme.accent : props.theme.border}`,
                    borderRadius: "4px",
                    background: item.selected ? props.theme.accentBg : props.theme.surfaceAlt,
                    color: item.selected
                      ? props.theme.accent
                      : item.unlocked
                        ? props.theme.text
                        : props.theme.textMuted,
                    fontSize: "10px",
                    padding: "1px 6px",
                    cursor: item.unlocked ? "pointer" : "not-allowed",
                    opacity: item.unlocked ? 1 : 0.48,
                  }}
                >
                  {item.unlocked ? item.sealText : `${item.name}(锁)`}
                </button>
              ))}
            </div>
          </div>
        ) : null}
      </div>

      <div style={{ display: "flex", alignItems: "center", gap: "6px" }}>
        <button
          type="button"
          className="dc-btn"
          disabled={busy}
          onClick={() => void handleExport("clipboard")}
          style={{
            flex: 1,
            border: "none",
            borderRadius: "6px",
            background: props.theme.accent,
            color: props.theme.accentText,
            fontSize: "11.5px",
            fontWeight: 600,
            padding: "6px 10px",
            cursor: busy ? "wait" : "pointer",
          }}
        >
          {busy ? "生成中…" : "生成并复制战报"}
        </button>
        <button
          type="button"
          className="dc-btn"
          disabled={busy}
          onClick={() => void handleExport("download")}
          style={{
            border: `1px solid ${props.theme.border}`,
            borderRadius: "6px",
            background: props.theme.surface,
            color: props.theme.text,
            fontSize: "11.5px",
            padding: "6px 10px",
            cursor: busy ? "wait" : "pointer",
          }}
        >
          另存 PNG
        </button>
      </div>

      <div
        role="status"
        aria-live="polite"
        style={{
          fontSize: "10.5px",
          color: notice !== null ? props.theme.accent : props.theme.textMuted,
          whiteSpace: "nowrap",
          overflow: "hidden",
          textOverflow: "ellipsis",
        }}
      >
        {notice ?? `${model.dateLabel} · ${model.headline}`}
      </div>

      {zoomOpen && previewUrl !== null ? (
        <div
          ref={zoomDialogRef}
          role="dialog"
          aria-modal="true"
          aria-label="战报高清预览"
          style={{
            position: "fixed",
            inset: 0,
            zIndex: 20,
            background: "rgba(14, 16, 20, 0.86)",
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            gap: "12px",
            padding: "12px",
            boxSizing: "border-box",
          }}
        >
          <img
            src={previewUrl}
            alt="今日修仙战报放大图"
            style={{
              maxHeight: "228px",
              maxWidth: "180px",
              borderRadius: "6px",
              border: "1px solid rgba(255, 255, 255, 0.22)",
              display: "block",
            }}
          />
          <div style={{ display: "flex", flexDirection: "column", gap: "6px" }}>
            <button
              type="button"
              className="dc-btn"
              disabled={busy}
              onClick={() => void handleExport("clipboard")}
              style={{
                border: "none",
                borderRadius: "5px",
                background: props.theme.accent,
                color: props.theme.accentText,
                fontSize: "11px",
                fontWeight: 600,
                padding: "5px 10px",
                cursor: busy ? "wait" : "pointer",
              }}
            >
              复制图片
            </button>
            <button
              type="button"
              className="dc-btn"
              disabled={busy}
              onClick={() => void handleExport("download")}
              style={{
                border: "1px solid rgba(255, 255, 255, 0.25)",
                borderRadius: "5px",
                background: "rgba(34, 38, 45, 0.92)",
                color: "#ece9e1",
                fontSize: "11px",
                padding: "5px 10px",
                cursor: busy ? "wait" : "pointer",
              }}
            >
              另存 PNG
            </button>
            <button
              ref={closePreviewRef}
              type="button"
              className="dc-btn"
              onClick={() => setZoomOpen(false)}
              style={{
                border: "1px solid rgba(255, 255, 255, 0.2)",
                borderRadius: "5px",
                background: "transparent",
                color: "#cfd4dc",
                fontSize: "11px",
                padding: "4px 10px",
                cursor: "pointer",
              }}
            >
              关闭 (Esc)
            </button>
          </div>
        </div>
      ) : null}
    </div>
  );
}
