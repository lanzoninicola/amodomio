import { createHash } from "node:crypto";
import prisma from "~/lib/prisma/client.server";
import { wuzapiOperation } from "~/domain/wuzapi/wuzapi.service.server";
import { normalize_phone_e164_br } from "~/domain/crm/normalize-phone.server";
import { getWeeklyCostReviewSettings } from "./weekly-cost-review-settings.server";
import { loadWeeklyCostReview } from "./weekly-cost-review.server";

type Report = Awaited<ReturnType<typeof loadWeeklyCostReview>>;
const money = (n: number | null) =>
  n == null
    ? "sem base"
    : n.toLocaleString("pt-BR", {
        style: "currency",
        currency: "BRL",
        maximumFractionDigits: 4,
      });
const date = (d: Date | string) =>
  new Date(d).toLocaleDateString("pt-BR", { timeZone: "America/Sao_Paulo" });
const safeName = (name: string) =>
  name.replace(/[\r\n*_`]/g, " ").slice(0, 100);

export function formatWeeklyCostMessage(
  report: Report,
  recalculatedSheets: number,
  failures: WeeklyCostFailure[] = []
) {
  const rises = report.items
    .filter((item) => (item.changePercent ?? 0) > 0)
    .sort((a, b) => b.changePercent! - a.changePercent!);
  // One entry per insumo: use its largest increase if multiple purchase variations exist.
  const top = rises
    .filter(
      (item, index) =>
        rises.findIndex((candidate) => candidate.itemId === item.itemId) ===
        index
    )
    .slice(0, 5);
  return [
    "*Amodomio | Custos da semana*",
    `${date(report.period.start)} a ${date(new Date(+report.period.end - 1))}`,
    "",
    "*Top 5 altas de insumos*",
    ...(top.length
      ? top.map(
          (item, index) =>
            `${index + 1}. ${safeName(
              item.name
            )}: +${item.changePercent!.toFixed(2)}% (${money(
              item.baselineAverage
            )} → ${money(item.recentAverage)}/${item.unit})`
        )
      : ["Nenhuma alta com base comparável nesta semana."]),
    "",
    `${recalculatedSheets} fichas/variações recalculadas.`,
    ...(failures.length
      ? [
          `*Atenção: ${failures.length} falha(s) no recálculo. Custos podem estar desatualizados.*`,
          ...failures
            .slice(0, 5)
            .map(
              ({ step, error }) =>
                `- ${safeName(step)}: ${safeName(error.replace(/\s+/g, " "))}`
            ),
        ]
      : []),
    `${report.summary.rises} altas e ${report.summary.drops} quedas de pelo menos 5%; ${report.summary.affectedSheets} fichas potencialmente afetadas.`,
    `${
      report.items.filter((item) => item.status === "no-baseline").length
    } variações sem base anterior.`,
    "Comparei a média semanal com os 28 dias anteriores. Preços de venda aguardam revisão.",
    ...(report.summary.rises + report.summary.drops > 0
      ? ["Relatório detalhado em anexo (.txt)."]
      : []),
  ].join("\n");
}

export function formatWeeklyCostAttachment(report: Report) {
  return [
    "AMODOMIO — REVISÃO SEMANAL DE CUSTOS",
    `Semana: ${date(report.period.start)} a ${date(
      new Date(+report.period.end - 1)
    )}`,
    "Fonte: entradas importadas de insumos, sem movimentos excluídos. Médias simples por registro, não ponderadas por volume.",
    "Comparação: semana completa versus 28 dias anteriores. Unidades normalizadas; variações separadas. Limiar de revisão: 5%.",
    `Registros excluídos das métricas: ${report.excludedSamples}. Sem base comparável não há percentual calculado.`,
    "Vínculos indicam impacto potencial, não causalidade nem aumento automático do preço de venda.",
    "",
    "REVISÃO DE PREÇOS POR VARIAÇÃO E CANAL (configurações atuais)",
    ...(report.priceReviews ?? []).map(
      (row) =>
        `${row.itemName} | ${row.variationName} | ${
          row.channelName
        }: custo ${money(row.currentCost)}, venda ${money(
          row.currentPrice
        )}, margem ${row.marginPercent?.toFixed(2) ?? "sem dados"}% (meta ${
          row.targetMarginPercent
        }%), sugerido ${money(row.recommendedPrice)}, diferença ${money(
          row.priceGap
        )} | ${row.status}`
    ),
    "Sugestões calculadas pelo fluxo existente de revisão de preços; nenhuma alteração automática de venda.",
    "",
    ...report.items.flatMap((item) => [
      `${item.name} | variação ${item.variationId} | ${item.status}`,
      `Base: ${money(item.baselineAverage)} (${
        item.baselineSamples
      } registros); semana: ${money(item.recentAverage)} (${
        item.recentSamples
      } registros) / ${item.unit}`,
      `Variação: ${
        item.changePercent == null
          ? "sem comparação"
          : `${item.changePercent.toFixed(2)}%`
      }`,
      `Fichas: ${
        item.affectedSheets
          .map((sheet) => `${sheet.name} [${sheet.id}]`)
          .join("; ") || "nenhuma vinculada"
      }`,
      `Produtos afetados: ${item.affectedMenuItemIds.length}. Revisar margens por tamanho e canal na revisão de preços.`,
      "",
    ]),
  ].join("\n");
}

const STALE_CLAIM_MS = 15 * 60_000;

export type WeeklyCostFailure = { step: string; error: string };

// A persistent claim is made before any provider call. Unknown outcomes require
// manual review, except for stages marked retryable (safe to run twice).
export async function runWeeklyStage(
  key: string,
  work: () => Promise<Record<string, string | number>>,
  { retryable = false } = {}
) {
  const id = `weekly-cost:${createHash("sha256").update(key).digest("hex")}`;
  try {
    await prisma.wppEvent.create({
      data: {
        id,
        type: "weekly-cost-job",
        direction: "outbound",
        payload: { key, status: "running" },
      },
    });
  } catch (error) {
    if ((error as { code?: string }).code !== "P2002") throw error;
    const existing = await prisma.wppEvent.findUniqueOrThrow({ where: { id } });
    const payload = existing.payload as {
      status?: string;
      result?: Record<string, string | number>;
      claimedAt?: string;
    };
    if (payload.status === "completed") return payload.result!;
    const abandoned =
      payload.status === "needs-review" ||
      Date.now() - +new Date(payload.claimedAt ?? existing.createdAt) >
        STALE_CLAIM_MS;
    // Compare-and-swap on the old payload: only one concurrent job can reclaim.
    const reclaimed =
      retryable &&
      abandoned &&
      (
        await prisma.wppEvent.updateMany({
          where: { id, payload: { equals: existing.payload! } },
          data: {
            payload: {
              key,
              status: "running",
              claimedAt: new Date().toISOString(),
            },
          },
        })
      ).count === 1;
    if (!reclaimed)
      throw new Error(
        `Weekly stage incomplete (${key}); inspect persisted execution before retrying`
      );
  }
  try {
    const result = await work();
    await prisma.wppEvent.update({
      where: { id },
      data: { payload: { key, status: "completed", result } },
    });
    return result;
  } catch (error) {
    await prisma.wppEvent
      .update({
        where: { id },
        data: {
          payload: {
            key,
            status: "needs-review",
            error: String(error).slice(0, 500),
          },
        },
      })
      .catch(() => {});
    throw error;
  }
}

export async function deliverWeeklyCostReview(
  report: Report,
  recalculatedSheets: number,
  failures: WeeklyCostFailure[] = []
) {
  const settings = await getWeeklyCostReviewSettings();
  if (!settings.enabled) return { status: "disabled", attachment: false };
  if (settings.provider !== "wuzapi")
    throw new Error("Weekly reports currently support wuzapi only");
  const normalized = normalize_phone_e164_br(settings.phone);
  if (!normalized)
    throw new Error("Configure weekly-cost-review WhatsApp settings");
  const phone = normalized.replace(/^\+/, "");
  const key = `${report.period.start.toISOString()}:${phone}`;
  await runWeeklyStage(`${key}:text`, async () => {
    const result = await wuzapiOperation("POST", "send-text", {
      phone,
      message: formatWeeklyCostMessage(report, recalculatedSheets, failures),
    });
    return {
      messageId: String(result.messageId || ""),
      status: String(result.status || "accepted"),
    };
  });
  if (report.summary.rises + report.summary.drops > 0) {
    await runWeeklyStage(`${key}:attachment`, async () => {
      const document = `data:text/plain;base64,${Buffer.from(
        formatWeeklyCostAttachment(report),
        "utf8"
      ).toString("base64")}`;
      const result = await wuzapiOperation("POST", "send-document/txt", {
        phone,
        document,
        fileName: `custos-semana-${report.period.start
          .toISOString()
          .slice(0, 10)}.txt`,
      });
      return {
        messageId: String(result.messageId || ""),
        status: String(result.status || "accepted"),
      };
    });
  }
  return {
    status: "accepted",
    attachment: report.summary.rises + report.summary.drops > 0,
  };
}
