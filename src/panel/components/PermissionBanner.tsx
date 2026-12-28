import type { ListenerStatus } from "../../shared/ipc-contracts";
import type { PanelTheme } from "../theme";
import { presentListenerStatus } from "../view-model";

export interface PermissionBannerProps {
  readonly status: ListenerStatus;
  readonly theme: PanelTheme;
  readonly onRequestPermission: () => void;
}

export function PermissionBanner(props: PermissionBannerProps) {
  const presentation = presentListenerStatus(props.status);
  if (!presentation.showPermissionBanner) {
    return null;
  }

  return (
    <div
      role="status"
      style={{
        display: "flex",
        alignItems: "center",
        justifyContent: "space-between",
        gap: "8px",
        padding: "5px 10px",
        background: props.theme.warnBg,
        borderBottom: `1px solid ${props.theme.border}`,
        fontSize: "11px",
      }}
    >
      <div style={{ minWidth: 0, lineHeight: 1.35 }}>
        <strong style={{ color: props.theme.warn }}>需开启输入监控：</strong>
        <span style={{ color: props.theme.text }}>{presentation.detail}</span>
      </div>
      <button
        type="button"
        onClick={props.onRequestPermission}
        style={{
          flexShrink: 0,
          border: `1px solid ${props.theme.warn}`,
          borderRadius: "4px",
          background: "transparent",
          color: props.theme.warn,
          fontSize: "10.5px",
          fontWeight: 600,
          padding: "2px 7px",
          cursor: "pointer",
        }}
      >
        去系统设置授权
      </button>
    </div>
  );
}
