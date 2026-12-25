import prisma from "~/lib/prisma/client.server";
import { menuItemSellingPriceUtilityEntity } from "~/domain/cardapio/menu-item-selling-price-utility.entity";
import {
  computeNativeItemSellingPriceBreakdown,
  listSizeMapByKey,
  pickLatestActiveSheet,
  resolveVariationSizeKey,
} from "~/domain/item/item-selling-price-calculation.server";
import { buildSellingPriceReviewMetrics } from "~/domain/item/item-selling-price-review";

// Uses the same native calculation as the existing selling-price review, for every size/channel.
export async function loadWeeklySellingPriceReview(itemIds: string[]) {
  if (!itemIds.length) return [];
  const [prices, sheets, config, sizes] = await Promise.all([
    prisma.itemSellingPriceVariation.findMany({
      where: {
        itemId: { in: itemIds },
        Item: { active: true, canSell: true },
        ItemVariation: { deletedAt: null },
      },
      include: {
        Item: { select: { name: true } },
        ItemVariation: { include: { Variation: true } },
        ItemSellingChannel: true,
      },
    }),
    prisma.itemCostSheet.findMany({
      where: { itemId: { in: itemIds }, isActive: true },
    }),
    menuItemSellingPriceUtilityEntity.getSellingPriceConfig(),
    listSizeMapByKey(),
  ]);
  return prices
    .map((price) => {
      const sheet = pickLatestActiveSheet(
        sheets.filter(
          (sheet) =>
            sheet.itemId === price.itemId &&
            sheet.itemVariationId === price.itemVariationId
        )
      );
      const key = resolveVariationSizeKey({
        variationCode: price.ItemVariation.Variation.code,
        variationName: price.ItemVariation.Variation.name,
      });
      const breakdown = sheet
        ? computeNativeItemSellingPriceBreakdown({
            channel: price.ItemSellingChannel,
            itemCostAmount: sheet.costAmount,
            sellingPriceConfig: config,
            size: key ? sizes.get(key) ?? null : null,
          })
        : null;
      const metrics = buildSellingPriceReviewMetrics({
        priceAmount: price.priceAmount,
        breakdown,
        hasActiveSheet: Boolean(sheet),
      });
      return {
        itemId: price.itemId,
        itemName: price.Item.name,
        variationName: price.ItemVariation.Variation.name,
        channelName: price.ItemSellingChannel.name,
        currentPrice: price.priceAmount,
        currentCost: sheet?.costAmount ?? null,
        marginPercent: metrics.recalculatedProfitActualPerc,
        targetMarginPercent: price.ItemSellingChannel.targetMarginPerc,
        recommendedPrice: metrics.recommendedPriceAmount,
        priceGap: metrics.priceGapAmount,
        status: metrics.status,
      };
    })
    .sort((a, b) => Math.abs(b.priceGap ?? 0) - Math.abs(a.priceGap ?? 0));
}
