import prisma from "~/lib/prisma/client.server";

export const WEEKLY_COST_CONTEXT = "weekly-cost-review";
export async function ensureWeeklyCostReviewSettings() {
  for (const [name, type, value] of [
    ["whatsapp.provider", "string", "wuzapi"],
    ["whatsapp.phone", "string", ""],
    ["whatsapp.enabled", "boolean", "false"],
  ]) {
    const existing = await prisma.setting.findFirst({
      where: { context: WEEKLY_COST_CONTEXT, name },
    });
    if (!existing)
      await prisma.setting.create({
        data: {
          context: WEEKLY_COST_CONTEXT,
          name,
          type,
          value,
          createdAt: new Date(),
        },
      });
  }
}

export async function getWeeklyCostReviewSettings() {
  await ensureWeeklyCostReviewSettings();
  const rows = await prisma.setting.findMany({
    where: { context: WEEKLY_COST_CONTEXT },
    orderBy: { createdAt: "desc" },
  });
  return {
    provider:
      rows.find((row) => row.name === "whatsapp.provider")?.value ?? "wuzapi",
    enabled:
      rows.find((row) => row.name === "whatsapp.enabled")?.value === "true",
    phone: rows.find((row) => row.name === "whatsapp.phone")?.value ?? "",
  };
}
