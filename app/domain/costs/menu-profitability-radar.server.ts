import { loadLatestWeeklyCostReport } from "./weekly-cost-report-snapshot.server";
import {
  ingredientRisesByMenuItem,
  type MenuCostRadar,
} from "~/domain/item/menu-profitability";

export async function loadMenuProfitabilityRadar(
  channel: string,
  itemIds: string[]
): Promise<MenuCostRadar> {
  const empty: MenuCostRadar = {
    state: "empty",
    reportId: null,
    savedAt: null,
    current: false,
    partial: false,
    byItem: {},
  };
  try {
    const snapshot = await loadLatestWeeklyCostReport();
    if (!snapshot) return empty;
    return {
      state: "available",
      reportId: snapshot.id,
      savedAt: snapshot.savedAt,
      current: snapshot.isCurrentPeriod,
      partial: snapshot.recalculation.failures.length > 0,
      byItem: ingredientRisesByMenuItem(
        snapshot.report.items,
        channel,
        itemIds
      ),
    };
  } catch (error) {
    console.error(
      "[menu-profitability] Could not load saved cost radar",
      error
    );
    return { ...empty, state: "error" };
  }
}
