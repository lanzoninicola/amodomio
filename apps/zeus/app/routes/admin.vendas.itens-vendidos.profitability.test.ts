import { beforeEach, describe, expect, it, vi } from "vitest";
const mocks = vi.hoisted(() => ({
  channels: vi.fn(),
  items: vi.fn(),
  counts: vi.fn(),
  tags: vi.fn(),
  radar: vi.fn(),
}));
vi.mock("~/lib/prisma/client.server", () => ({
  default: {
    itemSellingChannel: { findMany: mocks.channels },
    item: { count: mocks.counts, findMany: mocks.items },
    tag: { findMany: mocks.tags },
  },
}));
vi.mock("~/domain/costs/menu-profitability-radar.server", () => ({
  loadMenuProfitabilityRadar: mocks.radar,
}));
vi.mock("~/domain/cardapio/menu-item-size.entity.server", () => ({
  menuItemSizePrismaEntity: { findAll: vi.fn().mockResolvedValue([]) },
}));
import { loader } from "./admin.vendas.itens-vendidos.$channel";
import { menuItemSellingPriceUtilityEntity } from "~/domain/cardapio/menu-item-selling-price-utility.entity";

beforeEach(() => {
  vi.clearAllMocks();
  vi.spyOn(
    menuItemSellingPriceUtilityEntity,
    "getSellingPriceConfig"
  ).mockResolvedValue({ dnaPercentage: 60 } as any);
  mocks.channels.mockResolvedValue([
    {
      id: "channel",
      key: "cardapio",
      name: "Cardápio",
      targetMarginPerc: 18,
      taxPerc: 5,
      isMarketplace: false,
    },
  ]);
  mocks.counts.mockResolvedValue(1);
  mocks.tags.mockResolvedValue([]);
  mocks.items.mockResolvedValue([
    {
      id: "pizza",
      name: "Nutella",
      canSell: true,
      active: true,
      ItemVariation: [
        { id: "medium", Variation: { name: "Médio", code: "medio" } },
      ],
      ItemSellingChannelItem: [
        { itemSellingChannelId: "channel", visible: true },
      ],
      ItemSellingPriceVariation: [
        {
          itemVariationId: "medium",
          priceAmount: 80,
          ItemVariation: {
            id: "medium",
            Variation: { name: "Médio", code: "medio" },
          },
        },
      ],
      ItemCostSheet: [
        {
          id: "sheet",
          itemVariationId: "medium",
          costAmount: 20,
          activatedAt: new Date("2026-12-28"),
        },
      ],
    },
  ]);
});
const request = () => ({
  request: new Request(
    "http://localhost/admin/vendas/itens-vendidos/cardapio?view=cards"
  ),
  params: { channel: "cardapio" },
  context: {},
});
describe("menu profitability loader", () => {
  it("streams the saved Radar as a top-level promise without blocking catalog data", async () => {
    mocks.radar.mockReturnValue(new Promise(() => {}));
    const response = (await loader(request())) as any;
    expect(response.data.status).toBe(200);
    expect(response.data.radar).toBeInstanceOf(Promise);
    expect(response.data.payload.rows[0].profits[0]).toMatchObject({
      profitPerc: 15,
      variableRate: 60,
      recommendedPrice: 90.91,
      targetMargin: 18,
    });
    expect(response.data.payload.profitabilitySummary).toEqual({
      raise: 1,
      healthy: 0,
      missing: 0,
    });
    expect(mocks.radar).toHaveBeenCalledWith("cardapio", ["pizza"]);
    response.cancel();
  });
  it("includes marketplace commission in both suggested price and simulation base", async () => {
    mocks.channels.mockResolvedValue([
      {
        id: "channel",
        key: "cardapio",
        name: "Canal",
        targetMarginPerc: 18,
        taxPerc: 5,
        isMarketplace: true,
      },
    ]);
    mocks.radar.mockResolvedValue({ state: "empty", byItem: {} });
    const response = (await loader(request())) as any;
    expect(response.data.payload.rows[0].profits[0]).toMatchObject({
      profitPerc: 10,
      variableRate: 65,
      recommendedPrice: 117.65,
    });
    response.cancel();
  });
});
