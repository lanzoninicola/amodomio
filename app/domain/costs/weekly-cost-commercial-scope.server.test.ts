import { describe, expect, it, vi } from "vitest";
import { loadWeeklyCostCommercialSheets } from "./weekly-cost-commercial-scope.server";

function sheet(itemChannels: string[], lineChannels: string[]) {
  return {
    id: "sheet",
    name: "Pizza",
    itemId: "pizza",
    itemVariationId: "large",
    baseItemCostSheetId: "root",
    Item: {
      ItemSellingChannelItem: itemChannels.map((id) => ({
        itemSellingChannelId: id,
      })),
      ItemSellingInfo: {
        ItemGroup: {
          ProductLine: {
            ProductLineSellingChannel: lineChannels.map((id) => ({
              itemSellingChannelId: id,
            })),
          },
        },
      },
    },
  };
}
describe("weekly cost commercial scope", () => {
  it.each([
    [["cardapio"], ["cardapio"], ["cardapio"]],
    [["aiqfome"], ["aiqfome"], ["aiqfome"]],
    [["cardapio", "aiqfome"], ["cardapio"], ["cardapio"]],
    [["cardapio"], ["aiqfome"], []],
    [[], ["cardapio"], []],
    [["aiqfome"], [], []],
  ])(
    "requires item and product line visibility in the same channel (%j, %j)",
    async (item, line, expected) => {
      const findMany = vi.fn().mockResolvedValue([sheet(item, line)]);
      const result = await loadWeeklyCostCommercialSheets(
        { itemCostSheet: { findMany } } as never,
        ["root"]
      );
      expect(result.flatMap((row) => row.channelIds)).toEqual(expected);
      expect(findMany.mock.calls[0][0].where).toMatchObject({
        isActive: true,
        ItemVariation: { deletedAt: null, Variation: { deletedAt: null } },
        Item: {
          active: true,
          canSell: true,
          archivedAt: null,
          ItemSellingChannelItem: { some: { visible: true } },
          ItemSellingInfo: {
            upcoming: false,
            ItemGroup: { ProductLine: { active: true } },
          },
        },
      });
    }
  );
  it("returns no commercial impact without an affected sheet", async () => {
    const findMany = vi.fn();
    expect(
      await loadWeeklyCostCommercialSheets(
        { itemCostSheet: { findMany } } as never,
        []
      )
    ).toEqual([]);
    expect(findMany).not.toHaveBeenCalled();
  });
});
