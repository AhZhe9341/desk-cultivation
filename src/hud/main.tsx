import { StrictMode, useCallback, useEffect, useRef, useState } from "react";
import { createRoot } from "react-dom/client";
import type { EngineEvent } from "../core/types";
import type { AppSnapshot } from "../shared/bridge-contracts";
import type { LogicalRect } from "../shared/ipc-contracts";
import type { FloatBarFxSignal } from "./FloatBar";
import { FloatBar } from "./FloatBar";
import type { TargetFps } from "./runtime";
import { FPS_ACTIVE, FPS_HIDDEN } from "./runtime";
import { SfxController } from "./sfx";
import type { HudHostHandle } from "./tauri-bridge";
import { createHudHost } from "./tauri-bridge";

const FIRST_HINT_DURATION_MS = 8000;
const PULSE_WINDOW_LEN = 16;

function FloatHudApp() {
  const hostRef = useRef<HudHostHandle | null>(null);
  const sfxRef = useRef<SfxController | null>(null);
  const [snapshot, setSnapshot] = useState<AppSnapshot | null>(null);
  const [targetFps, setTargetFps] = useState<TargetFps>(FPS_ACTIVE);
  const [recentPulses, setRecentPulses] = useState<readonly number[]>([]);
  const [showHint, setShowHint] = useState<boolean>(true);
  const [fxSignal, setFxSignal] = useState<FloatBarFxSignal>({
    seq: 0,
    qiBurst: false,
    critBurst: false,
    strikeFlash: false,
    shieldBurst: false,
  });

  // Auto-dismiss first-launch 1-line micro hint after 8 seconds
  useEffect(() => {
    if (!showHint) {
      return;
    }
    const timer = globalThis.setTimeout(() => setShowHint(false), FIRST_HINT_DURATION_MS);
    return () => globalThis.clearTimeout(timer);
  }, [showHint]);

  useEffect(() => {
    const sfx = new SfxController();
    sfxRef.current = sfx;

    let lastInputTotal = 0;

    const handleStateChange = (nextSnap: AppSnapshot, events: readonly EngineEvent[]) => {
      setSnapshot(nextSnap);
      const host = hostRef.current;
      const nextFps = host !== null ? host.runtime.getTargetFps() : FPS_ACTIVE;
      setTargetFps(nextFps);

      sfx.setVolume(nextSnap.preferences.volume);
      sfx.setKeyEventsOnly(nextSnap.preferences.sfxKeyEventsOnly);
      sfx.setMuted(nextSnap.preferences.isMuted);
      sfx.setHidden(nextSnap.isBossHidden || nextFps === FPS_HIDDEN);

      const inputTotal =
        nextSnap.game.dailyMerit.keys +
        nextSnap.game.dailyMerit.clicks +
        nextSnap.game.dailyMerit.scrolls;
      const deltaInputs = Math.max(0, inputTotal - lastInputTotal);
      lastInputTotal = inputTotal;

      if (deltaInputs > 0) {
        setRecentPulses((prev) => [...prev.slice(-(PULSE_WINDOW_LEN - 1)), deltaInputs]);
      }

      let qiBurst = false;
      let critBurst = false;
      let strikeFlash = false;
      for (const ev of events) {
        if (ev.type === "qiGained") {
          qiBurst = true;
          if (ev.isCrit) critBurst = true;
          if (ev.source === "key") {
            sfx.playWoodfish(Date.now());
          } else if (ev.source === "orb") {
            sfx.playChime();
          }
        } else if (ev.type === "tribulationStrike") {
          strikeFlash = true;
          sfx.playThunder();
        } else if (ev.type === "tribulationResolved" && ev.passed) {
          sfx.playChime();
        } else if (
          ev.type === "reincarnated" ||
          ev.type === "encounterSpawned" ||
          ev.type === "encounterResolved"
        ) {
          sfx.playChime();
        }
      }

      if (qiBurst || critBurst || strikeFlash) {
        setFxSignal((prev) => ({
          seq: prev.seq + 1,
          qiBurst,
          critBurst,
          strikeFlash,
          shieldBurst: false,
        }));
      }
    };

    const host = createHudHost({ onLocalStateChange: handleStateChange });
    hostRef.current = host;

    let active = true;
    void host.start().then((bootSnap) => {
      if (!active) return;
      lastInputTotal =
        bootSnap.game.dailyMerit.keys +
        bootSnap.game.dailyMerit.clicks +
        bootSnap.game.dailyMerit.scrolls;
      setSnapshot(bootSnap);
      setTargetFps(host.runtime.getTargetFps());
      sfx.setVolume(bootSnap.preferences.volume);
      sfx.setKeyEventsOnly(bootSnap.preferences.sfxKeyEventsOnly);
      sfx.setMuted(bootSnap.preferences.isMuted);
      if (bootSnap.game.dailyMerit.keys > 0 || bootSnap.game.stageIndex > 0) {
        setShowHint(false);
      }
    });

    return () => {
      active = false;
      host.dispose();
      sfx.dispose();
      hostRef.current = null;
      sfxRef.current = null;
    };
  }, []);

  const handleReportHitboxes = useCallback((rects: readonly LogicalRect[]) => {
    hostRef.current?.reportHitboxes(rects);
  }, []);

  const handleTogglePanel = useCallback(() => {
    setShowHint(false);
    void hostRef.current?.togglePanel();
  }, []);

  const handleToggleClickThrough = useCallback(() => {
    const current =
      hostRef.current?.runtime.getSnapshot().preferences.isClickThroughLocked ?? false;
    void hostRef.current?.updatePreferences({ isClickThroughLocked: !current });
  }, []);

  const handleToggleDisguise = useCallback(() => {
    const current = hostRef.current?.runtime.getSnapshot().preferences.isDisguised ?? false;
    void hostRef.current?.updatePreferences({ isDisguised: !current });
  }, []);

  const handleToggleMute = useCallback(() => {
    const currentMuted = hostRef.current?.runtime.getSnapshot().preferences.isMuted ?? true;
    const nextMuted = !currentMuted;
    // Trigger AudioContext resume directly inside user click gesture when unmuting.
    sfxRef.current?.setMuted(nextMuted);
    void hostRef.current?.updatePreferences({ isMuted: nextMuted });
  }, []);

  const handleActivateShield = useCallback(() => {
    const host = hostRef.current;
    if (host === null) return;
    void host.runtime
      .handlePanelCommand({
        requestId: `hud-shield-${Date.now()}`,
        command: { type: "ENGINE_ACTION", action: { type: "ACTIVATE_SHIELD" } },
      })
      .then((ack) => {
        if (ack.ok) {
          setFxSignal((prev) => ({
            seq: prev.seq + 1,
            qiBurst: false,
            critBurst: false,
            strikeFlash: false,
            shieldBurst: true,
          }));
        }
      });
  }, []);

  const handleRetryTribulation = useCallback(() => {
    const host = hostRef.current;
    if (host === null) return;
    void host.runtime.handlePanelCommand({
      requestId: `hud-retry-${Date.now()}`,
      command: { type: "ENGINE_ACTION", action: { type: "RETRY_TRIBULATION" } },
    });
  }, []);

  const handleClickOrb = useCallback((orbId: string) => {
    const host = hostRef.current;
    if (host === null) return;
    void host.runtime.handlePanelCommand({
      requestId: `hud-orb-${Date.now()}`,
      command: { type: "ENGINE_ACTION", action: { type: "CLICK_ORB", orbId } },
    });
  }, []);

  if (snapshot === null) {
    return null;
  }

  return (
    <FloatBar
      snapshot={snapshot}
      targetFps={targetFps}
      recentPulses={recentPulses}
      fxSignal={fxSignal}
      showFirstLaunchHint={showHint}
      onDismissHint={() => setShowHint(false)}
      onReportHitboxes={handleReportHitboxes}
      onTogglePanel={handleTogglePanel}
      onToggleClickThrough={handleToggleClickThrough}
      onToggleDisguise={handleToggleDisguise}
      onToggleMute={handleToggleMute}
      onActivateShield={handleActivateShield}
      onRetryTribulation={handleRetryTribulation}
      onClickOrb={handleClickOrb}
    />
  );
}

const rootEl = document.getElementById("root");
if (rootEl !== null) {
  createRoot(rootEl).render(
    <StrictMode>
      <FloatHudApp />
    </StrictMode>,
  );
}
