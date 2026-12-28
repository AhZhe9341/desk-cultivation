import { useMemo, useState } from "react";
import type { GameState } from "../../core/types";
import type { MeritExportMethod } from "../../share";
import {
  buildMeritCardInputFromState,
  buildMeritCardModel,
  exportMeritCard,
  renderMeritCardPreviewUrl,
} from "../../share";
import type { PanelTheme } from "../theme";

export interface MeritTabProps {
  readonly game: GameState;
  readonly theme: PanelTheme;
}

export function MeritTab(props: MeritTabProps) {
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);

  const model = useMemo(
    () => buildMeritCardModel(buildMeritCardInputFromState(props.game)),
    [props.game],
  );

  const previewUrl = useMemo(() => {
    const rendered = renderMeritCardPreviewUrl(model);
    return rendered.ok ? rendered.value : null;
  }, [model]);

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
    <div style={{ display: "flex", flexDirection: "column", gap: "8px" }}>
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
          <div
            style={{
              width: "92px",
              flexShrink: 0,
              borderRadius: "6px",
              overflow: "hidden",
              border: `1px solid ${props.theme.border}`,
              background: "#f4efe6",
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
          </div>
        ) : null}
      </div>

      <div style={{ display: "flex", alignItems: "center", gap: "6px" }}>
        <button
          type="button"
          disabled={busy}
          onClick={() => void handleExport("clipboard")}
          style={{
            flex: 1,
            border: "none",
            borderRadius: "6px",
            background: props.theme.accent,
            color: "#ffffff",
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
    </div>
  );
}
