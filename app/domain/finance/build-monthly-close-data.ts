import { computeNetRevenueAmount } from "./compute-net-revenue-amount";

// Shared by manual save and Excel review; keep the existing rounding rules.
export function buildMonthlyCloseData(values: Record<string, unknown>) {
  const num = (key: string) => Number(values[key] ?? 0);
  const referenceMonth = num("referenceMonth");
  const referenceYear = num("referenceYear");
  const notes = String(values.notes ?? "").trim();
  const accountantDreSheetUrl = String(
    values.accountantDreSheetUrl ?? ""
  ).trim();
  const faturamentoMensalAmount = num("faturamentoMensalAmount");
  // Base de caixa: receita do mês (já líquida das operadoras) menos custos variáveis manuais
  const receitaExtratoBancoAmount = num("receitaExtratoBancoAmount");
  const receitaDinheiroAmount = num("receitaDinheiroAmount");
  const receitaBrutaAmount = receitaExtratoBancoAmount + receitaDinheiroAmount;

  // Dados informativos (alimentam cálculo da receita líquida)
  const vendaCartaoAmount = num("vendaCartaoAmount");
  const taxaCartaoPerc = num("taxaCartaoPerc");
  const vendaMarketplaceAmount = num("vendaMarketplaceAmount");
  const taxaMarketplacePerc = num("taxaMarketplacePerc");

  // Custos fixos
  const custoFixoPlanoSaudeAmount = num("custoFixoPlanoSaudeAmount");
  const custoFixoFolhaFuncionariosAmount = num(
    "custoFixoFolhaFuncionariosAmount"
  );
  const custoFixoProlaboreAmount = num("custoFixoProlaboreAmount");
  const custoFixoRetiradaProlaboreAmount = num(
    "custoFixoRetiradaProlaboreAmount"
  );
  const custoFixoRetiradaResultadoAmount = num(
    "custoFixoRetiradaResultadoAmount"
  );
  const custoFixoParcelaFinanciamentoAmount = num(
    "custoFixoParcelaFinanciamentoAmount"
  );
  const custoFixoAssessoriaMarketingAmount = num(
    "custoFixoAssessoriaMarketingAmount"
  );
  const custoFixoFaturaCartaoAmount = num("custoFixoFaturaCartaoAmount");
  const custoFixoTrafegoPagoAmount = num("custoFixoTrafegoPagoAmount");
  const custoFixoTotalAmount = num("custoFixoTotalAmount");
  const custoFixoOutrosAmount =
    custoFixoTotalAmount -
    (custoFixoPlanoSaudeAmount +
      custoFixoFolhaFuncionariosAmount +
      custoFixoProlaboreAmount +
      custoFixoRetiradaProlaboreAmount +
      custoFixoRetiradaResultadoAmount +
      custoFixoParcelaFinanciamentoAmount +
      custoFixoAssessoriaMarketingAmount +
      custoFixoTrafegoPagoAmount +
      custoFixoFaturaCartaoAmount);

  // Custos variáveis (todos manuais)
  const custoVariavelInsumosAmount = num("custoVariavelInsumosAmount");
  const custoVariavelEntregaAmount = num("custoVariavelEntregaAmount");
  const custoVariavelImpostosAmount = num("custoVariavelImpostosAmount");
  const custoVariavelTotalAmount = num("custoVariavelTotalAmount");
  const custoVariavelOutrosAmount =
    custoVariavelTotalAmount -
    (custoVariavelInsumosAmount +
      custoVariavelEntregaAmount +
      custoVariavelImpostosAmount);

  const impostoAmount = custoVariavelImpostosAmount;
  const impostoPerc =
    receitaBrutaAmount > 0
      ? Number(((impostoAmount / receitaBrutaAmount) * 100).toFixed(2))
      : 0;

  const entradasNaoOperacionaisAmount = num("entradasNaoOperacionaisAmount");
  const saidasNaoOperacionaisAmount = num("saidasNaoOperacionaisAmount");
  const entradasInvestimentoAmount = num("entradasInvestimentoAmount");
  const saidasInvestimentoAmount = num("saidasInvestimentoAmount");

  const vendaCartaoPerc =
    receitaBrutaAmount > 0 ? (vendaCartaoAmount / receitaBrutaAmount) * 100 : 0;
  const receitaBrutaCartao =
    receitaBrutaAmount > 0 ? (receitaBrutaAmount * vendaCartaoPerc) / 100 : 0;
  const taxaCartaoAmount =
    receitaBrutaCartao > 0 ? (receitaBrutaCartao * taxaCartaoPerc) / 100 : 0;
  const taxaMarketplaceAmount =
    vendaMarketplaceAmount > 0
      ? (vendaMarketplaceAmount * taxaMarketplacePerc) / 100
      : 0;

  const custoFixoTotalAmountNormalized = custoFixoTotalAmount;
  const custoVariavelTotalAmountNormalized = custoVariavelTotalAmount;

  const receitaLiquidaAmount = computeNetRevenueAmount({
    receitaBrutaAmount,
    vendaCartaoAmount,
    taxaCartaoPerc,
    impostoPerc,
    vendaMarketplaceAmount,
    taxaMarketplacePerc,
  });
  const custoFixoPerc =
    receitaLiquidaAmount > 0
      ? custoFixoTotalAmountNormalized / receitaLiquidaAmount
      : 0;
  const custoVariavelPerc =
    receitaBrutaAmount > 0
      ? custoVariavelTotalAmountNormalized / receitaBrutaAmount
      : 0;

  const pontoEquilibrioAmount =
    receitaBrutaAmount > 0 && 1 - custoVariavelPerc !== 0
      ? custoFixoTotalAmountNormalized / (1 - custoVariavelPerc)
      : 0;

  const margemContribAmount =
    receitaBrutaAmount - custoVariavelTotalAmountNormalized;
  const margemContribPerc =
    receitaBrutaAmount > 0
      ? (margemContribAmount / receitaBrutaAmount) * 100
      : 0;
  const resultadoNaoOperacionalAmount =
    entradasNaoOperacionaisAmount - saidasNaoOperacionaisAmount;
  const resultadoLiquidoAmount =
    margemContribAmount - custoFixoTotalAmountNormalized;
  const resultadoLiquidoPerc =
    receitaBrutaAmount > 0
      ? (resultadoLiquidoAmount / receitaBrutaAmount) * 100
      : 0;

  const data = {
    referenceMonth,
    referenceYear,
    receitaExtratoBancoAmount,
    receitaDinheiroAmount,
    receitaBrutaAmount,
    faturamentoMensalAmount,
    vendaCartaoAmount,
    vendaCartaoPerc,
    taxaCartaoPerc,
    taxaCartaoAmount,
    impostoPerc,
    impostoAmount,
    vendaMarketplaceAmount,
    taxaMarketplacePerc,
    taxaMarketplaceAmount,
    receitaLiquidaAmount,

    custoFixoPlanoSaudeAmount,
    custoFixoFolhaAmount: custoFixoPlanoSaudeAmount,
    custoFixoFolhaFuncionariosAmount,
    custoFixoProlaboreAmount,
    custoFixoRetiradaProlaboreAmount,
    custoFixoRetiradaResultadoAmount,
    custoFixoParcelaFinanciamentoAmount,
    custoFixoAssessoriaMarketingAmount,
    custoVariavelMarketingAmount: custoFixoTrafegoPagoAmount,
    custoFixoTrafegoPagoAmount,
    custoFixoFaturaCartaoAmount,
    custoFixoOutrosAmount,

    custoVariavelInsumosAmount,
    custoVariavelEntregaAmount,
    custoVariavelImpostosAmount,
    custoVariavelOutrosAmount,

    custoFixoTotalAmount: custoFixoTotalAmountNormalized,
    custoVariavelTotalAmount: custoVariavelTotalAmountNormalized,
    custoFixoPerc,
    custoVariavelPerc,
    pontoEquilibrioAmount,
    margemContribAmount,
    margemContribPerc,
    entradasNaoOperacionaisAmount,
    saidasNaoOperacionaisAmount,
    entradasInvestimentoAmount,
    saidasInvestimentoAmount,
    resultadoLiquidoAmount,
    resultadoLiquidoPerc,
    accountantDreSheetUrl: accountantDreSheetUrl || null,
    notes: notes || null,
  };

  return data;
}
