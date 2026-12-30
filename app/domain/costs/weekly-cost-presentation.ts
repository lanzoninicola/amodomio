import type { loadWeeklySellingPriceReview } from "./weekly-selling-price-review.server";

export type WeeklyCostPrice = Awaited<
  ReturnType<typeof loadWeeklySellingPriceReview>
>[number];
export const DEFAULT_WEEKLY_COST_FILTERS = {
  status: "rise",
  channel: "cardapio",
  size: "medio",
};
const normalize = (value: string) =>
  value
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .trim()
    .toLowerCase();
export function weeklyCostPriceKeys(row: WeeklyCostPrice) {
  const size = normalize(row.sizeKey || row.variationName)
    .replace(/^tamanho\s+/, "")
    .replace(/^pizza-/, "");
  const sizeAliases: Record<string, string> = {
    medium: "medio",
    media: "medio",
    medio: "medio",
    base: "medio",
    m: "medio",
    big: "grande",
    grande: "grande",
    bigger: "familia",
    family: "familia",
    familia: "familia",
    small: "pequeno",
    pequena: "pequeno",
    pequeno: "pequeno",
    individual: "individual",
  };
  return {
    channel: normalize(row.channelKey || row.channelName),
    size: sizeAliases[size] ?? size,
  };
}
export function weeklyCostPriceOptions(prices: WeeklyCostPrice[]) {
  const channels = new Map([["cardapio", "Cardápio"]]);
  const sizes = new Map([["medio", "Médio"]]);
  for (const row of prices) {
    const keys = weeklyCostPriceKeys(row);
    if (!channels.has(keys.channel))
      channels.set(keys.channel, row.channelName);
    if (!sizes.has(keys.size)) sizes.set(keys.size, row.variationName);
  }
  const options = (map: Map<string, string>) =>
    [...map]
      .map(([value, label]) => ({ value, label }))
      .sort((a, b) =>
        a.label.localeCompare(b.label, "pt-BR", { numeric: true })
      );
  return { channels: options(channels), sizes: options(sizes) };
}
export function weeklyCostAffectedPrices(
  item: {
    affectedPrices?: WeeklyCostPrice[];
    affectedSheets: { itemId?: string }[];
  },
  prices: WeeklyCostPrice[]
) {
  // Older snapshots do not carry a per-ingredient price list.
  if (item.affectedPrices) return item.affectedPrices;
  const ids = new Set(
    item.affectedSheets.map((sheet) => sheet.itemId).filter(Boolean)
  );
  return prices.filter((row) => ids.has(row.itemId));
}
export function filterWeeklyCostPrices(
  prices: WeeklyCostPrice[],
  channel: string,
  size: string
) {
  return prices.filter((row) => {
    const keys = weeklyCostPriceKeys(row);
    return (
      (channel === "all" || keys.channel === channel) &&
      (size === "all" || keys.size === size)
    );
  });
}

export function summarizeWeeklyAffectedProducts(prices: WeeklyCostPrice[]) {
  const products = new Set<string>();
  const belowTarget = new Set<string>();
  const priceChanges = new Set<string>();
  for (const row of prices) {
    products.add(row.itemId);
    if (
      row.marginPercent != null &&
      row.marginPercent < row.targetMarginPercent
    ) {
      belowTarget.add(row.itemId);
    }
    if (
      row.recommendedPrice != null &&
      Math.round(row.recommendedPrice * 100) !==
        Math.round(row.currentPrice * 100)
    ) {
      priceChanges.add(row.itemId);
    }
  }
  return {
    products: products.size,
    belowTarget: belowTarget.size,
    priceChanges: priceChanges.size,
  };
}
