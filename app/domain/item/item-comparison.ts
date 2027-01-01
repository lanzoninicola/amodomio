export const COMPARISON_UNITS = ["KG", "L", "UN"] as const;
export type ComparisonOptions = {
  brands: Array<{ id: string; name: string }>;
  families: Array<{ id: string; name: string; comparisonUnit: string }>;
};

export function normalizeComparisonName(value: string) {
  return value.trim().normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/\s+/g, " ");
}

export function comparisonItemWhere(familyId?: string, brandId?: string) {
  return {
    ...(familyId && familyId !== "all" ? { comparisonFamilyId: familyId === "none" ? null : familyId } : {}),
    ...(brandId && brandId !== "all" ? { brandId: brandId === "none" ? null : brandId } : {}),
  };
}

// Only physical unit conversions: a package/UN is never guessed to be kg or litres.
export function convertComparisonCost(amount: number | null, source: string | null, target: string) {
  if (amount == null || !Number.isFinite(amount) || amount < 0) return null;
  const units: Record<string, [string, number]> = { KG: ["mass", 1], G: ["mass", .001], L: ["volume", 1], ML: ["volume", .001], UN: ["count", 1] };
  const from = units[String(source || "").trim().toUpperCase()];
  const to = units[target.trim().toUpperCase()];
  return from && to && from[0] === to[0] ? amount * to[1] / from[1] : null;
}
