import { beforeEach, expect, it, vi } from "vitest";
const mocks = vi.hoisted(() => ({ authenticated: vi.fn(), create: vi.fn(), update: vi.fn() }));
vi.mock("~/domain/auth/google.server", () => ({ authenticator: { isAuthenticated: mocks.authenticated } }));
vi.mock("~/lib/prisma/client.server", () => ({ default: {
  brand: { create: mocks.create, update: mocks.update },
  itemComparisonFamily: { create: mocks.create, update: mocks.update },
} }));
import { action, loader } from "./admin.item-comparison-families";
function request(fields: Record<string, string>) {
  const form = new FormData(); for (const [key, value] of Object.entries(fields)) form.set(key, value);
  return new Request("https://example.test/admin/item-comparison-families", { method: "POST", body: form });
}
beforeEach(() => { vi.resetAllMocks(); mocks.authenticated.mockResolvedValue({ email: "admin@example.test" }); });
it("requires authentication for catalog changes", async () => {
  mocks.authenticated.mockResolvedValue(null);
  const result = await action({ request: request({ kind: "brand", name: "Marca" }) } as any);
  expect(result.headers.get("Location")).toBe("/login"); expect(mocks.create).not.toHaveBeenCalled();
});
it("requires authentication for catalog reads", async () => {
  mocks.authenticated.mockResolvedValue(null);
  const result = await loader({ request: new Request("https://example.test/") } as any);
  expect(result).toBeInstanceOf(Response);
  expect((result as Response).headers.get("Location")).toBe("/login");
});
it("normalizes names and saves the selected family unit", async () => {
  const result = await action({ request: request({ kind: "family", name: " Cremes de Avelã ", comparisonUnit: "KG" }) } as any);
  expect(result.status).toBe(200);
  expect(mocks.create).toHaveBeenCalledWith({ data: { name: "Cremes de Avelã", normalizedName: "cremes de avela", comparisonUnit: "KG" } });
});
it("rejects unsupported units before saving", async () => {
  const result = await action({ request: request({ kind: "family", name: "Cremes", comparisonUnit: "POTE" }) } as any);
  expect(result.status).toBe(400); expect(mocks.create).not.toHaveBeenCalled();
});
it("updates a brand without recreating it or changing item links", async () => {
  await action({ request: request({ kind: "brand", id: "b", name: "Marca" }) } as any);
  expect(mocks.update).toHaveBeenCalledWith({ where: { id: "b" }, data: { name: "Marca", normalizedName: "marca" } });
  expect(mocks.create).not.toHaveBeenCalled();
});
it("reports duplicate labels as a validation error", async () => {
  mocks.create.mockRejectedValue({ code: "P2002" });
  const result = await action({ request: request({ kind: "brand", name: "Marca" }) } as any);
  expect(result.status).toBe(400); expect((await result.json()).error).toContain("Já existe");
});
