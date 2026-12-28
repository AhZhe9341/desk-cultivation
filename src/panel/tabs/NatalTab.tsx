import { useState } from "react";
import type { ArtifactId, ArtifactSlot, EngineAction, GameState } from "../../core/types";
import type { PanelTheme } from "../theme";
import { buildNatalViewModel, getRarityAccent } from "../view-model";

export interface NatalTabProps {
  readonly game: GameState;
  readonly theme: PanelTheme;
  readonly feedback: string | null;
  readonly onEngineAction: (action: EngineAction) => void;
}

export function NatalTab(props: NatalTabProps) {
  const vm = buildNatalViewModel(props.game);
  const [confirmReincarnate, setConfirmReincarnate] = useState(false);

  const handleEquip = (slot: ArtifactSlot, rawId: string) => {
    props.onEngineAction({
      type: "EQUIP_ARTIFACT",
      slot,
      artifactId: rawId as ArtifactId,
    });
  };

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: "6px" }}>
      <div
        style={{
          padding: "7px 9px",
          borderRadius: "6px",
          background: props.theme.surface,
          border: `1px solid ${props.theme.border}`,
        }}
      >
        <div
          style={{
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            fontSize: "12px",
            marginBottom: "4px",
          }}
        >
          <div style={{ display: "flex", alignItems: "center", gap: "6px" }}>
            <strong style={{ fontSize: "13px" }}>{vm.realmName}</strong>
            {vm.cycleBadge !== null ? (
              <span
                style={{
                  fontSize: "10px",
                  padding: "0 5px",
                  borderRadius: "999px",
                  background: props.theme.accentBg,
                  color: props.theme.accent,
                }}
              >
                {vm.cycleBadge}
              </span>
            ) : null}
          </div>
          <div
            style={{
              fontSize: "11px",
              color: props.theme.textMuted,
              fontVariantNumeric: "tabular-nums",
            }}
          >
            灵石 {vm.spiritStones} · 重铸石 {vm.reforgeStones}
          </div>
        </div>

        <div
          style={{
            height: "5px",
            borderRadius: "3px",
            background: props.theme.surfaceAlt,
            overflow: "hidden",
            marginBottom: "3px",
          }}
        >
          <div
            style={{
              height: "100%",
              width: `${vm.progressPct}%`,
              background: vm.ctaMode === "tribulation" ? props.theme.warn : props.theme.accent,
              transition: "width 120ms linear",
            }}
          />
        </div>

        <div
          style={{
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            fontSize: "10.5px",
            fontVariantNumeric: "tabular-nums",
            color: props.theme.textMuted,
          }}
        >
          <span>
            灵气 {vm.qiCurrent} / {vm.qiRequired} ({vm.progressPct}%)
          </span>

          {vm.ctaMode === "tribulation" ? (
            <button
              type="button"
              className="dc-btn"
              disabled={vm.shieldCooldownSec > 0}
              onClick={() => props.onEngineAction({ type: "ACTIVATE_SHIELD" })}
              style={{
                border: `1px solid ${props.theme.warn}`,
                borderRadius: "4px",
                background: props.theme.warnBg,
                color: props.theme.warn,
                fontSize: "10.5px",
                padding: "1px 7px",
                cursor: vm.shieldCooldownSec > 0 ? "not-allowed" : "pointer",
                opacity: vm.shieldCooldownSec > 0 ? 0.6 : 1,
              }}
            >
              {vm.shieldCooldownSec > 0
                ? `法宝盾 ${vm.shieldCooldownSec}s`
                : `法宝盾 · 罡气 ${vm.barrierRemaining}`}
            </button>
          ) : null}

          {vm.ctaMode === "injured" ? (
            <span style={{ color: props.theme.warn }}>轻伤吐纳 {vm.injuryRemainingSec}s</span>
          ) : null}

          {vm.ctaMode === "retry_ready" ? (
            <button
              type="button"
              className="dc-btn"
              onClick={() => props.onEngineAction({ type: "RETRY_TRIBULATION" })}
              style={{
                border: `1px solid ${props.theme.accent}`,
                borderRadius: "4px",
                background: props.theme.accentBg,
                color: props.theme.accent,
                fontSize: "10.5px",
                padding: "1px 7px",
                cursor: "pointer",
              }}
            >
              重试渡劫
            </button>
          ) : null}
        </div>
      </div>

      <div style={{ display: "flex", flexDirection: "column", gap: "5px" }}>
        {vm.slots.map((slotVm) => {
          const rarityColor = getRarityAccent(slotVm.rarity, props.theme.isLight);
          return (
            <div
              key={slotVm.slot}
              style={{
                padding: "5px 8px",
                borderRadius: "6px",
                background: props.theme.surface,
                border: `1px solid ${props.theme.border}`,
                borderLeft: `3px solid ${rarityColor}`,
                display: "flex",
                flexDirection: "column",
                gap: "3px",
              }}
            >
              <div
                style={{
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "space-between",
                  gap: "6px",
                }}
              >
                <div style={{ display: "flex", alignItems: "center", gap: "5px", minWidth: 0 }}>
                  <span style={{ fontSize: "10.5px", color: props.theme.textMuted, flexShrink: 0 }}>
                    {slotVm.slotLabel}
                  </span>
                  <span
                    style={{
                      fontSize: "9.5px",
                      fontWeight: 600,
                      color: rarityColor,
                      border: `1px solid ${rarityColor}`,
                      borderRadius: "4px",
                      padding: "0 4px",
                      lineHeight: "14px",
                      flexShrink: 0,
                    }}
                  >
                    {slotVm.rarityLabel}
                  </span>
                  <select
                    aria-label={`选择${slotVm.slotLabel}`}
                    value={slotVm.equippedId}
                    onChange={(ev) => handleEquip(slotVm.slot, ev.target.value)}
                    style={{
                      background: props.theme.surfaceAlt,
                      color: props.theme.text,
                      border: `1px solid ${props.theme.border}`,
                      borderRadius: "4px",
                      fontSize: "11px",
                      padding: "1px 4px",
                      maxWidth: "126px",
                    }}
                  >
                    {slotVm.ownedOptions.map((opt) => (
                      <option key={opt.id} value={opt.id}>
                        [{opt.rarityLabel}] {opt.name}
                      </option>
                    ))}
                  </select>
                </div>

                <button
                  type="button"
                  className="dc-btn"
                  disabled={!slotVm.canReroll}
                  title={slotVm.rerollDisabledReason ?? "消耗 1 枚重铸石洗练副词条"}
                  onClick={() =>
                    props.onEngineAction({
                      type: "REROLL_SUBSTATS",
                      artifactId: slotVm.equippedId,
                    })
                  }
                  style={{
                    border: `1px solid ${props.theme.border}`,
                    borderRadius: "4px",
                    background: props.theme.surfaceAlt,
                    color: slotVm.canReroll ? props.theme.text : props.theme.textMuted,
                    fontSize: "10.5px",
                    padding: "1px 6px",
                    cursor: slotVm.canReroll ? "pointer" : "not-allowed",
                    opacity: slotVm.canReroll ? 1 : 0.55,
                    flexShrink: 0,
                  }}
                >
                  重铸
                </button>
              </div>

              <div
                style={{
                  fontSize: "10px",
                  color: props.theme.textMuted,
                  whiteSpace: "nowrap",
                  overflow: "hidden",
                  textOverflow: "ellipsis",
                }}
              >
                {slotVm.summary}
                {slotVm.substatLabels.length > 0 ? ` · ${slotVm.substatLabels.join(" / ")}` : ""}
              </div>
            </div>
          );
        })}
      </div>

      {vm.ctaMode === "ascension_ready" ? (
        <div
          style={{
            padding: "6px 8px",
            borderRadius: "6px",
            background: props.theme.accentBg,
            border: `1px solid ${props.theme.accent}`,
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            gap: "6px",
            fontSize: "11px",
          }}
        >
          {confirmReincarnate ? (
            <>
              <span>保留全部法宝，永久灵气 +15%，重置境界？</span>
              <div style={{ display: "flex", gap: "4px", flexShrink: 0 }}>
                <button
                  type="button"
                  className="dc-btn"
                  onClick={() => {
                    setConfirmReincarnate(false);
                    props.onEngineAction({ type: "REINCARNATE" });
                  }}
                  style={{
                    border: "none",
                    borderRadius: "4px",
                    background: props.theme.accent,
                    color: "#ffffff",
                    fontSize: "10.5px",
                    padding: "2px 7px",
                    cursor: "pointer",
                  }}
                >
                  确认重修
                </button>
                <button
                  type="button"
                  className="dc-btn"
                  onClick={() => setConfirmReincarnate(false)}
                  style={{
                    border: `1px solid ${props.theme.border}`,
                    borderRadius: "4px",
                    background: "transparent",
                    color: props.theme.text,
                    fontSize: "10.5px",
                    padding: "2px 6px",
                    cursor: "pointer",
                  }}
                >
                  取消
                </button>
              </div>
            </>
          ) : (
            <>
              <span style={{ color: props.theme.accent, fontWeight: 600 }}>
                金丹大成 · 已解锁兵解重修
              </span>
              <button
                type="button"
                onClick={() => setConfirmReincarnate(true)}
                style={{
                  border: "none",
                  borderRadius: "4px",
                  background: props.theme.accent,
                  color: "#ffffff",
                  fontSize: "11px",
                  fontWeight: 600,
                  padding: "2px 8px",
                  cursor: "pointer",
                }}
              >
                兵解重修
              </button>
            </>
          )}
        </div>
      ) : null}

      {props.feedback !== null ? (
        <div style={{ fontSize: "10.5px", color: props.theme.warn }}>{props.feedback}</div>
      ) : null}
    </div>
  );
}
