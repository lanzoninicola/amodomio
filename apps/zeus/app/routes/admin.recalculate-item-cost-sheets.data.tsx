import { json, type LoaderFunctionArgs } from "@remix-run/node";
import { scanItemCostSheetsForBulkRecalculation } from "~/domain/costs/item-cost-sheet-bulk-recalculate.server";
import { parseRouteFilters, type RouteFilters, type RootSheetOption } from "~/domain/item-cost-sheet/recalculate-filters";
import type { ItemCostSheetBulkScanResult } from "~/domain/costs/item-cost-sheet-bulk-recalculate.server";
import { authenticator } from "~/domain/auth/google.server";
import prismaClient from "~/lib/prisma/client.server";

export type LoaderData = {
  scan: ItemCostSheetBulkScanResult;
  filters: RouteFilters;
  rootSheetOptions: RootSheetOption[];
  channels: Array<{ id: string; key: string; name: string }>;
};


export async function loader({ request }: LoaderFunctionArgs) {
  if (!(await authenticator.isAuthenticated(request))) {
    throw new Response("Não autorizado", { status: 401 });
  }
  const db = prismaClient as any;
  const url = new URL(request.url);
  const filters = parseRouteFilters(url.searchParams);
  const page = Math.max(
    1,
    Math.floor(Number(url.searchParams.get("page")) || 1)
  );

  const channels = await db.itemSellingChannel.findMany({

    where: { isActive: true },
    select: { id: true, key: true, name: true },
    orderBy: [{ sortOrderIndex: "asc" }, { name: "asc" }],
  });
  const selectedChannel =
    channels.find(
      (channel: any) => String(channel.id) === String(filters.channelId || "")
    ) ||
    channels.find(
      (channel: any) =>
        String(channel.key || "")
          .trim()
          .toLowerCase() === "cardapio"
    ) ||
    channels[0] ||
    null;
  filters.channelId = selectedChannel
    ? String(selectedChannel.id || "")
    : undefined;

  const visibleItemWhere = filters.channelId
    ? {
        ItemSellingChannelItem: {
          some: {
            itemSellingChannelId: filters.channelId,
            visible: true,
          },
        },
      }
    : undefined;

  const rootSheetOptionsPromise = db.itemCostSheet.findMany({
    where: {
      baseItemCostSheetId: null,
      ...(visibleItemWhere ? { Item: { is: visibleItemWhere } } : {}),
    },
    select: {
      id: true,
      itemId: true,
      name: true,
      Item: { select: { name: true } },
    },
    orderBy: [{ updatedAt: "desc" }],
    take: 300,
  });

  const scanPromise = scanItemCostSheetsForBulkRecalculation({
    rootSheetId:
      filters.filterKind === "sheet" ? filters.rootSheetId : undefined,
    itemId: filters.filterKind === "item" ? filters.itemId : undefined,
    search:
      filters.filterKind === "sheet" || filters.filterKind === "item"
        ? undefined
        : filters.search,
    onlyActive: filters.onlyActive,
    onlyWithComponents: filters.onlyWithComponents,
    channelId: filters.channelId,
    page,
  });

  const payload = Promise.all([scanPromise, rootSheetOptionsPromise]).then(
    ([scan, rawSheets]): LoaderData => ({
      scan,
      filters,
      channels: channels.map((channel: any) => ({
        id: String(channel.id || ""),
        key: String(channel.key || ""),
        name: String(channel.name || channel.key || "Canal"),
      })),
      rootSheetOptions: rawSheets.map((sheet: any) => ({
        id: String(sheet.id || ""),
        name: String(sheet.name || "").trim(),
        itemName: String(sheet.Item?.name || ""),
        itemId: String(sheet.itemId || ""),
      })),
    })
  );

  return json({ payload: await payload }, { headers: { "Cache-Control": "no-store" } });
}

