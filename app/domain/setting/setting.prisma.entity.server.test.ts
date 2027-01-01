import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({ findMany: vi.fn() }));
vi.mock("~/lib/prisma/client.server", () => ({
  default: { setting: { findMany: mocks.findMany } },
}));

import { settingPrismaEntity } from "./setting.prisma.entity.server";

beforeEach(() => vi.resetAllMocks());

describe("settings contexts consumed by the Select", () => {
  it("returns text values rather than database row objects", async () => {
    mocks.findMany.mockResolvedValue([{ context: "marketing-social" }, { context: "stock-gmail" }]);

    expect(await settingPrismaEntity.findAllContexts()).toEqual(["marketing-social", "stock-gmail"]);
    expect(mocks.findMany).toHaveBeenCalledWith({
      select: { context: true }, distinct: ["context"], orderBy: { context: "asc" },
    });
  });

  it("does not offer empty context values to the Select", async () => {
    mocks.findMany.mockResolvedValue([{ context: "" }, { context: "  " }, { context: "stock-gmail" }]);
    expect(await settingPrismaEntity.findAllContexts()).toEqual(["stock-gmail"]);
  });

  it("supports a database with no settings", async () => {
    mocks.findMany.mockResolvedValue([]);
    expect(await settingPrismaEntity.findAllContexts()).toEqual([]);
  });
});
