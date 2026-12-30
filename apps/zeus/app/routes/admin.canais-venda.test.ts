import { beforeEach, describe, expect, it, vi } from "vitest";

const db = vi.hoisted(() => ({
  itemSellingChannel: { update: vi.fn(), delete: vi.fn(), findMany: vi.fn() },
  menuItemSellingChannel: { findMany: vi.fn() },
}));
vi.mock("~/lib/prisma/client.server", () => ({ default: db }));

import { action } from "./admin.canais-venda.$channelId";
import { loader } from "./admin.canais-venda._index";
import { menuItemSellingChannelPrismaEntity } from "~/domain/cardapio/menu-item-selling-channel.entity.server";

beforeEach(() => vi.resetAllMocks());

describe("sales channel activation", () => {
  it.each([
    ["channel-deactivate", false, "Canal desativado"],
    ["channel-activate", true, "Canal reativado"],
  ])("%s changes only the status and preserves linked prices", async (_action, isActive, message) => {
    db.itemSellingChannel.update.mockResolvedValue({ id: "channel", isActive });
    const form = new FormData();
    form.set("_action", _action);
    const response = await action({
      request: new Request("http://localhost/admin/canais-venda/channel", { method: "POST", body: form }),
      params: { channelId: "channel" },
      context: {},
    });
    expect(response.status).toBe(200);
    expect(await response.json()).toMatchObject({ message });
    expect(db.itemSellingChannel.update).toHaveBeenCalledWith({
      where: { id: "channel" }, data: { isActive },
    });
    expect(db.itemSellingChannel.delete).not.toHaveBeenCalled();
  });

  it("keeps inactive channels in management so they can be reactivated", async () => {
    db.itemSellingChannel.findMany.mockResolvedValue([{ id: "inactive", isActive: false }]);
    const response = await loader({ request: new Request("http://localhost/admin/canais-venda"), params: {}, context: {} });
    expect(await response.json()).toMatchObject({ payload: { channels: [{ id: "inactive", isActive: false }] } });
    expect(db.itemSellingChannel.findMany.mock.calls[0][0]).not.toHaveProperty("where");
  });

  it("hides disabled native channel keys from legacy tabs", async () => {
    db.itemSellingChannel.findMany.mockResolvedValue([{ key: "ifood" }]);
    db.menuItemSellingChannel.findMany.mockResolvedValue([{ key: "cardapio" }]);
    await menuItemSellingChannelPrismaEntity.findAll();
    expect(db.itemSellingChannel.findMany).toHaveBeenCalledWith({ where: { isActive: false }, select: { key: true } });
    expect(db.menuItemSellingChannel.findMany).toHaveBeenCalledWith({
      where: { key: { notIn: ["ifood"] } }, orderBy: { sortOrderIndex: "asc" },
    });
  });
});
