export type ProfitabilityVariation = {
  variationId: string;
  name: string;
  sizeKey: string | null;
  price: number;
  profitAmount: number | null;
  profitPerc: number | null;
  baseCostAmount: number | null;
  variableRate: number | null;
  targetMargin: number;
  recommendedPrice: number | null;
};

export function recommendedMenuPrice(
  baseCost: number,
  variableRate: number,
  target: number
) {
  const divisor = 1 - (variableRate + target) / 100;
  if (
    ![baseCost, variableRate, target].every(Number.isFinite) ||
    baseCost < 0 ||
    divisor <= 0
  )
    return null;
  return Math.ceil((baseCost / divisor - 1e-9) * 100) / 100;
}

export function simulatedMenuMargin(
  variation: ProfitabilityVariation,
  price: number
) {
  if (
    variation.baseCostAmount == null ||
    variation.variableRate == null ||
    !Number.isFinite(price) ||
    price <= 0
  )
    return null;
  return (
    100 - variation.variableRate - (variation.baseCostAmount / price) * 100
  );
}

export function profitabilityStatus(profits: ProfitabilityVariation[]) {
  if (
    !profits.length ||
    profits.some((profit) => profit.profitPerc == null || profit.price <= 0)
  )
    return "missing";
  return profits.some(
    (profit) => profit.profitPerc! < profit.targetMargin - 0.05
  )
    ? "raise"
    : "healthy";
}

const SIZE_ORDER = [
  "pizza-individual",
  "pizza-small",
  "pizza-medium",
  "pizza-big",
  "pizza-bigger",
];
export function compareProfitabilitySizes(
  a: ProfitabilityVariation,
  b: ProfitabilityVariation
) {
  const rank = (key: string | null) => {
    const index = SIZE_ORDER.indexOf(key || "");
    return index < 0 ? 99 : index;
  };
  return (
    rank(a.sizeKey) - rank(b.sizeKey) || a.name.localeCompare(b.name, "pt-BR")
  );
}

export type IngredientRise = {
  id: string;
  name: string;
  changePercent: number;
  comparison: "week" | "month";
};
export type MenuCostRadar = {
  state: "available" | "empty" | "error";
  reportId: string | null;
  savedAt: string | null;
  current: boolean;
  partial: boolean;
  byItem: Record<string, IngredientRise[]>;
};

type RadarIngredient = {
  itemId: string;
  name: string;
  changePercent: number | null;
  monthlyChangePercent?: number | null;
  affectedPrices?: { itemId: string; channelKey: string }[];
};

// Keep weekly/monthly comparisons explicit. Never infer a size/channel link from a product-only legacy snapshot.
export function ingredientRisesByMenuItem(
  items: RadarIngredient[],
  channel: string,
  itemIds: string[]
) {
  const allowed = new Set(itemIds);
  const byItem: MenuCostRadar["byItem"] = {};
  for (const item of items) {
    const week = item.changePercent ?? 0;
    const month = item.monthlyChangePercent ?? 0;
    const changePercent = Math.max(week, month);
    if (!Number.isFinite(changePercent) || changePercent <= 0) continue;
    const rise: IngredientRise = {
      id: item.itemId,
      name: item.name,
      changePercent,
      comparison: week >= month ? "week" : "month",
    };
    for (const id of new Set(
      (item.affectedPrices || [])
        .filter(
          (price) =>
            price.channelKey.toLowerCase() === channel.toLowerCase() &&
            allowed.has(price.itemId)
        )
        .map((price) => price.itemId)
    )) {
      const rises = (byItem[id] ??= []);
      if (!rises.some((existing) => existing.id === rise.id)) rises.push(rise);
    }
  }
  for (const rises of Object.values(byItem))
    rises.sort((a, b) => b.changePercent - a.changePercent);
  return byItem;
}
