import { useState } from "react";
import type { ArtifactId, ArtifactSlot, EngineAction, GameState } from "../../core/types";
import { formatCountdownSec } from "../../hud/format";
import type { PanelTheme } from "../theme";
import { buildNatalViewModel, describeRarityComparison, getRarityAccent } from "../view-model";

export interface NatalTabProps {
  readonly game: GameState;
  readonly theme: PanelTheme;
  readonly feedback: string | null;
  readonly onEngineAction: (action: EngineAction) => void;
}

export function NatalTab(props: NatalTabProps) {
  const vm = buildNatalViewModel(props.game);
  const [confirmReincarnate, setConfirmReincarnate] = useState(false);
  const [compareSlot, setCompareSlot] = useState<ArtifactSlot | null>(null);
  const [lockedBySlot, setLockedBySlot] = useState<Partial<Record<ArtifactSlot, 0 | 1>>>({});
  const [drawer, setDrawer] = useState<"none" | "market" | "codex">("none");
  const [talentsOpen, setTalentsOpen] = useState(false);

  const handleEquip = (slot: ArtifactSlot, rawId: string) => {
    setLockedBySlot((prev) => {
      if (prev[slot] === undefined) return prev;
      const next = { ...prev };
      delete next[slot];
      return next;
    });
    props.onEngineAction({
      type: "EQUIP_ARTIFACT",
      slot,
      artifactId: rawId as ArtifactId,
    });
  };

  const toggleSubstatLock = (slot: ArtifactSlot, index: 0 | 1) => {
    setLockedBySlot((prev) => {
      const next = { ...prev };
      if (prev[slot] === index) {
        delete next[slot];
      } else {
        next[slot] = index;
      }
      return next;
    });
  };

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: "6px" }}>
      {/* Optional calm encounter card (appears only while an encounter is active) */}
      {vm.activeEncounter !== null ? (
        <div
          style={{
            padding: "6px 8px",
            borderRadius: "6px",
            background: props.theme.warnBg,
            border: `1px solid ${props.theme.warn}`,
            display: "flex",
            flexDirection: "column",
            gap: "4px",
          }}
        >
          <div
            style={{
              display: "flex",
              alignItems: "center",
              justifyContent: "space-between",
              fontSize: "11px",
            }}
          >
            <strong style={{ color: props.theme.warn }}>✦ 奇遇 · {vm.activeEncounter.title}</strong>
            <span
              style={{
                fontSize: "10px",
                color: props.theme.textMuted,
                fontVariantNumeric: "tabular-nums",
              }}
            >
              {vm.encounterRemainingSec}s
            </span>
          </div>
          <div style={{ fontSize: "10px", color: props.theme.text }}>
            {vm.activeEncounter.summary}
          </div>
          <div style={{ display: "flex", gap: "5px" }}>
            <button
              type="button"
              className="dc-btn"
              onClick={() => {
                if (vm.activeEncounter !== null) {
                  props.onEngineAction({
                    type: "RESOLVE_ENCOUNTER",
                    encounterId: vm.activeEncounter.encounterId,
                    choice: "primary",
                  });
                }
              }}
              style={{
                flex: 1,
                border: "none",
                borderRadius: "4px",
                background: props.theme.accent,
                color: props.theme.accentText,
                fontSize: "10.5px",
                fontWeight: 600,
                padding: "3px 6px",
                cursor: "pointer",
              }}
            >
              {vm.activeEncounter.primaryLabel}
            </button>
            <button
              type="button"
              className="dc-btn"
              onClick={() => {
                if (vm.activeEncounter !== null) {
                  props.onEngineAction({
                    type: "RESOLVE_ENCOUNTER",
                    encounterId: vm.activeEncounter.encounterId,
                    choice: "secondary",
                  });
                }
              }}
              style={{
                flex: 1,
                border: `1px solid ${props.theme.border}`,
                borderRadius: "4px",
                background: props.theme.surface,
                color: props.theme.text,
                fontSize: "10.5px",
                padding: "3px 6px",
                cursor: "pointer",
              }}
            >
              {vm.activeEncounter.secondaryLabel}
            </button>
          </div>
        </div>
      ) : null}

      {/* Realm header & progress */}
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
            gap: "6px",
          }}
        >
          <div style={{ display: "flex", alignItems: "center", gap: "5px", minWidth: 0 }}>
            <strong style={{ fontSize: "13px", whiteSpace: "nowrap" }}>{vm.realmName}</strong>
            {vm.cycleBadge !== null ? (
              <span
                style={{
                  fontSize: "10px",
                  padding: "0 5px",
                  borderRadius: "999px",
                  background: props.theme.accentBg,
                  color: props.theme.accent,
                  flexShrink: 0,
                }}
              >
                {vm.cycleBadge}
              </span>
            ) : null}
          </div>
          <div
            title={`灵石 ${vm.spiritStones} · 重铸石 ${vm.reforgeStones} · 图鉴 ${vm.collectionOwned}/${vm.collectionTotal} · 保底 ${vm.reforgePity.current}/${vm.reforgePity.threshold}`}
            style={{
              fontSize: "10.5px",
              color: props.theme.textMuted,
              fontVariantNumeric: "tabular-nums",
              whiteSpace: "nowrap",
            }}
          >
            灵石 {vm.spiritStones} · 重铸 {vm.reforgeStones} · 鉴 {vm.collectionOwned}/
            {vm.collectionTotal}
          </div>
        </div>

        {vm.wardTalismans > 0 || vm.incenseRemainingSec > 0 ? (
          <div
            style={{
              display: "flex",
              flexWrap: "wrap",
              gap: "4px",
              marginBottom: "4px",
              fontSize: "9.5px",
              fontVariantNumeric: "tabular-nums",
            }}
          >
            {vm.wardTalismans > 0 ? (
              <span
                title="下次渡劫自动消耗 1 张，基础护体罡气 +25%"
                style={{
                  padding: "0 5px",
                  borderRadius: "4px",
                  background: props.theme.accentBg,
                  color: props.theme.accent,
                }}
              >
                护劫符 ×{vm.wardTalismans}
              </span>
            ) : null}
            {vm.incenseRemainingSec > 0 ? (
              <span
                title="凝神聚气香生效中：全局灵气 +25%"
                style={{
                  padding: "0 5px",
                  borderRadius: "4px",
                  background: props.theme.warnBg,
                  color: props.theme.warn,
                }}
              >
                聚气香 {formatCountdownSec(vm.incenseRemainingSec)}
              </span>
            ) : null}
          </div>
        ) : null}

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

      {/* Active artifact resonance strip */}
      {vm.activeResonances.length > 0 ? (
        <div style={{ display: "flex", flexWrap: "wrap", gap: "4px" }}>
          {vm.activeResonances.map((res) => (
            <span
              key={res.id}
              title={res.summary}
              style={{
                fontSize: "10px",
                padding: "1px 6px",
                borderRadius: "999px",
                background: props.theme.accentBg,
                color: props.theme.accent,
                border: `1px solid ${props.theme.border}`,
              }}
            >
              共鸣·{res.name}
            </span>
          ))}
        </div>
      ) : null}

      {/* 3 Artifact slots with inline candidate comparison & substat locking */}
      <div style={{ display: "flex", flexDirection: "column", gap: "5px" }}>
        {vm.slots.map((slotVm) => {
          const rarityColor = getRarityAccent(slotVm.rarity, props.theme.isLight);
          const canCompare = slotVm.ownedOptions.length > 1;
          const isComparing = compareSlot === slotVm.slot && canCompare;
          const lockedIndex = slotVm.canLockSubstat ? lockedBySlot[slotVm.slot] : undefined;
          const lacksLockStones =
            lockedIndex !== undefined && vm.spiritStones < vm.lockedRerollSpiritStoneCost;
          const effectiveCanReroll = slotVm.canReroll && !lacksLockStones;
          const rerollHint =
            slotVm.rerollDisabledReason ??
            (lacksLockStones
              ? `锁定洗练需额外消耗 ${vm.lockedRerollSpiritStoneCost} 灵石`
              : lockedIndex !== undefined
                ? `消耗 1 重铸石 + ${vm.lockedRerollSpiritStoneCost} 灵石，保留已锁副词条（保底 ${vm.reforgePity.current}/${vm.reforgePity.threshold}）`
                : vm.reforgePity.nextGuaranteed
                  ? "本次洗练触发保底：必出顶级副词条！"
                  : `消耗 1 枚重铸石洗练（保底 ${vm.reforgePity.current}/${vm.reforgePity.threshold}）`);

          const rerollLabel =
            lockedIndex !== undefined
              ? vm.reforgePity.nextGuaranteed && effectiveCanReroll
                ? "保底锁洗"
                : "锁洗"
              : vm.reforgePity.nextGuaranteed && effectiveCanReroll
                ? "保底重铸"
                : "重铸";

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
                      maxWidth: "116px",
                    }}
                  >
                    {slotVm.ownedOptions.map((opt) => (
                      <option key={opt.id} value={opt.id}>
                        [{opt.rarityLabel}] {opt.name}
                      </option>
                    ))}
                  </select>
                </div>

                <div style={{ display: "flex", alignItems: "center", gap: "4px", flexShrink: 0 }}>
                  {canCompare ? (
                    <button
                      type="button"
                      className="dc-btn"
                      aria-expanded={isComparing}
                      aria-label={`对比${slotVm.slotLabel}备选法宝`}
                      onClick={() => setCompareSlot(isComparing ? null : slotVm.slot)}
                      style={{
                        border: `1px solid ${isComparing ? props.theme.accent : props.theme.border}`,
                        borderRadius: "4px",
                        background: isComparing ? props.theme.accentBg : props.theme.surfaceAlt,
                        color: isComparing ? props.theme.accent : props.theme.textMuted,
                        fontSize: "10px",
                        padding: "1px 5px",
                        cursor: "pointer",
                      }}
                    >
                      对比
                    </button>
                  ) : null}

                  <button
                    type="button"
                    className="dc-btn"
                    disabled={!effectiveCanReroll}
                    title={rerollHint}
                    onClick={() =>
                      props.onEngineAction(
                        lockedIndex !== undefined
                          ? {
                              type: "REROLL_SUBSTATS",
                              artifactId: slotVm.equippedId,
                              lockedIndex,
                            }
                          : {
                              type: "REROLL_SUBSTATS",
                              artifactId: slotVm.equippedId,
                            },
                      )
                    }
                    style={{
                      border: `1px solid ${
                        effectiveCanReroll &&
                        (vm.reforgePity.nextGuaranteed || lockedIndex !== undefined)
                          ? props.theme.accent
                          : props.theme.border
                      }`,
                      borderRadius: "4px",
                      background:
                        effectiveCanReroll &&
                        (vm.reforgePity.nextGuaranteed || lockedIndex !== undefined)
                          ? props.theme.accentBg
                          : props.theme.surfaceAlt,
                      color: effectiveCanReroll
                        ? vm.reforgePity.nextGuaranteed || lockedIndex !== undefined
                          ? props.theme.accent
                          : props.theme.text
                        : props.theme.textMuted,
                      fontSize: "10.5px",
                      padding: "1px 6px",
                      cursor: effectiveCanReroll ? "pointer" : "not-allowed",
                      opacity: effectiveCanReroll ? 1 : 0.55,
                    }}
                  >
                    {rerollLabel}
                  </button>
                </div>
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
                {!slotVm.canLockSubstat && slotVm.substatLabels.length > 0
                  ? ` · ${slotVm.substatLabels.join(" / ")}`
                  : ""}
              </div>

              {/* Lockable substat pills for 2-substat epic/legendary artifacts */}
              {slotVm.canLockSubstat ? (
                <div
                  style={{ display: "flex", flexWrap: "wrap", gap: "4px", alignItems: "center" }}
                >
                  {slotVm.substats.map((sub) => {
                    const isLocked = lockedIndex === sub.index;
                    return (
                      <button
                        key={sub.kind}
                        type="button"
                        className="dc-btn"
                        aria-pressed={isLocked}
                        title={
                          isLocked
                            ? "点击解除锁定"
                            : `点击锁定该副词条（洗练时额外耗 ${vm.lockedRerollSpiritStoneCost} 灵石）`
                        }
                        onClick={() => toggleSubstatLock(slotVm.slot, sub.index)}
                        style={{
                          border: `1px solid ${isLocked ? props.theme.accent : props.theme.border}`,
                          borderRadius: "4px",
                          background: isLocked ? props.theme.accentBg : props.theme.surfaceAlt,
                          color: isLocked ? props.theme.accent : props.theme.textMuted,
                          fontSize: "9.5px",
                          padding: "0 5px",
                          lineHeight: "15px",
                          cursor: "pointer",
                        }}
                      >
                        {isLocked ? "锁 " : ""}
                        {sub.label}
                      </button>
                    );
                  })}
                </div>
              ) : null}

              {isComparing ? (
                <div
                  style={{
                    marginTop: "3px",
                    paddingTop: "4px",
                    borderTop: `1px dashed ${props.theme.border}`,
                    display: "flex",
                    flexDirection: "column",
                    gap: "4px",
                  }}
                >
                  {slotVm.ownedOptions
                    .filter((opt) => !opt.isEquipped)
                    .map((cand) => {
                      const candColor = getRarityAccent(cand.rarity, props.theme.isLight);
                      return (
                        <div
                          key={cand.id}
                          style={{
                            display: "flex",
                            alignItems: "center",
                            justifyContent: "space-between",
                            gap: "6px",
                            fontSize: "10px",
                          }}
                        >
                          <div style={{ minWidth: 0, flex: 1 }}>
                            <div style={{ display: "flex", alignItems: "center", gap: "4px" }}>
                              <strong style={{ color: candColor }}>
                                [{cand.rarityLabel}] {cand.name}
                              </strong>
                              <span style={{ color: props.theme.textMuted }}>
                                ({describeRarityComparison(slotVm.rarity, cand.rarity)})
                              </span>
                            </div>
                            <div
                              style={{
                                color: props.theme.textMuted,
                                whiteSpace: "nowrap",
                                overflow: "hidden",
                                textOverflow: "ellipsis",
                              }}
                            >
                              {cand.summary}
                              {cand.substatLabels.length > 0
                                ? ` · ${cand.substatLabels.join(" / ")}`
                                : ""}
                            </div>
                          </div>
                          <button
                            type="button"
                            className="dc-btn"
                            onClick={() => {
                              handleEquip(slotVm.slot, cand.id);
                              setCompareSlot(null);
                            }}
                            style={{
                              border: `1px solid ${props.theme.accent}`,
                              borderRadius: "4px",
                              background: props.theme.accentBg,
                              color: props.theme.accent,
                              fontSize: "10px",
                              padding: "1px 6px",
                              cursor: "pointer",
                              flexShrink: 0,
                            }}
                          >
                            换上
                          </button>
                        </div>
                      );
                    })}
                </div>
              ) : null}
            </div>
          );
        })}
      </div>

      {/* Compact toggles for Spirit Stone Market & 15-Artifact Codex / Resonances */}
      <div style={{ display: "flex", gap: "5px" }}>
        <button
          type="button"
          className="dc-btn"
          aria-expanded={drawer === "market"}
          onClick={() => setDrawer((prev) => (prev === "market" ? "none" : "market"))}
          style={{
            flex: 1,
            border: `1px solid ${drawer === "market" ? props.theme.accent : props.theme.border}`,
            borderRadius: "5px",
            background: drawer === "market" ? props.theme.accentBg : props.theme.surface,
            color: drawer === "market" ? props.theme.accent : props.theme.text,
            fontSize: "10.5px",
            padding: "4px 6px",
            cursor: "pointer",
          }}
        >
          灵石坊市 ({vm.spiritStones})
        </button>
        <button
          type="button"
          className="dc-btn"
          aria-expanded={drawer === "codex"}
          onClick={() => setDrawer((prev) => (prev === "codex" ? "none" : "codex"))}
          style={{
            flex: 1,
            border: `1px solid ${drawer === "codex" ? props.theme.accent : props.theme.border}`,
            borderRadius: "5px",
            background: drawer === "codex" ? props.theme.accentBg : props.theme.surface,
            color: drawer === "codex" ? props.theme.accent : props.theme.text,
            fontSize: "10.5px",
            padding: "4px 6px",
            cursor: "pointer",
          }}
        >
          图鉴与共鸣 ({vm.collectionOwned}/{vm.collectionTotal})
        </button>
      </div>

      {drawer === "market" ? (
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
          {vm.shopItems.map((item) => (
            <div
              key={item.id}
              style={{
                display: "flex",
                alignItems: "center",
                justifyContent: "space-between",
                gap: "6px",
                fontSize: "10px",
              }}
            >
              <div style={{ minWidth: 0, flex: 1 }}>
                <strong style={{ color: props.theme.text }}>{item.name}</strong>
                <div
                  style={{
                    color: props.theme.textMuted,
                    whiteSpace: "nowrap",
                    overflow: "hidden",
                    textOverflow: "ellipsis",
                  }}
                  title={item.summary}
                >
                  {item.summary}
                </div>
              </div>
              <button
                type="button"
                className="dc-btn"
                disabled={!item.canBuy}
                title={item.disabledReason ?? `消耗 ${item.costSpiritStones} 灵石兑换`}
                onClick={() => props.onEngineAction({ type: "BUY_SHOP_ITEM", itemId: item.id })}
                style={{
                  border: `1px solid ${item.canBuy ? props.theme.accent : props.theme.border}`,
                  borderRadius: "4px",
                  background: item.canBuy ? props.theme.accentBg : props.theme.surfaceAlt,
                  color: item.canBuy ? props.theme.accent : props.theme.textMuted,
                  fontSize: "10px",
                  fontVariantNumeric: "tabular-nums",
                  padding: "2px 6px",
                  cursor: item.canBuy ? "pointer" : "not-allowed",
                  opacity: item.canBuy ? 1 : 0.55,
                  flexShrink: 0,
                }}
              >
                {item.costSpiritStones} 灵石
              </button>
            </div>
          ))}
        </div>
      ) : null}

      {drawer === "codex" ? (
        <div
          style={{
            padding: "6px 8px",
            borderRadius: "6px",
            background: props.theme.surface,
            border: `1px solid ${props.theme.border}`,
            display: "flex",
            flexDirection: "column",
            gap: "6px",
            fontSize: "10px",
          }}
        >
          <div style={{ display: "flex", flexDirection: "column", gap: "3px" }}>
            <strong style={{ fontSize: "10.5px", color: props.theme.text }}>共鸣配方 (4)</strong>
            {vm.resonanceRecipes.map((rec) => (
              <div
                key={rec.id}
                style={{
                  padding: "3px 5px",
                  borderRadius: "4px",
                  background: rec.active ? props.theme.accentBg : props.theme.surfaceAlt,
                  border: `1px solid ${rec.active ? props.theme.accent : props.theme.border}`,
                }}
              >
                <div style={{ display: "flex", justifyContent: "space-between", gap: "4px" }}>
                  <strong style={{ color: rec.active ? props.theme.accent : props.theme.text }}>
                    {rec.name}
                    {rec.active ? " · 已激活" : ""}
                  </strong>
                  <span style={{ color: props.theme.textMuted }}>{rec.condition}</span>
                </div>
                <div style={{ color: props.theme.textMuted }}>{rec.summary}</div>
              </div>
            ))}
          </div>

          <div style={{ display: "flex", flexDirection: "column", gap: "3px" }}>
            <strong style={{ fontSize: "10.5px", color: props.theme.text }}>
              法宝图鉴 ({vm.collectionOwned}/{vm.collectionTotal})
            </strong>
            {vm.codexEntries.map((entry) => {
              const color = getRarityAccent(entry.rarity, props.theme.isLight);
              return (
                <div
                  key={entry.id}
                  style={{
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "space-between",
                    gap: "6px",
                    opacity: entry.owned ? 1 : 0.6,
                  }}
                >
                  <div style={{ minWidth: 0, flex: 1 }}>
                    <span style={{ color, fontWeight: 600 }}>[{entry.rarityLabel}]</span>{" "}
                    <strong style={{ color: props.theme.text }}>
                      {entry.owned ? entry.name : "？？？"}
                    </strong>{" "}
                    <span style={{ color: props.theme.textMuted }}>({entry.slotLabel})</span>
                    <div
                      style={{
                        color: props.theme.textMuted,
                        whiteSpace: "nowrap",
                        overflow: "hidden",
                        textOverflow: "ellipsis",
                      }}
                      title={entry.owned ? entry.summary : "破境渡劫有机缘获取"}
                    >
                      {entry.owned ? entry.summary : "破境渡劫有机缘获取"}
                    </div>
                  </div>
                  <span
                    style={{
                      fontSize: "9.5px",
                      color: entry.equipped
                        ? props.theme.accent
                        : entry.owned
                          ? props.theme.textMuted
                          : props.theme.border,
                      flexShrink: 0,
                    }}
                  >
                    {entry.equipped ? "已装配" : entry.owned ? "已收录" : "未获取"}
                  </span>
                </div>
              );
            })}
          </div>
        </div>
      ) : null}

      {/* Dao Fruit Talents (unlocked on Cycle 2+ / reincarnationCycle > 0) */}
      {vm.earnedTalentPoints > 0 ? (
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
          <div
            style={{
              display: "flex",
              alignItems: "center",
              justifyContent: "space-between",
              fontSize: "11px",
            }}
          >
            <span>
              道果天赋 · 可用{" "}
              <strong style={{ color: props.theme.accent }}>{vm.availableTalentPoints}</strong> /{" "}
              {vm.earnedTalentPoints}
            </span>
            <div style={{ display: "flex", gap: "4px" }}>
              {talentsOpen ? (
                <button
                  type="button"
                  className="dc-btn"
                  onClick={() => props.onEngineAction({ type: "RESET_TALENTS" })}
                  style={{
                    border: `1px solid ${props.theme.border}`,
                    borderRadius: "4px",
                    background: props.theme.surfaceAlt,
                    color: props.theme.textMuted,
                    fontSize: "10px",
                    padding: "1px 6px",
                    cursor: "pointer",
                  }}
                >
                  免费洗点
                </button>
              ) : null}
              <button
                type="button"
                className="dc-btn"
                aria-expanded={talentsOpen}
                onClick={() => setTalentsOpen((v) => !v)}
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
                {talentsOpen ? "收起" : "分配道果"}
              </button>
            </div>
          </div>

          {talentsOpen ? (
            <div style={{ display: "flex", flexDirection: "column", gap: "4px" }}>
              {vm.talents.map((t) => (
                <div
                  key={t.id}
                  style={{
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "space-between",
                    gap: "6px",
                    fontSize: "10px",
                  }}
                >
                  <div style={{ minWidth: 0, flex: 1 }}>
                    <strong style={{ color: props.theme.text }}>
                      {t.name} ({t.rank}/{t.maxRank})
                    </strong>
                    <div
                      style={{
                        color: props.theme.textMuted,
                        whiteSpace: "nowrap",
                        overflow: "hidden",
                        textOverflow: "ellipsis",
                      }}
                      title={t.summary}
                    >
                      {t.summary}
                    </div>
                  </div>
                  <button
                    type="button"
                    className="dc-btn"
                    disabled={!t.canAllocate}
                    aria-label={`升级${t.name}`}
                    onClick={() =>
                      props.onEngineAction({ type: "ALLOCATE_TALENT", talentId: t.id })
                    }
                    style={{
                      border: `1px solid ${t.canAllocate ? props.theme.accent : props.theme.border}`,
                      borderRadius: "4px",
                      background: t.canAllocate ? props.theme.accentBg : props.theme.surfaceAlt,
                      color: t.canAllocate ? props.theme.accent : props.theme.textMuted,
                      fontSize: "10px",
                      padding: "1px 7px",
                      cursor: t.canAllocate ? "pointer" : "not-allowed",
                      opacity: t.canAllocate ? 1 : 0.55,
                      flexShrink: 0,
                    }}
                  >
                    +1
                  </button>
                </div>
              ))}
            </div>
          ) : null}
        </div>
      ) : null}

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
              <span>保留全部法宝，+15% 灵气与 2 点道果，重置境界？</span>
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
                    color: props.theme.accentText,
                    fontSize: "10.5px",
                    fontWeight: 600,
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
                className="dc-btn"
                onClick={() => setConfirmReincarnate(true)}
                style={{
                  border: "none",
                  borderRadius: "4px",
                  background: props.theme.accent,
                  color: props.theme.accentText,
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
        <div
          role="status"
          aria-live="polite"
          style={{ fontSize: "10.5px", color: props.theme.warn }}
        >
          {props.feedback}
        </div>
      ) : null}
    </div>
  );
}
