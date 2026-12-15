import { beforeEach, expect, it, vi } from "vitest";
const db = vi.hoisted(() => ({ findFirst: vi.fn(), create: vi.fn() }));
vi.mock("~/lib/prisma/client.server", () => ({ default: { setting: db } }));
import { getWhatsappProvider, ensureWhatsappProviderSetting, parseWhatsappProvider } from "./whatsapp-settings.server";
beforeEach(() => vi.clearAllMocks());
it("defaults to zapi without an existing setting", async () => {
  db.findFirst.mockResolvedValue(null); await expect(getWhatsappProvider()).resolves.toBe("zapi");
});
it("reads the selection on each operation", async () => {
  db.findFirst.mockResolvedValueOnce({ value: "zapi" }).mockResolvedValueOnce({ value: "wuzapi" });
  await expect(getWhatsappProvider()).resolves.toBe("zapi"); await expect(getWhatsappProvider()).resolves.toBe("wuzapi");
});
it.each(["", "invalid", "WUZAPI"])("rejects invalid provider %s", (value) => expect(() => parseWhatsappProvider(value)).toThrow());
it("creates a generic setting with context, type and default value", async () => {
  db.findFirst.mockResolvedValue(null); await ensureWhatsappProviderSetting();
  expect(db.create).toHaveBeenCalledWith({ data: expect.objectContaining({ context: "whatsapp", name: "provider", type: "string", value: "zapi" }) });
});
it("preserves an existing selection", async () => {
  db.findFirst.mockResolvedValue({ value: "wuzapi" }); await expect(ensureWhatsappProviderSetting()).resolves.toMatchObject({ value: "wuzapi" });
  expect(db.create).not.toHaveBeenCalled();
});
