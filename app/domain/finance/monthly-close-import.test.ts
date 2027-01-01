import { describe, it, expect } from "vitest";
import ExcelJS from "exceljs";
import { parseMonthlyCloseExcel } from "./monthly-close-excel.server";
import {
  parseExcelNumber,
  mergeMonthlyCloseImport,
  validateImportValues,
} from "./monthly-close-import";
import { buildMonthlyCloseData } from "./build-monthly-close-data";
async function fixture(change?: (w: ExcelJS.Workbook) => void) {
  const w = new ExcelJS.Workbook();
  const s = w.addWorksheet("Nova DRE");
  s.getCell("B4").value = "Descrição das contas";
  s.getCell("O3").value = "JULHO";
  s.getCell("P3").value = "JUL COMP";
  for (const [r, label, n] of [
    [5, "RECEITA/FATURAMENTO", 300],
    [15, "CUSTOS E DESPESAS VARIÁVEIS", 100],
    [17, "Simples", 10],
    [18, "Compra de mercadorias para revenda", 70],
    [19, "Embalagens", 20],
    [25, "CUSTOS E DESPESAS FIXAS", 50],
    [58, "Pró Labore", 30],
    [77, "RESULTADO ANTES DOS INVESTIMENTOS", 150],
    [78, "INVESTIMENTOS", 20],
    [96, "LUCRO/PREJUÍZO OPERACIONAL", 130],
    [98, "7.1 Entradas não Operacionais", -5],
    [103, "7.2 Saídas não Operacionais", 15],
    [120, "INVESTIMENTOS", 900],
  ] as const) {
    s.getCell(r, 2).value = label;
    s.getCell(r, 15).value = n;
  }
  s.getCell("P5").value = 320;
  s.getRow(58).hidden = true;
  const flow = w.addWorksheet("Fluxo de Caixa");
  flow.getCell("B1").value = new Date("2026-07-01T00:00:00Z");
  const rec = w.addWorksheet("RECEBIMENTOS");
  rec.addRow([
    "Data",
    "Valor",
    "Receita",
    "Cliente",
    "Observações",
    "Meio recebimento",
  ]);
  rec.addRow([new Date("2026-07-02"), 250, "Vendas à vista", "", "", "PIX"]);
  rec.addRow([
    new Date("2026-07-03"),
    50,
    "Vendas à vista",
    "",
    "",
    "Dinheiro",
  ]);
  rec.addRow([new Date("2026-06-02"), 999, "Vendas à vista", "", "", "PIX"]);
  change?.(w);
  const bytes = await w.xlsx.writeBuffer();
  return {
    name: "26_07_exemplo.xlsx",
    size: bytes.byteLength,
    arrayBuffer: async () => Uint8Array.from(bytes).buffer,
  };
}
// Retain the exact typed bytes without exposing private financial fixtures.
async function parse(change?: (w: ExcelJS.Workbook) => void) {
  const file = await fixture(change);
  return parseMonthlyCloseExcel(file);
}
describe("monthly close Excel", () => {
  it("parses BRL, signs, percent, blank and explicit zero", () => {
    expect(parseExcelNumber("R$ 1.234,56")).toBe(1234.56);
    expect(parseExcelNumber("(25,50)")).toBe(-25.5);
    expect(parseExcelNumber(" - ")).toBeNull();
    expect(parseExcelNumber(0)).toBe(0);
    expect(parseExcelNumber(0.1099, "0.00%")).toBeCloseTo(10.99);
    expect(parseExcelNumber("39,59 %")).toBe(39.59);
  });
  it("recognizes semantic labels, hidden rows and cash versus COMP", async () => {
    const p = await parse();
    expect(p.referenceMonth).toBe(7);
    expect(p.fields.faturamentoMensalAmount.value).toBe(320);
    expect(p.fields.custoFixoProlaboreAmount.value).toBe(30);
    expect(p.fields.saidasInvestimentoAmount.value).toBe(20);
    expect(p.fields.receitaExtratoBancoAmount.value).toBe(250);
    expect(p.fields.entradasNaoOperacionaisAmount.value).toBe(-5);
    expect(p.fields.entradasInvestimentoAmount.value).toBeNull();
  });
  it("handles shifted rows and duplicate ambiguous labels safely", async () => {
    const p = await parse((w) => {
      const s = w.getWorksheet("Nova DRE")!;
      s.getCell("B59").value = s.getCell("B58").value;
      s.getCell("O59").value = 33;
    });
    expect(p.fields.custoFixoProlaboreAmount.value).toBeNull();
  });
  it("keeps formula cache and flags a missing result", async () => {
    const p = await parse((w) => {
      const s = w.getWorksheet("Nova DRE")!;
      s.getCell("O25").value = { formula: "O58", result: 50 };
      s.getCell("O17").value = { formula: "1+1" };
    });
    expect(p.fields.custoFixoTotalAmount.value).toBe(50);
    expect(p.fields.custoVariavelImpostosAmount.value).toBeNull();
  });
  it("reports revenue mismatch without overwriting the source", async () => {
    const p = await parse((w) => {
      w.getWorksheet("Nova DRE")!.getCell("O5").value = 350;
    });
    expect(p.cashRevenue).toBe(350);
    expect(p.warnings.some((w) => w.includes("50.00"))).toBe(true);
  });
  it("preserves a formula result of zero rather than marking it absent", async () => {
    const p = await parse((w) => {
      w.getWorksheet("Nova DRE")!.getCell("O17").value = {
        formula: "0+0",
        result: 0,
      };
    });
    expect(p.fields.custoVariavelImpostosAmount.value).toBe(0);
  });
  it("ignores month names in side tables and reads merged fee headers", async () => {
    const p = await parse((w) => {
      const s = w.getWorksheet("Nova DRE")!;
      s.getCell("AC10").value = "JULHO";
      const fees = w.addWorksheet("TAXAS");
      fees.mergeCells("G10:J10");
      fees.getCell("G10").value = "JULHO";
      fees.getCell("G13").value = "Crédito Visa";
      fees.getCell("H13").value = 100;
      fees.getCell("I13").value = 2;
      fees.getCell("J13").value = 1;
    });
    expect(p.fields.custoFixoTotalAmount.value).toBe(50);
    expect(p.fields.vendaCartaoAmount.value).toBe(100);
    expect(p.fields.taxaCartaoPerc.value).toBe(3);
  });
  it("checks the period explicitly informed before importing", async () => {
    const file = await fixture();
    await expect(
      parseMonthlyCloseExcel(file, { referenceMonth: 8, referenceYear: 2026 })
    ).rejects.toThrow("período informado");
    await expect(
      parseMonthlyCloseExcel(file, { referenceMonth: 7, referenceYear: 2025 })
    ).rejects.toThrow("período informado");
    const result = await parseMonthlyCloseExcel(file, {
      referenceMonth: 7,
      referenceYear: 2026,
    });
    expect(result.referenceMonth).toBe(7);
    expect(result.referenceYear).toBe(2026);
  });
  it("requires a valid explicit period", async () => {
    await expect(
      parseMonthlyCloseExcel(await fixture(), {
        referenceMonth: 0,
        referenceYear: 0,
      })
    ).rejects.toThrow("mês e ano válidos");
  });
  it("rejects conflicting dates", async () => {
    await expect(
      parse((w) => {
        w.getWorksheet("Fluxo de Caixa")!.getCell("B1").value = new Date(
          "2026-08-01"
        );
      })
    ).rejects.toThrow("Período");
  });
  it("rejects invalid uploads", async () => {
    await expect(
      parseMonthlyCloseExcel({
        name: "x.xls",
        size: 3,
        arrayBuffer: async () => new ArrayBuffer(3),
      })
    ).rejects.toThrow(".xlsx");
  });
  it("preserves missing fields, notes, URL and explicit zero during reimport", () => {
    const old = {
      referenceMonth: 7,
      referenceYear: 2026,
      receitaDinheiroAmount: 12,
      custoVariavelMarketingAmount: 7,
      notes: "preservar",
      accountantDreSheetUrl: "https://example.com",
    };
    const patch = {
      referenceMonth: 7,
      referenceYear: 2026,
      receitaDinheiroAmount: 0,
    };
    const merged = mergeMonthlyCloseImport(old, patch);
    expect(merged.receitaDinheiroAmount).toBe(0);
    expect(merged.notes).toBe(old.notes);
    expect(merged.custoFixoTrafegoPagoAmount).toBe(7);
    expect(mergeMonthlyCloseImport(merged, patch)).toEqual(merged);
  });
  it("calculates totals independently of detail and keeps existing tax rounding", () => {
    const data = buildMonthlyCloseData({
      referenceMonth: 7,
      referenceYear: 2026,
      receitaExtratoBancoAmount: 300,
      custoFixoTotalAmount: 50,
      custoFixoProlaboreAmount: 30,
      custoVariavelTotalAmount: 100,
      custoVariavelImpostosAmount: 10,
    });
    expect(data.resultadoLiquidoAmount).toBe(150);
    expect(data.custoFixoOutrosAmount).toBe(20);
    expect(data.receitaLiquidaAmount).toBe(290.01);
  });
  it("validates inputs and percentage scale on the server", () => {
    expect(() =>
      validateImportValues({ referenceMonth: 13, referenceYear: 2026 })
    ).toThrow();
    expect(() =>
      validateImportValues({
        referenceMonth: 7,
        referenceYear: 2026,
        taxaCartaoPerc: 101,
      })
    ).toThrow();
    expect(() =>
      validateImportValues({
        referenceMonth: 7,
        referenceYear: 2026,
        notes: "bad",
      })
    ).toThrow();
  });
});
