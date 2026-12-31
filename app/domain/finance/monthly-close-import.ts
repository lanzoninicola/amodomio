export const importFields = [
  ["receitaExtratoBancoAmount", "Recebimentos bancários", true],
  ["receitaDinheiroAmount", "Recebimentos em dinheiro", true],
  ["faturamentoMensalAmount", "Faturamento mensal", true],
  ["custoFixoTotalAmount", "Total dos custos fixos", true],
  ["custoVariavelTotalAmount", "Total dos custos variáveis", true],
  ["entradasNaoOperacionaisAmount", "Entradas não operacionais", true],
  ["saidasNaoOperacionaisAmount", "Saídas não operacionais", true],
  ["entradasInvestimentoAmount", "Entradas de investimentos", true],
  ["saidasInvestimentoAmount", "Saídas de investimentos", true],
  ["custoFixoPlanoSaudeAmount", "Plano de saúde", false],
  ["custoFixoFolhaFuncionariosAmount", "Folha de funcionários", false],
  ["custoFixoProlaboreAmount", "Pró-labore", false],
  ["custoFixoRetiradaProlaboreAmount", "Retirada de lucro / pró-labore", false],
  ["custoFixoRetiradaResultadoAmount", "Retirada de lucro / resultado", false],
  ["custoFixoParcelaFinanciamentoAmount", "Parcelas de financiamento", false],
  ["custoFixoAssessoriaMarketingAmount", "Assessoria de marketing", false],
  ["custoFixoTrafegoPagoAmount", "Tráfego pago", false],
  ["custoFixoFaturaCartaoAmount", "Fatura do cartão de crédito", false],
  ["custoVariavelInsumosAmount", "Insumos", false],
  ["custoVariavelEntregaAmount", "Entregas", false],
  ["custoVariavelImpostosAmount", "Impostos", false],
  ["vendaCartaoAmount", "Vendas em cartão", false],
  ["taxaCartaoPerc", "Taxa de cartão (%)", false],
  ["vendaMarketplaceAmount", "Vendas em marketplaces", false],
  ["taxaMarketplacePerc", "Taxa de marketplace (%)", false],
] as const;
export type ImportKey = (typeof importFields)[number][0];
export type ImportField = {
  value: number | null;
  status: "Identificado" | "Calculado" | "Requer revisão" | "Não identificado";
  source: string;
  note?: string;
};
export type ImportPreview = {
  referenceMonth: number;
  referenceYear: number;
  filename: string;
  fields: Record<ImportKey, ImportField>;
  warnings: string[];
  cashRevenue: number | null;
};
export function parseExcelNumber(value: unknown, format = ""): number | null {
  if (typeof value === "number")
    return Number.isFinite(value)
      ? value * (format.includes("%") ? 100 : 1)
      : null;
  if (
    typeof value !== "string" ||
    !value.trim() ||
    /^[-–—]+$/.test(value.trim()) ||
    value.startsWith("#")
  )
    return null;
  let text = value.trim().replace(/R\$|\s|%/g, "");
  const negative = /^\(.*\)$/.test(text);
  text = text.replace(/[()]/g, "");
  if (text.includes(",")) text = text.replace(/\./g, "").replace(",", ".");
  if (!/^[+-]?\d+(\.\d+)?$/.test(text)) return null;
  const result = Number(text) * (negative ? -1 : 1);
  return Number.isFinite(result) ? result : null;
}
export function mergeMonthlyCloseImport(
  existing: Record<string, any> | null,
  patch: Record<string, unknown>
) {
  const values: Record<string, any> = { ...existing, ...patch };
  for (const [key] of importFields)
    values[key] = patch[key] ?? existing?.[key] ?? 0;
  if (patch.custoFixoTrafegoPagoAmount == null)
    values.custoFixoTrafegoPagoAmount =
      existing?.custoVariavelMarketingAmount ??
      existing?.custoFixoTrafegoPagoAmount ??
      0;
  if (patch.custoFixoPlanoSaudeAmount == null)
    values.custoFixoPlanoSaudeAmount =
      existing?.custoFixoPlanoSaudeAmount ||
      existing?.custoFixoFolhaAmount ||
      0;
  return values;
}
export function validateImportValues(values: Record<string, unknown>) {
  if (
    !values ||
    Array.isArray(values) ||
    !Number.isInteger(values.referenceMonth) ||
    Number(values.referenceMonth) < 1 ||
    Number(values.referenceMonth) > 12 ||
    !Number.isInteger(values.referenceYear) ||
    Number(values.referenceYear) < 2000 ||
    Number(values.referenceYear) > 2100
  )
    throw new Error("Período inválido.");
  const keys = new Set<string>([
    "referenceMonth",
    "referenceYear",
    ...importFields.map(([key]) => key),
  ]);
  for (const [key, value] of Object.entries(values)) {
    if (
      !keys.has(key) ||
      typeof value !== "number" ||
      !Number.isFinite(value) ||
      Math.abs(value) > 1e12
    )
      throw new Error("Valores inválidos na revisão.");
    if (key.endsWith("Perc") && (value < 0 || value > 100))
      throw new Error("Percentuais devem estar entre 0 e 100.");
  }
}
