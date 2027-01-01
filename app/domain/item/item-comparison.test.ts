import { beforeEach, describe, expect, it, vi } from "vitest";
import { comparisonItemWhere, convertComparisonCost, normalizeComparisonName } from "./item-comparison";
const db = vi.hoisted(() => ({
  brand: { findUnique: vi.fn() }, itemComparisonFamily: { findUnique: vi.fn() },
}));
vi.mock("~/lib/prisma/client.server", () => ({ default: db }));
import { comparisonCreateData, readItemComparisonData } from "./item-comparison.server";

describe("comparison families", () => {
  beforeEach(() => vi.resetAllMocks());
  it("normalizes accents, case and whitespace without merging different products", () => {
    expect(normalizeComparisonName("  Crèmes   de AVELÃ  ")).toBe("cremes de avela");
    expect(normalizeComparisonName("Farinha de arroz")).not.toBe(normalizeComparisonName("Farinha de trigo"));
  });
  it.each([
    [0.06, "G", "KG", 60], [60, "KG", "G", .06], [.01, "ML", "L", 10],
    [42, "KG", "KG", 42], [0, "KG", "KG", 0], [5, "UN", "KG", null],
    [5, "L", "KG", null], [5, null, "KG", null], [null, "KG", "KG", null],
  ])("converts %s/%s to %s safely", (amount, source, target, expected) => {
    expect(convertComparisonCost(amount, source, target)).toBe(expected);
  });
  it("distinguishes all families from unclassified and combines brand filters", () => {
    expect(comparisonItemWhere("all", "all")).toEqual({});
    expect(comparisonItemWhere("none", "brand")).toEqual({ comparisonFamilyId: null, brandId: "brand" });
    expect(comparisonItemWhere("family", "none")).toEqual({ comparisonFamilyId: "family", brandId: null });
  });
  it("does not clear labels when another form omits them", async () => {
    expect(await readItemComparisonData(new FormData())).toEqual({});
  });
  it("clears optional relations on update but omits disconnect on create", async () => {
    const form = new FormData(); form.set("brandId", "__EMPTY__"); form.set("comparisonFamilyId", "__EMPTY__");
    const data = await readItemComparisonData(form);
    expect(data).toEqual({ Brand: { disconnect: true }, ComparisonFamily: { disconnect: true } });
    expect(comparisonCreateData(data)).toEqual({});
  });
  it("rejects missing family IDs before any write", async () => {
    db.itemComparisonFamily.findUnique.mockResolvedValue(null);
    const form = new FormData(); form.set("comparisonFamilyId", "missing");
    await expect(readItemComparisonData(form)).rejects.toThrow("não encontrada");
  });
  it("creates new labels atomically with an item, deduplicated by normalized name", async () => {
    const form = new FormData();
    form.set("comparisonFamilyId", "__NEW__"); form.set("newFamilyName", "Cremes de avelã"); form.set("newFamilyUnit", "KG");
    const data = await readItemComparisonData(form);
    expect(data).toEqual({ ComparisonFamily: { connectOrCreate: {
      where: { normalizedName: "cremes de avela" },
      create: { name: "Cremes de avelã", normalizedName: "cremes de avela", comparisonUnit: "KG" },
    } } });
  });
  it("rejects incompatible family units and blank names", async () => {
    const form = new FormData(); form.set("comparisonFamilyId", "__NEW__");
    await expect(readItemComparisonData(form)).rejects.toThrow("nome");
    form.set("newFamilyName", "Avelã"); form.set("newFamilyUnit", "PACOTE");
    await expect(readItemComparisonData(form)).rejects.toThrow("Unidade");
  });
});

it("rejects reusing an existing family name with a different comparison unit", async () => {
  db.itemComparisonFamily.findUnique.mockResolvedValue({ comparisonUnit: "KG" });
  const form = new FormData(); form.set("comparisonFamilyId", "__NEW__"); form.set("newFamilyName", "Cremes"); form.set("newFamilyUnit", "L");
  await expect(readItemComparisonData(form)).rejects.toThrow("já existe");
});
