import prismaClient from "~/lib/prisma/client.server";
import { COMPARISON_UNITS, normalizeComparisonName } from "./item-comparison";

export class ItemComparisonValidationError extends Error {}

export async function loadComparisonOptions() {
  const db = prismaClient as any;
  const [brands, families] = await Promise.all([
    db.brand.findMany({ orderBy: { name: "asc" }, select: { id: true, name: true } }),
    db.itemComparisonFamily.findMany({ orderBy: { name: "asc" }, select: { id: true, name: true, comparisonUnit: true } }),
  ]);
  return { brands, families };
}

// Nested connectOrCreate keeps new labels atomic with the item write.
export async function readItemComparisonData(form: FormData, db = prismaClient as any) {
  const data: Record<string, unknown> = {};
  for (const [field, relation, model, newName] of [
    ["brandId", "Brand", "brand", "newBrandName"],
    ["comparisonFamilyId", "ComparisonFamily", "itemComparisonFamily", "newFamilyName"],
  ]) {
    if (!form.has(field)) continue;
    const id = String(form.get(field) || "").trim();
    if (!id || id === "__EMPTY__") {
      data[relation] = { disconnect: true };
    } else if (id === "__NEW__") {
      const name = String(form.get(newName) || "").trim();
      if (!name || name.length > 120) throw new ItemComparisonValidationError("Informe um nome de até 120 caracteres para marca/família.");
      const comparisonUnit = String(form.get("newFamilyUnit") || "");
      if (relation === "ComparisonFamily" && !COMPARISON_UNITS.includes(comparisonUnit as any)) throw new ItemComparisonValidationError("Unidade de comparação inválida.");
      if (relation === "ComparisonFamily") {
        const existing = await db.itemComparisonFamily.findUnique({ where: { normalizedName: normalizeComparisonName(name) }, select: { comparisonUnit: true } });
        if (existing && existing.comparisonUnit !== comparisonUnit) throw new ItemComparisonValidationError(`Esta família já existe e usa a unidade ${existing.comparisonUnit}. Selecione o cadastro existente.`);
      }
      data[relation] = { connectOrCreate: {
        where: { normalizedName: normalizeComparisonName(name) },
        create: { name, normalizedName: normalizeComparisonName(name), ...(relation === "ComparisonFamily" ? { comparisonUnit } : {}) },
      } };
    } else {
      if (!await db[model].findUnique({ where: { id }, select: { id: true } })) throw new ItemComparisonValidationError("Marca/família não encontrada.");
      data[relation] = { connect: { id } };
    }
  }
  return data;
}

export function comparisonCreateData(data: Record<string, unknown>) {
  return Object.fromEntries(Object.entries(data).filter(([, value]) => !(value as any)?.disconnect));
}
