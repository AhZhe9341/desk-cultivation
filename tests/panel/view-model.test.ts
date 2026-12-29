import { describe, expect, it } from "vitest";
import { ARTIFACT_IDS, createInitialState, getCurrentStage } from "../../src/core";
import {
  buildAchievementsViewModel,
  buildNatalViewModel,
  clampProgressPct,
  describeRarityComparison,
  formatRecordedShortcut,
  formatSubstat,
  presentListenerStatus,
  validateBossShortcutInput,
} from "../../src/panel/view-model";

const START_MS = 1_766_900_000_000;

describe("cave-panel pure view-model", () => {
  it("clamps realm progress cleanly to 0..100%", () => {
    expect(clampProgressPct(-10, 2500)).toBe(0);
    expect(clampProgressPct(0, 2500)).toBe(0);
    expect(clampProgressPct(1250, 2500)).toBe(50);
    expect(clampProgressPct(3000, 2500)).toBe(100);
    expect(clampProgressPct(Number.NaN, 2500)).toBe(0);
    expect(clampProgressPct(100, 0)).toBe(0);
  });

  it("derives Natal CTA modes for cultivating, tribulation, injured, retry, and ascension", () => {
    const base = createInitialState({ nowMs: START_MS, dateKey: "2026-12-28", seed: 1 });
    expect(buildNatalViewModel(base).ctaMode).toBe("cultivating");

    const injured = buildNatalViewModel({ ...base, qi: 2500, injuryRemainingSec: 42.3 });
    expect(injured.ctaMode).toBe("injured");
    expect(injured.injuryRemainingSec).toBe(43);

    const retry = buildNatalViewModel({ ...base, qi: 2500, injuryRemainingSec: 0 });
    expect(retry.ctaMode).toBe("retry_ready");

    const ascension = buildNatalViewModel({
      ...base,
      isAscensionReady: true,
      reincarnationCycle: 1,
    });
    expect(ascension.ctaMode).toBe("ascension_ready");
    expect(ascension.progressPct).toBe(100);
    expect(ascension.cycleBadge).toBe("第 2 世");

    const trib = buildNatalViewModel({
      ...base,
      tribulation: {
        stageId: getCurrentStage(base).id,
        isMajor: false,
        totalStrikes: 3,
        strikesLanded: 1,
        totalDamage: 120,
        elapsedSec: 12.2,
        durationSec: 30,
        currentBarrier: 88.6,
        bufferedQi: 50,
      },
      shieldCooldownSec: 4.1,
    });
    expect(trib.ctaMode).toBe("tribulation");
    expect(trib.barrierRemaining).toBe(89);
    expect(trib.shieldCooldownSec).toBe(5);
    expect(trib.tribulationRemainingSec).toBe(18);
  });

  it("filters owned artifacts per slot, sorts by rarity, and gates reroll eligibility", () => {
    const base = createInitialState({ nowMs: START_MS, dateKey: "2026-12-28", seed: 2 });
    const withRare = {
      ...base,
      reforgeStones: 2,
      equipped: { ...base.equipped, sword: ARTIFACT_IDS.galeSword },
      ownedArtifacts: {
        ...base.ownedArtifacts,
        [ARTIFACT_IDS.galeSword]: {
          id: ARTIFACT_IDS.galeSword,
          substats: [{ kind: "keyQiPct" as const, value: 0.08 }],
        },
      },
    };

    const vm = buildNatalViewModel(withRare);
    const swordSlot = vm.slots.find((s) => s.slot === "sword");
    const jadeSlot = vm.slots.find((s) => s.slot === "jade");

    expect(swordSlot?.ownedOptions.map((o) => o.id)).toEqual([
      ARTIFACT_IDS.galeSword,
      ARTIFACT_IDS.bambooSword,
    ]);
    expect(swordSlot?.canReroll).toBe(true);
    expect(swordSlot?.substatLabels).toEqual(["击键灵气 +8%"]);

    expect(jadeSlot?.canReroll).toBe(false);
    expect(jadeSlot?.rerollDisabledReason).toContain("凡品");

    expect(formatSubstat({ kind: "critStoneChance", value: 0.03 })).toBe("暴击灵石 +3%");
    expect(describeRarityComparison("common", "epic")).toBe("品质更高");
    expect(describeRarityComparison("legendary", "rare")).toBe("品质较低");
    expect(describeRarityComparison("epic", "epic")).toBe("同阶备选");
  });

  it("exposes resonances, reforge pity, encounters, collection count, and Dao talents", () => {
    const base = createInitialState({ nowMs: START_MS, dateKey: "2026-12-28", seed: 5 });
    const rich = {
      ...base,
      reincarnationCycle: 2,
      reforgePityCount: 2,
      ownedArtifacts: {
        ...base.ownedArtifacts,
        [ARTIFACT_IDS.tribulationBreakerSword]: {
          id: ARTIFACT_IDS.tribulationBreakerSword,
          substats: [],
        },
        [ARTIFACT_IDS.lightningWardJade]: {
          id: ARTIFACT_IDS.lightningWardJade,
          substats: [],
        },
      },
      equipped: {
        ...base.equipped,
        sword: ARTIFACT_IDS.tribulationBreakerSword,
        jade: ARTIFACT_IDS.lightningWardJade,
      },
      activeEncounter: {
        encounterId: "enc-vm-1",
        kind: "spirit_vein" as const,
        title: "灵脉波动",
        summary: "地脉灵气微涌",
        primaryLabel: "引灵入体",
        secondaryLabel: "凝脉成石",
        expiresAtMs: START_MS + 30_000,
      },
    };
    const vm = buildNatalViewModel(rich);
    expect(vm.collectionOwned).toBe(5);
    expect(vm.collectionTotal).toBe(15);
    expect(vm.reforgePity.nextGuaranteed).toBe(true);
    expect(vm.activeResonances.map((r) => r.id)).toEqual(["profound_harmony", "storm_ward"]);
    expect(vm.encounterRemainingSec).toBe(30);
    expect(vm.earnedTalentPoints).toBe(4);
    expect(vm.availableTalentPoints).toBe(4);
    expect(vm.talents).toHaveLength(4);
    expect(vm.talents.every((t) => t.canAllocate)).toBe(true);
    expect(vm.codexEntries).toHaveLength(15);
    expect(vm.codexEntries.filter((e) => e.owned)).toHaveLength(5);
    expect(vm.resonanceRecipes).toHaveLength(4);
    expect(vm.resonanceRecipes.filter((r) => r.active)).toHaveLength(2);
    expect(vm.shopItems).toHaveLength(3);
    expect(vm.shopItems.every((item) => !item.canBuy)).toBe(true);

    const richShop = buildNatalViewModel({
      ...rich,
      spiritStones: 300,
      wardTalismans: 3,
      incenseRemainingSec: 1800,
    });
    expect(richShop.shopItems.find((i) => i.id === "reforge_stone")?.canBuy).toBe(true);
    expect(richShop.shopItems.find((i) => i.id === "ward_talisman")?.canBuy).toBe(false);
    expect(richShop.shopItems.find((i) => i.id === "incense_stick")?.canBuy).toBe(false);

    const achVm = buildAchievementsViewModel({
      ...base,
      unlockedAchievements: ["first_breakthrough", "stone_tycoon"],
      selectedSealId: "stone_tycoon",
    });
    expect(achVm.unlockedCount).toBe(2);
    expect(achVm.totalCount).toBe(8);
    expect(achVm.items.find((i) => i.id === "stone_tycoon")?.selected).toBe(true);
  });

  it("validates boss shortcut syntax consistently with Rust backend", () => {
    expect(validateBossShortcutInput(" CommandOrControl + Alt + H ")).toEqual({
      ok: true,
      normalized: "CommandOrControl+Alt+H",
    });
    expect(validateBossShortcutInput("Ctrl+Shift+K").ok).toBe(true);
    expect(validateBossShortcutInput("").ok).toBe(false);
    expect(validateBossShortcutInput("H").ok).toBe(false);
    expect(validateBossShortcutInput("Ctrl+Alt").ok).toBe(false);
    expect(validateBossShortcutInput("A+B").ok).toBe(false);
  });

  it("maps ListenerStatus states and shows PermissionBanner only on PERMISSION_REQUIRED", () => {
    expect(
      presentListenerStatus({ state: "ACTIVE", platform: "windows" }).showPermissionBanner,
    ).toBe(false);
    expect(
      presentListenerStatus({ state: "PAUSED", platform: "windows" }).showPermissionBanner,
    ).toBe(false);
    expect(
      presentListenerStatus({ state: "DEGRADED", platform: "linux", reason: "unsupported" })
        .showPermissionBanner,
    ).toBe(false);

    const perm = presentListenerStatus({
      state: "PERMISSION_REQUIRED",
      platform: "macos",
      reason: "请开启输入监控",
    });
    expect(perm.showPermissionBanner).toBe(true);
    expect(perm.tone).toBe("warn");
    expect(perm.detail).toBe("请开启输入监控");
  });

  it("formats recorded shortcut key events and ignores incomplete or navigation keys", () => {
    expect(
      formatRecordedShortcut({
        key: "h",
        ctrlKey: true,
        metaKey: false,
        altKey: true,
        shiftKey: false,
      }),
    ).toBe("CommandOrControl+Alt+H");
    expect(
      formatRecordedShortcut({
        key: "F9",
        ctrlKey: false,
        metaKey: true,
        altKey: false,
        shiftKey: true,
      }),
    ).toBe("CommandOrControl+Shift+F9");
    expect(
      formatRecordedShortcut({
        key: " ",
        ctrlKey: true,
        metaKey: false,
        altKey: false,
        shiftKey: false,
      }),
    ).toBe("CommandOrControl+Space");

    // Incomplete or control navigation keys return null
    expect(
      formatRecordedShortcut({
        key: "Control",
        ctrlKey: true,
        metaKey: false,
        altKey: false,
        shiftKey: false,
      }),
    ).toBeNull();
    expect(
      formatRecordedShortcut({
        key: "h",
        ctrlKey: false,
        metaKey: false,
        altKey: false,
        shiftKey: false,
      }),
    ).toBeNull();
    expect(
      formatRecordedShortcut({
        key: "Escape",
        ctrlKey: true,
        metaKey: false,
        altKey: false,
        shiftKey: false,
      }),
    ).toBeNull();
  });
});
