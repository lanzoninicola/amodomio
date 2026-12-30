import type { PrismaClient } from "@prisma/client";

// Publication belongs to the native Item and must be enabled for both the item
// and its product line in the same channel (as in the public menu).
export async function loadWeeklyCostCommercialSheets(
  db: PrismaClient,
  rootSheetIds: string[]
) {
  if (!rootSheetIds.length) return [];
  const sheets = await db.itemCostSheet.findMany({
    where: {
      OR: [
        { id: { in: rootSheetIds } },
        { baseItemCostSheetId: { in: rootSheetIds } },
      ],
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
    },
    select: {
      id: true,
      name: true,
      itemId: true,
      itemVariationId: true,
      baseItemCostSheetId: true,
      Item: {
        select: {
          ItemSellingChannelItem: {
            where: { visible: true },
            select: { itemSellingChannelId: true },
          },
          ItemSellingInfo: {
            select: {
              ItemGroup: {
                select: {
                  ProductLine: {
                    select: {
                      ProductLineSellingChannel: {
                        where: { visible: true },
                        select: { itemSellingChannelId: true },
                      },
                    },
                  },
                },
              },
            },
          },
        },
      },
    },
  });
  return sheets.flatMap(({ Item, ...sheet }) => {
    const lineChannels = new Set(
      Item.ItemSellingInfo?.ItemGroup?.ProductLine.ProductLineSellingChannel.map(
        (channel) => channel.itemSellingChannelId
      ) ?? []
    );
    const channelIds = Item.ItemSellingChannelItem.map(
      (channel) => channel.itemSellingChannelId
    ).filter((id) => lineChannels.has(id));
    return channelIds.length ? [{ ...sheet, channelIds }] : [];
  });
}

export type WeeklyCostCommercialSheet = Awaited<
  ReturnType<typeof loadWeeklyCostCommercialSheets>
>[number];
