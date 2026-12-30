import { useCallback, useEffect, useRef, useState } from "react";
import type { EngineAction } from "../core/types";
import type { AppSnapshot, HudPreferences } from "../shared/bridge-contracts";
import { PermissionBanner } from "./components/PermissionBanner";
import type { PanelBridgeClient } from "./panel-bridge";
import { createPanelBridge } from "./panel-bridge";
import { MeritTab } from "./tabs/MeritTab";
import { NatalTab } from "./tabs/NatalTab";
import { SettingsTab } from "./tabs/SettingsTab";
import { usePanelTheme } from "./theme";
import type { PanelTabId } from "./view-model";
import { PANEL_TABS } from "./view-model";

export function CavePanel() {
  const theme = usePanelTheme();
  const bridgeRef = useRef<PanelBridgeClient | null>(null);
  const tabRefs = useRef<Partial<Record<PanelTabId, HTMLButtonElement | null>>>({});
  const [snapshot, setSnapshot] = useState<AppSnapshot | null>(null);
  const [activeTab, setActiveTab] = useState<PanelTabId>("natal");
  const [actionFeedback, setActionFeedback] = useState<string | null>(null);
  const [autostartEnabled, setAutostartEnabled] = useState<boolean | null>(null);

  useEffect(() => {
    const client = createPanelBridge((nextSnap) => {
      setSnapshot(nextSnap);
    });
    bridgeRef.current = client;

    let active = true;
    void client.start();
    void client.getAutostartEnabled().then((val) => {
      if (active) setAutostartEnabled(val);
    });

    return () => {
      active = false;
      client.dispose();
      bridgeRef.current = null;
    };
  }, []);

  useEffect(() => {
    const handleKey = (ev: KeyboardEvent) => {
      if (ev.defaultPrevented) {
        return;
      }
      if (ev.key === "Escape") {
        void bridgeRef.current?.hidePanel();
        return;
      }
      const target = ev.target;
      if (
        target instanceof HTMLInputElement ||
        target instanceof HTMLSelectElement ||
        target instanceof HTMLTextAreaElement
      ) {
        return;
      }
      if (ev.key === "ArrowLeft" || ev.key === "ArrowRight") {
        const idx = PANEL_TABS.findIndex((t) => t.id === activeTab);
        const step = ev.key === "ArrowRight" ? 1 : -1;
        const nextIdx = (idx + step + PANEL_TABS.length) % PANEL_TABS.length;
        const nextTab = PANEL_TABS[nextIdx];
        if (nextTab !== undefined) {
          setActiveTab(nextTab.id);
          if (target instanceof HTMLElement && target.getAttribute("role") === "tab") {
            tabRefs.current[nextTab.id]?.focus();
          }
        }
      }
    };
    globalThis.addEventListener("keydown", handleKey);
    return () => globalThis.removeEventListener("keydown", handleKey);
  }, [activeTab]);

  const handleEngineAction = useCallback((action: EngineAction) => {
    setActionFeedback(null);
    void bridgeRef.current?.sendCommand({ type: "ENGINE_ACTION", action }).then((ack) => {
      if (!ack.ok && ack.error !== undefined) {
        setActionFeedback(ack.error.message);
      }
    });
  }, []);

  const handleUpdatePreferences = useCallback((patch: Partial<HudPreferences>) => {
    void bridgeRef.current?.sendCommand({ type: "UPDATE_PREFERENCES", patch });
  }, []);

  const handleUpdateBossShortcut = useCallback(async (shortcut: string) => {
    const client = bridgeRef.current;
    if (client === null) {
      return { ok: false as const, error: "未连接到桌面运行时" };
    }
    return client.updateBossShortcut(shortcut);
  }, []);

  const handleToggleAutostart = useCallback(async (enabled: boolean) => {
    const client = bridgeRef.current;
    if (client === null) return;
    const next = await client.setAutostartEnabled(enabled);
    setAutostartEnabled(next);
  }, []);

  const handleToggleListenerPaused = useCallback(async (paused: boolean) => {
    await bridgeRef.current?.setListenerPaused(paused);
  }, []);

  const handleResetHudPosition = useCallback(async () => {
    await bridgeRef.current?.resetHudPosition();
  }, []);

  const handleImportSaveJson = useCallback(async (rawJson: string) => {
    const client = bridgeRef.current;
    if (client === null) {
      return { ok: false as const, error: "未连接到主浮窗运行时" };
    }
    const ack = await client.sendCommand({ type: "IMPORT_SAVE_JSON", rawJson });
    if (!ack.ok) {
      return { ok: false as const, error: ack.error?.message ?? "导入存档失败" };
    }
    return { ok: true as const };
  }, []);

  const handleOpenReleaseUrl = useCallback(async (url: string) => {
    const client = bridgeRef.current;
    if (client === null) return false;
    return client.openReleaseUrl(url);
  }, []);

  const handleResetSaveData = useCallback(async () => {
    await bridgeRef.current?.sendCommand({ type: "RESET_SAVE_DATA" });
  }, []);

  const handleRequestPermission = useCallback(() => {
    void bridgeRef.current?.requestInputPermission();
  }, []);

  return (
    <div
      style={{
        width: "360px",
        height: "260px",
        boxSizing: "border-box",
        background: theme.bg,
        color: theme.text,
        border: `1px solid ${theme.border}`,
        display: "flex",
        flexDirection: "column",
        overflow: "hidden",
      }}
    >
      <header
        data-tauri-drag-region
        style={{
          height: "34px",
          padding: "0 10px",
          borderBottom: `1px solid ${theme.border}`,
          display: "flex",
          alignItems: "center",
          justifyContent: "space-between",
          gap: "8px",
          flexShrink: 0,
          cursor: "grab",
        }}
      >
        <div style={{ display: "flex", alignItems: "center", gap: "8px" }}>
          <span data-tauri-drag-region style={{ fontSize: "12.5px", fontWeight: 700 }}>
            掌中洞府
          </span>
          <div role="tablist" aria-label="洞府功能页" style={{ display: "flex", gap: "3px" }}>
            {PANEL_TABS.map((tab) => {
              const selected = activeTab === tab.id;
              return (
                <button
                  key={tab.id}
                  id={`tab-${tab.id}`}
                  ref={(el) => {
                    tabRefs.current[tab.id] = el;
                  }}
                  type="button"
                  className="dc-tab"
                  role="tab"
                  aria-selected={selected}
                  aria-controls={`panel-${tab.id}`}
                  tabIndex={selected ? 0 : -1}
                  onClick={() => setActiveTab(tab.id)}
                  style={{
                    border: "none",
                    borderRadius: "5px",
                    padding: "3px 8px",
                    fontSize: "11px",
                    fontWeight: selected ? 600 : 400,
                    background: selected ? theme.accentBg : "transparent",
                    color: selected ? theme.accent : theme.textMuted,
                    cursor: "pointer",
                  }}
                >
                  {tab.label}
                </button>
              );
            })}
          </div>
        </div>

        <button
          type="button"
          className="dc-btn"
          title="收起 (Esc)"
          aria-label="收起掌中洞府"
          onClick={() => void bridgeRef.current?.hidePanel()}
          style={{
            border: `1px solid ${theme.border}`,
            borderRadius: "4px",
            background: theme.surface,
            color: theme.textMuted,
            fontSize: "11px",
            padding: "1px 6px",
            cursor: "pointer",
          }}
        >
          收起
        </button>
      </header>

      {snapshot !== null ? (
        <PermissionBanner
          status={snapshot.listenerStatus}
          theme={theme}
          onRequestPermission={handleRequestPermission}
        />
      ) : null}

      <main
        style={{
          flex: 1,
          minHeight: 0,
          overflowY: "auto",
          overflowX: "hidden",
          padding: "8px 10px",
          boxSizing: "border-box",
        }}
      >
        <div id={`panel-${activeTab}`} role="tabpanel" aria-labelledby={`tab-${activeTab}`}>
          {snapshot === null ? (
            <div
              style={{
                minHeight: "190px",
                display: "flex",
                flexDirection: "column",
                alignItems: "center",
                justifyContent: "center",
                gap: "8px",
                color: theme.textMuted,
                fontSize: "11.5px",
              }}
            >
              <span>正在与主浮窗同步修为快照…</span>
              <button
                type="button"
                onClick={() => void bridgeRef.current?.sendCommand({ type: "REQUEST_SNAPSHOT" })}
                style={{
                  border: `1px solid ${theme.border}`,
                  borderRadius: "4px",
                  background: theme.surface,
                  color: theme.text,
                  fontSize: "11px",
                  padding: "3px 8px",
                  cursor: "pointer",
                }}
              >
                重新同步
              </button>
            </div>
          ) : activeTab === "natal" ? (
            <NatalTab
              game={snapshot.game}
              theme={theme}
              feedback={actionFeedback}
              onEngineAction={handleEngineAction}
            />
          ) : activeTab === "merit" ? (
            <MeritTab game={snapshot.game} theme={theme} onEngineAction={handleEngineAction} />
          ) : (
            <SettingsTab
              snapshot={snapshot}
              theme={theme}
              autostartEnabled={autostartEnabled}
              onUpdatePreferences={handleUpdatePreferences}
              onUpdateBossShortcut={handleUpdateBossShortcut}
              onToggleAutostart={handleToggleAutostart}
              onToggleListenerPaused={handleToggleListenerPaused}
              onResetHudPosition={handleResetHudPosition}
              onImportSaveJson={handleImportSaveJson}
              onOpenReleaseUrl={handleOpenReleaseUrl}
              onResetSaveData={handleResetSaveData}
            />
          )}
        </div>
      </main>
    </div>
  );
}
