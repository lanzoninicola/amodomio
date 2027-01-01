import ExcelJS from "exceljs";
import {
  importFields,
  parseExcelNumber,
  type ImportKey,
  type ImportPreview,
} from "./monthly-close-import";
const normalize = (v: unknown) =>
  String(v ?? "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/\s+/g, " ")
    .trim();
const months = [
  "janeiro",
  "fevereiro",
  "marco",
  "abril",
  "maio",
  "junho",
  "julho",
  "agosto",
  "setembro",
  "outubro",
  "novembro",
  "dezembro",
];
function raw(cell: ExcelJS.Cell): any {
  const value = cell.value;
  if (value && typeof value === "object" && "formula" in value)
    return (cell.model as { result?: unknown }).result ?? value.result ?? null;
  if (value && typeof value === "object" && "sharedFormula" in value)
    return (cell.model as { result?: unknown }).result ?? value.result ?? null;
  if (value && typeof value === "object" && "richText" in value)
    return value.richText.map((t) => t.text).join("");
  return value;
}
// Check central-directory sizes before inflating XLSX entries.
function checkZip(buffer: Buffer) {
  let total = 0,
    entries = 0;
  for (let i = 0; i + 46 <= buffer.length; i++) {
    if (buffer.readUInt32LE(i) !== 0x02014b50) continue;
    total += buffer.readUInt32LE(i + 24);
    entries++;
    if (total > 60 * 1024 * 1024 || entries > 2000)
      throw new Error("Planilha excede o limite de leitura.");
    i +=
      45 +
      buffer.readUInt16LE(i + 28) +
      buffer.readUInt16LE(i + 30) +
      buffer.readUInt16LE(i + 32);
  }
  if (!entries) throw new Error("Arquivo XLSX inválido.");
}
export async function parseMonthlyCloseExcel(
  file: {
    name: string;
    size: number;
    arrayBuffer(): Promise<ArrayBuffer>;
  },
  selectedPeriod?: { referenceMonth: number; referenceYear: number }
): Promise<ImportPreview> {
  if (!/\.xlsx$/i.test(file.name) || file.size > 10 * 1024 * 1024 || !file.size)
    throw new Error("Selecione um arquivo .xlsx de até 10 MB.");
  const buffer = Buffer.from(await file.arrayBuffer());
  checkZip(buffer);
  const workbook = new ExcelJS.Workbook();
  try {
    await workbook.xlsx.load(buffer as any);
  } catch {
    throw new Error(
      "Não foi possível ler o XLSX. Verifique se não está corrompido ou protegido por senha."
    );
  }
  let count = 0;
  for (const sheet of workbook.worksheets) {
    count += sheet.rowCount * sheet.columnCount;
    if (count > 500000) throw new Error("Planilha excede o limite de células.");
  }
  const sheet = workbook.worksheets.find(
    (s) => normalize(s.name) === "nova dre"
  );
  if (!sheet) throw new Error("Aba Nova DRE não encontrada.");
  if (
    selectedPeriod &&
    (!Number.isInteger(selectedPeriod.referenceMonth) ||
      selectedPeriod.referenceMonth < 1 ||
      selectedPeriod.referenceMonth > 12 ||
      !Number.isInteger(selectedPeriod.referenceYear) ||
      selectedPeriod.referenceYear < 2000 ||
      selectedPeriod.referenceYear > 2100)
  )
    throw new Error("Informe um mês e ano válidos para o arquivo.");
  const named = file.name.match(/^(\d{2}|\d{4})[_-](\d{2})[_-]/);
  const periods: string[] = [];
  if (named)
    periods.push(
      `${
        named[1].length === 2 ? 2000 + Number(named[1]) : Number(named[1])
      }-${Number(named[2])}`
    );
  const flow = workbook.worksheets.find(
    (s) => normalize(s.name) === "fluxo de caixa"
  );
  if (flow) {
    const date = raw(flow.getCell("B1"));
    if (date instanceof Date)
      periods.push(`${date.getUTCFullYear()}-${date.getUTCMonth() + 1}`);
  }
  for (const name of ["recebimentos", "pagamentos"]) {
    const aux = workbook.worksheets.find((s) => normalize(s.name) === name);
    const seen = new Set<string>();
    aux?.eachRow((row) => {
      const date = raw(row.getCell(1));
      if (
        date instanceof Date &&
        parseExcelNumber(raw(row.getCell(2))) !== null
      )
        seen.add(`${date.getUTCFullYear()}-${date.getUTCMonth() + 1}`);
    });
    if (seen.size === 1) periods.push([...seen][0]);
  }
  if (selectedPeriod) {
    const selected = `${selectedPeriod.referenceYear}-${selectedPeriod.referenceMonth}`;
    if (periods.some((period) => period !== selected))
      throw new Error(
        `O período informado (${selectedPeriod.referenceMonth}/${selectedPeriod.referenceYear}) diverge do período encontrado no Excel. Confira o mês, o ano e o arquivo selecionados.`
      );
    periods.push(selected);
  }
  if (!periods.length || new Set(periods).size !== 1)
    throw new Error(
      "Período ausente ou divergente entre nome, Fluxo de Caixa e lançamentos. Confira o arquivo."
    );
  const [referenceYear, referenceMonth] = periods[0].split("-").map(Number);
  if (referenceMonth < 1 || referenceMonth > 12)
    throw new Error("Mês inválido no arquivo.");
  let header = 0,
    col = 0,
    comp = 0,
    labelCol = 0;
  sheet.eachRow((row, r) => {
    if (r > 15) return;
    row.eachCell((cell, c) => {
      if (normalize(raw(cell)) === "descricao das contas") labelCol = c;
      if (
        normalize(raw(cell)) === months[referenceMonth - 1] &&
        normalize(raw(row.getCell(c + 1))).includes("comp")
      ) {
        header = r;
        col = c;
      }
    });
  });
  if (header && col)
    sheet.getRow(header).eachCell((cell, c) => {
      const text = normalize(raw(cell));
      if (
        text.includes("comp") &&
        text.startsWith(months[referenceMonth - 1].slice(0, 3))
      )
        comp = c;
    });
  if (!col || !comp || !labelCol)
    throw new Error("Cabeçalhos de caixa, COMP ou descrição não reconhecidos.");
  const rows = (label: string) => {
    const found: number[] = [];
    sheet.eachRow((row, r) => {
      if (normalize(raw(row.getCell(labelCol))) === normalize(label))
        found.push(r);
    });
    return found;
  };
  const value = (r: number, c = col) =>
    parseExcelNumber(raw(sheet.getCell(r, c)));
  const preview: ImportPreview = {
    referenceMonth,
    referenceYear,
    filename: file.name,
    fields: Object.fromEntries(
      importFields.map(([key]) => [
        key,
        {
          value: null,
          status: "Não identificado",
          source: "",
          note: "Preservar valor salvo; em fechamento novo, revisar se aplicável.",
        },
      ])
    ) as ImportPreview["fields"],
    warnings: [],
    cashRevenue: null,
  };
  const put = (
    key: ImportKey,
    label: string,
    review = false,
    c = col,
    chosen?: number
  ) => {
    const found = rows(label);
    const r = chosen ?? (found.length === 1 ? found[0] : 0);
    if (!r) {
      if (found.length > 1)
        preview.fields[key].note =
          "Mais de uma correspondência: preenchimento manual necessário.";
      return;
    }
    const n = value(r, c);
    preview.fields[key] = {
      value: n,
      status:
        n === null
          ? "Não identificado"
          : review
          ? "Requer revisão"
          : "Identificado",
      source: `${sheet.name}!${sheet.getCell(r, c).address} · ${label}`,
      note: review
        ? "Classificação proposta; confirme antes de aplicar."
        : undefined,
    };
  };
  const revenueRows = rows("RECEITA/FATURAMENTO");
  if (revenueRows.length === 1) preview.cashRevenue = value(revenueRows[0]);
  put("faturamentoMensalAmount", "RECEITA/FATURAMENTO", false, comp);
  put("custoFixoTotalAmount", "CUSTOS E DESPESAS FIXAS");
  put("custoVariavelTotalAmount", "CUSTOS E DESPESAS VARIÁVEIS");
  put("custoVariavelImpostosAmount", "Simples");
  put("custoFixoProlaboreAmount", "Pró Labore");
  put("custoFixoFolhaFuncionariosAmount", "Salário de Funcionários", true);
  put("custoFixoFaturaCartaoAmount", "Cartão de Crédito", true);
  put("custoVariavelEntregaAmount", "Fretes e corretagens", true);
  put("entradasNaoOperacionaisAmount", "7.1 Entradas não Operacionais", true);
  put("saidasNaoOperacionaisAmount", "7.2 Saídas não Operacionais", true);
  const start = rows("RESULTADO ANTES DOS INVESTIMENTOS")[0],
    end = rows("LUCRO/PREJUÍZO OPERACIONAL")[0];
  const investment = rows("INVESTIMENTOS").filter((r) => r > start && r < end);
  if (investment.length === 1)
    put("saidasInvestimentoAmount", "INVESTIMENTOS", true, col, investment[0]);
  const goods = rows("Compra de mercadorias para revenda"),
    packaging = rows("Embalagens");
  if (
    goods.length === 1 &&
    packaging.length === 1 &&
    value(goods[0]) !== null &&
    value(packaging[0]) !== null
  )
    preview.fields.custoVariavelInsumosAmount = {
      value: value(goods[0])! + value(packaging[0])!,
      status: "Requer revisão",
      source: `Nova DRE!${sheet.getCell(goods[0], col).address}, ${
        sheet.getCell(packaging[0], col).address
      }`,
      note: "Mercadorias + embalagens; confirmar inclusão de embalagens em insumos.",
    };
  const receipts = workbook.worksheets.find(
    (s) => normalize(s.name) === "recebimentos"
  );
  const banks: string[] = [],
    cash: string[] = [];
  let bankValue = 0,
    cashValue = 0;
  receipts?.eachRow((row) => {
    const d = raw(row.getCell(1)),
      n = parseExcelNumber(raw(row.getCell(2)));
    if (
      !(d instanceof Date) ||
      d.getUTCFullYear() !== referenceYear ||
      d.getUTCMonth() + 1 !== referenceMonth ||
      n === null ||
      normalize(raw(row.getCell(3))) !== "vendas a vista"
    )
      return;
    const method = normalize(raw(row.getCell(6)));
    if (method === "dinheiro") {
      cashValue += n;
      cash.push(row.getCell(2).address);
    } else if (["pix", "cartao"].includes(method)) {
      bankValue += n;
      banks.push(row.getCell(2).address);
    }
  });
  for (const [key, n, addresses] of [
    ["receitaExtratoBancoAmount", bankValue, banks],
    ["receitaDinheiroAmount", cashValue, cash],
  ] as const)
    if (addresses.length)
      preview.fields[key] = {
        value: Number(n.toFixed(2)),
        status: "Requer revisão",
        source: `RECEBIMENTOS!${addresses.join(", ")}`,
        note: "Confirmar natureza bancária/dinheiro físico; recebimentos não equivalem a vendas brutas.",
      };
  if (
    banks.length &&
    cash.length &&
    preview.cashRevenue !== null &&
    Math.abs(bankValue + cashValue - preview.cashRevenue) > 0.02
  )
    preview.warnings.push(
      `Recebimentos e receita da Nova DRE divergem em R$ ${Math.abs(
        preview.cashRevenue - bankValue - cashValue
      ).toFixed(
        2
      )}. Revise possível duplicidade com entradas não operacionais antes de salvar.`
    );
  const billing = workbook.worksheets.find(
    (s) => normalize(s.name) === "faturamento"
  );
  if (billing) {
    let monthRow = 0,
      yearCol = 0;
    billing.eachRow((row, r) =>
      row.eachCell((cell, c) => {
        if (normalize(raw(cell)) === months[referenceMonth - 1] && c <= 3)
          monthRow = r;
        if (
          r <= 4 &&
          (raw(cell) === referenceYear ||
            normalize(raw(cell)) === "faturamento")
        )
          yearCol = c;
      })
    );
    if (monthRow && yearCol) {
      const billed = parseExcelNumber(raw(billing.getCell(monthRow, yearCol)));
      const dre = preview.fields.faturamentoMensalAmount;
      if (
        billed !== null &&
        dre.value !== null &&
        Math.abs(billed - dre.value) > 0.02
      ) {
        dre.status = "Requer revisão";
        preview.warnings.push(
          "Faturamento da aba auxiliar diverge da coluna COMP da Nova DRE."
        );
      }
    }
    // A panel without a month is only a proposal when its total reconciles to this month's billing.
    let panelCol = 0,
      amountCol = 0,
      panelTotal: number | null = null;
    billing.eachRow((row, r) => {
      if (r > 5) return;
      row.eachCell((cell, c) => {
        if (normalize(raw(cell)) === "forma pgto") panelCol = c;
        if (normalize(raw(cell)) === "valor total") amountCol = c;
      });
    });
    if (panelCol && amountCol) {
      billing.eachRow((row) => {
        if (normalize(raw(row.getCell(panelCol))) === "total")
          panelTotal = parseExcelNumber(raw(row.getCell(amountCol)));
      });
      const billed = preview.fields.faturamentoMensalAmount.value;
      if (
        panelTotal !== null &&
        billed !== null &&
        Math.abs(panelTotal - billed) < 0.02
      ) {
        let card = 0,
          market = 0;
        const cards: string[] = [],
          markets: string[] = [];
        billing.eachRow((row) => {
          const label = normalize(raw(row.getCell(panelCol))),
            n = parseExcelNumber(raw(row.getCell(amountCol)));
          if (n === null) return;
          if (/credito|debito/.test(label)) {
            card += n;
            cards.push(row.getCell(amountCol).address);
          } else if (/pagamento online/.test(label)) {
            market += n;
            markets.push(row.getCell(amountCol).address);
          }
        });
        for (const [key, n, cells] of [
          ["vendaCartaoAmount", card, cards],
          ["vendaMarketplaceAmount", market, markets],
        ] as const)
          if (cells.length)
            preview.fields[key] = {
              value: Number(n.toFixed(2)),
              status: "Requer revisão",
              source: `Faturamento!${cells.join(", ")}`,
              note: "Painel sem período explícito; total concilia com faturamento do mês. Confirmar período e cobertura dos canais.",
            };
      }
    }
  }
  const fees = workbook.worksheets.find((s) => normalize(s.name) === "taxas");
  if (fees) {
    let headerRow = 0,
      typeCol = 0;
    fees.eachRow((row, r) => {
      if (r > 15) return;
      row.eachCell((cell, c) => {
        if (
          normalize(raw(cell)) === months[referenceMonth - 1] &&
          (!cell.isMerged || cell.master.address === cell.address)
        ) {
          headerRow = r;
          typeCol = c;
        }
      });
    });
    if (headerRow && typeCol) {
      let sales = 0,
        charges = 0;
      const cells: string[] = [];
      let complete = true;
      for (
        let r = headerRow + 2;
        r <= Math.min(fees.rowCount, headerRow + 30);
        r++
      ) {
        const label = normalize(raw(fees.getCell(r, typeCol))),
          n = parseExcelNumber(raw(fees.getCell(r, typeCol + 1)));
        if (n === null) continue;
        if (/^(credito|debito)/.test(label)) {
          const fee = parseExcelNumber(raw(fees.getCell(r, typeCol + 2))),
            advance = parseExcelNumber(raw(fees.getCell(r, typeCol + 3)));
          if (fee === null) complete = false;
          sales += n;
          charges += (fee ?? 0) + (advance ?? 0);
          cells.push(
            `${fees.getCell(r, typeCol + 1).address}:${
              fees.getCell(r, typeCol + 3).address
            }`
          );
        }
        if (label === "pago online") {
          const fee = parseExcelNumber(raw(fees.getCell(r, typeCol + 2)));
          preview.fields.vendaMarketplaceAmount = {
            value: n,
            status: "Requer revisão",
            source: `TAXAS!${fees.getCell(r, typeCol + 1).address}`,
            note: "Somente Pago Online; cobertura parcial de marketplaces.",
          };
          if (n > 0 && fee !== null)
            preview.fields.taxaMarketplacePerc = {
              value: (fee / n) * 100,
              status: "Requer revisão",
              source: `TAXAS!${fees.getCell(r, typeCol + 1).address}:${
                fees.getCell(r, typeCol + 2).address
              }`,
              note: "Taxa calculada somente para Pago Online; não aplicar ao iFood sem confirmar.",
            };
        }
      }
      if (cells.length) {
        preview.fields.vendaCartaoAmount = {
          value: Number(sales.toFixed(2)),
          status: "Requer revisão",
          source: `TAXAS!${cells.join(", ")}`,
          note: "Vendas por canal, confirmar período e antecipação.",
        };
        if (sales > 0 && complete)
          preview.fields.taxaCartaoPerc = {
            value: (charges / sales) * 100,
            status: "Requer revisão",
            source: `TAXAS!${cells.join(", ")}`,
            note: "Taxas + antecipação / vendas × 100. Confirmar critérios da operadora.",
          };
      }
    }
  }
  const payments = workbook.worksheets.find(
    (s) => normalize(s.name) === "pagamentos"
  );
  for (const [key, regex] of [
    ["custoFixoPlanoSaudeAmount", /unimed/],
    ["custoFixoAssessoriaMarketingAmount", /sara|pulse/],
    ["custoFixoTrafegoPagoAmount", /facebook|\bads\b/],
  ] as const) {
    let sum = 0;
    const cells: string[] = [];
    payments?.eachRow((row) => {
      const d = raw(row.getCell(1)),
        n = parseExcelNumber(raw(row.getCell(2)));
      const category = normalize(raw(row.getCell(3)));
      if (
        d instanceof Date &&
        d.getUTCFullYear() === referenceYear &&
        d.getUTCMonth() + 1 === referenceMonth &&
        n !== null &&
        regex.test(normalize(raw(row.getCell(4)))) &&
        (key === "custoFixoPlanoSaudeAmount"
          ? category === "outras despesas com pessoal"
          : category === "publicidade")
      ) {
        sum += n;
        cells.push(row.getCell(2).address);
      }
    });
    if (cells.length)
      preview.fields[key] = {
        value: Number(sum.toFixed(2)),
        status: "Requer revisão",
        source: `PAGAMENTOS!${cells.join(", ")}`,
        note: "Fornecedor sugere classificação; já incluído no total. Confira possível sobreposição com fatura de cartão.",
      };
  }
  preview.warnings.push(
    "Financiamentos permanecem nas saídas não operacionais. Não preencher parcelas em custos fixos sem ajustar ambos os totais. Resgates e saldos patrimoniais não foram classificados como entradas de investimento."
  );
  preview.warnings.push(
    "Taxas e painéis auxiliares podem pertencer a meses antigos. Não usar recebimentos como vendas brutas. Detalhes ausentes serão preservados; novos campos opcionais sem valor usarão zero somente após sua aprovação."
  );
  return preview;
}
