import { INCENSE_DURATION_SEC, MAX_INCENSE_DURATION_SEC, MAX_WARD_TALISMANS } from "./constants";
import type { EngineResult, GameState, ShopItemDefinition, ShopItemId, StepOutput } from "./types";

export const SHOP_ITEMS: readonly ShopItemDefinition[] = [
  {
    id: "reforge_stone",
    name: "重铸石",
    costSpiritStones: 80,
    summary: "获 1 枚重铸石，用于洗练法宝副词条",
  },
  {
    id: "ward_talisman",
    name: "护劫灵符",
    costSpiritStones: 120,
    summary: "下次渡劫自动护体（基础罡气 +25%，上限 3 张）",
  },
  {
    id: "incense_stick",
    name: "凝神聚气香",
    costSpiritStones: 150,
    summary: "10 分钟内全局灵气 +25%（可叠加至 30 分钟）",
  },
];

export const SHOP_ITEMS_BY_ID: Readonly<Record<ShopItemId, ShopItemDefinition>> = {
  reforge_stone: SHOP_ITEMS[0] as ShopItemDefinition,
  ward_talisman: SHOP_ITEMS[1] as ShopItemDefinition,
  incense_stick: SHOP_ITEMS[2] as ShopItemDefinition,
};

/** Spend Spirit Stones at the Cave Market for reforge stones, ward talismans, or incense. */
export function buyShopItem(state: GameState, itemId: ShopItemId): EngineResult<StepOutput> {
  const item = SHOP_ITEMS_BY_ID[itemId];
  if (state.spiritStones < item.costSpiritStones) {
    return {
      ok: false,
      error: {
        code: "INSUFFICIENT_STONES",
        message: `灵石不足：兑换「${item.name}」需 ${item.costSpiritStones} 灵石。`,
        details: { required: item.costSpiritStones, owned: state.spiritStones, itemId },
      },
    };
  }

  if (itemId === "ward_talisman" && state.wardTalismans >= MAX_WARD_TALISMANS) {
    return {
      ok: false,
      error: {
        code: "INVALID_ACTION",
        message: `护劫灵符已达持有上限（${MAX_WARD_TALISMANS} 张）。`,
        details: { wardTalismans: state.wardTalismans, max: MAX_WARD_TALISMANS },
      },
    };
  }

  if (itemId === "incense_stick" && state.incenseRemainingSec >= MAX_INCENSE_DURATION_SEC) {
    return {
      ok: false,
      error: {
        code: "INVALID_ACTION",
        message: "凝神聚气香时长已满（上限 30 分钟）。",
        details: { incenseRemainingSec: state.incenseRemainingSec, max: MAX_INCENSE_DURATION_SEC },
      },
    };
  }

  const nextStones = state.spiritStones - item.costSpiritStones;
  let nextState: GameState;
  switch (itemId) {
    case "reforge_stone":
      nextState = {
        ...state,
        spiritStones: nextStones,
        reforgeStones: state.reforgeStones + 1,
      };
      break;
    case "ward_talisman":
      nextState = {
        ...state,
        spiritStones: nextStones,
        wardTalismans: state.wardTalismans + 1,
      };
      break;
    case "incense_stick":
      nextState = {
        ...state,
        spiritStones: nextStones,
        incenseRemainingSec: Math.min(
          MAX_INCENSE_DURATION_SEC,
          state.incenseRemainingSec + INCENSE_DURATION_SEC,
        ),
      };
      break;
  }

  return {
    ok: true,
    value: {
      state: nextState,
      events: [{ type: "shopPurchased", itemId, costSpiritStones: item.costSpiritStones }],
    },
  };
}
