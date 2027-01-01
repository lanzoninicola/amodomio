import * as React from "react";
import { useFetcher } from "@remix-run/react";
import { Button } from "~/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogTrigger,
} from "~/components/ui/dialog";
import { Input } from "~/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "~/components/ui/select";
import { useToast } from "~/components/ui/use-toast";
import {
  importFields,
  mergeMonthlyCloseImport,
  type ImportPreview,
} from "../monthly-close-import";
import { buildMonthlyCloseData } from "../build-monthly-close-data";
import { calcMonthlyCloseTotals } from "../calc-monthly-close-totals";
import formatMoneyString from "~/utils/format-money-string";

type Result = {
  ok: boolean;
  message: string;
  preview?: ImportPreview;
  existing?: Record<string, any> | null;
  saved?: Record<string, any>;
};
export function MonthlyCloseImportDialog({
  onSaved,
}: {
  onSaved(close: any): void;
}) {
  const fetcher = useFetcher<Result>();
  const { toast } = useToast();
  const [open, setOpen] = React.useState(false);
  const [file, setFile] = React.useState<File | null>(null);
  const [month, setMonth] = React.useState("");
  const [year, setYear] = React.useState("");
  const [preview, setPreview] = React.useState<ImportPreview | null>(null);
  const [existing, setExisting] = React.useState<Record<string, any> | null>(
    null
  );
  const [draft, setDraft] = React.useState<Record<string, string>>({});
  const [reviewed, setReviewed] = React.useState(false);
  const [overwrite, setOverwrite] = React.useState(false);
  const [periodConfirmed, setPeriodConfirmed] = React.useState(false);
  const processed = React.useRef<Result>();
  React.useEffect(() => {
    const result = fetcher.data;
    if (!result || result === processed.current) return;
    processed.current = result;
    if (result.preview) {
      setPreview(result.preview);
      setExisting(result.existing ?? null);
      setDraft(
        Object.fromEntries(
          importFields
            .filter(([key]) => result.preview!.fields[key].value !== null)
            .map(([key]) => [key, String(result.preview!.fields[key].value)])
        )
      );
      setReviewed(false);
      setOverwrite(false);
      setPeriodConfirmed(false);
    }
    if (result.saved) {
      toast({ title: "Fechamento importado", description: result.message });
      onSaved(result.saved);
      setOpen(false);
      setPreview(null);
    }
  }, [fetcher.data, onSaved, toast]);
  const patch: Record<string, number> = {};
  let invalid = false;
  for (const [key, text] of Object.entries(draft))
    if (text.trim()) {
      const n = Number(text);
      if (!Number.isFinite(n) || (key.endsWith("Perc") && (n < 0 || n > 100)))
        invalid = true;
      else patch[key] = n;
    }
  const merged = mergeMonthlyCloseImport(existing, patch);
  const data = buildMonthlyCloseData({
    ...merged,
    referenceMonth: preview?.referenceMonth,
    referenceYear: preview?.referenceYear,
  });
  const totals = calcMonthlyCloseTotals(data);
  const missing = importFields.filter(
    ([key, , essential]) =>
      essential && patch[key] === undefined && existing?.[key] == null
  );
  const negativeOthers =
    data.custoFixoOutrosAmount < 0 || data.custoVariavelOutrosAmount < 0;
  const busy = fetcher.state !== "idle";
  function save() {
    if (!preview) return;
    fetcher.submit(
      {
        intent: "import-save",
        values: JSON.stringify({
          ...patch,
          referenceMonth: preview.referenceMonth,
          referenceYear: preview.referenceYear,
        }),
        version: existing?.updatedAt ?? "",
        reviewed: String(reviewed && periodConfirmed),
        overwrite: String(overwrite),
      },
      { method: "post" }
    );
  }
  return (
    <Dialog
      open={open}
      onOpenChange={(value) => {
        if (!busy) setOpen(value);
      }}
    >
      <DialogTrigger asChild>
        <Button type="button" variant="outline">
          Importar Excel
        </Button>
      </DialogTrigger>
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-4xl">
        <DialogHeader>
          <DialogTitle>Importar fechamento mensal</DialogTitle>
          <DialogDescription>
            Informe o mês e o ano, selecione o Excel da contadora e revise antes
            de salvar.
          </DialogDescription>
        </DialogHeader>
        <div className="grid gap-3 sm:grid-cols-2">
          <div className="space-y-2">
            <label htmlFor="import-reference-month" className="text-sm">
              Mês de referência do arquivo
            </label>
            <Select
              value={month}
              disabled={busy}
              onValueChange={(value) => {
                setMonth(value);
                setPreview(null);
                setReviewed(false);
              }}
            >
              <SelectTrigger id="import-reference-month">
                <SelectValue placeholder="Selecione o mês" />
              </SelectTrigger>
              <SelectContent>
                {[
                  "Janeiro",
                  "Fevereiro",
                  "Março",
                  "Abril",
                  "Maio",
                  "Junho",
                  "Julho",
                  "Agosto",
                  "Setembro",
                  "Outubro",
                  "Novembro",
                  "Dezembro",
                ].map((label, index) => (
                  <SelectItem key={label} value={String(index + 1)}>
                    {label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div className="space-y-2">
            <label htmlFor="import-reference-year" className="text-sm">
              Ano de referência do arquivo
            </label>
            <Input
              id="import-reference-year"
              type="number"
              min={2000}
              max={2100}
              step={1}
              placeholder="Ex.: 2026"
              value={year}
              disabled={busy}
              onChange={(event) => {
                setYear(event.target.value);
                setPreview(null);
                setReviewed(false);
              }}
            />
          </div>
        </div>
        <label className="space-y-2 text-sm">
          Arquivo Excel (.xlsx, até 10 MB)
          <Input
            type="file"
            accept=".xlsx"
            disabled={busy}
            onChange={(event) => {
              setFile(event.target.files?.[0] ?? null);
              setPreview(null);
              setReviewed(false);
            }}
          />
        </label>
        <p className="text-xs text-muted-foreground">
          Informe o período deste arquivo. Vamos conferir se ele corresponde aos
          dados da planilha antes de apresentar os valores.
        </p>
        <Button
          type="button"
          variant="outline"
          disabled={
            busy ||
            !file ||
            !month ||
            !Number.isInteger(Number(year)) ||
            Number(year) < 2000 ||
            Number(year) > 2100
          }
          onClick={() => {
            if (!file) return;
            setPreview(null);
            setReviewed(false);
            const form = new FormData();
            form.set("intent", "import-preview");
            form.set("file", file);
            form.set("referenceMonth", month);
            form.set("referenceYear", year);
            fetcher.submit(form, {
              method: "post",
              encType: "multipart/form-data",
            });
          }}
        >
          Analisar arquivo
        </Button>
        {busy && (
          <p role="status">
            {fetcher.formData?.get("intent") === "import-save"
              ? "Salvando fechamento…"
              : "Analisando Excel…"}
          </p>
        )}
        {fetcher.data && !fetcher.data.ok && (
          <p role="alert" className="text-sm text-red-700">
            {fetcher.data.message}
          </p>
        )}
        {preview && (
          <div className="space-y-6">
            <div className="rounded-md border p-3 text-sm space-y-2">
              <p>
                {preview.filename} · {preview.referenceMonth}/
                {preview.referenceYear}
              </p>
              <label className="flex items-center gap-2">
                <input
                  type="checkbox"
                  checked={periodConfirmed}
                  onChange={(e) => setPeriodConfirmed(e.target.checked)}
                />
                Confirmo o mês e o ano identificados no arquivo.
              </label>
              {existing && (
                <p>
                  Já existe fechamento neste período. Os valores salvos aparecem
                  abaixo para comparação.
                </p>
              )}
              <p>
                Receita recebida na Nova DRE:{" "}
                {preview.cashRevenue === null
                  ? "Não identificada"
                  : formatMoneyString(preview.cashRevenue, 2)}
                .
              </p>
            </div>
            <div className="space-y-2 rounded-md bg-amber-50 p-3 text-sm text-amber-950">
              {preview.warnings.map((w) => (
                <p key={w}>{w}</p>
              ))}
            </div>
            {[true, false].map((main) => (
              <section key={String(main)} className="space-y-3">
                <h3 className="font-semibold">
                  {main
                    ? "Agrupamentos principais"
                    : "Detalhamento complementar"}
                </h3>
                <div className="space-y-3">
                  {importFields
                    .filter(([, , essential]) => essential === main)
                    .map(([key, label]) => {
                      const field = preview.fields[key];
                      const current = merged[key] ?? 0;
                      const old = existing?.[key];
                      return (
                        <div
                          key={key}
                          className="grid gap-2 rounded-md border p-3 sm:grid-cols-[1fr_180px]"
                        >
                          <div>
                            <label
                              htmlFor={`import-${key}`}
                              className="text-sm font-medium"
                            >
                              {label}
                            </label>
                            <p className="text-xs text-muted-foreground">
                              {field.status}
                              {draft[key] !== undefined &&
                              draft[key] !== String(field.value ?? "")
                                ? " · Editado manualmente"
                                : ""}
                            </p>
                            {old != null && (
                              <p className="text-xs">
                                Salvo: {formatMoneyString(old, 2)} · Diferença:{" "}
                                {formatMoneyString(current - old, 2)}
                              </p>
                            )}
                            {field.note && (
                              <p className="text-xs text-muted-foreground">
                                {field.note}
                              </p>
                            )}
                            {field.source && (
                              <details className="text-xs text-muted-foreground">
                                <summary className="cursor-pointer">
                                  Consultar origem
                                </summary>
                                <p className="break-words">{field.source}</p>
                              </details>
                            )}
                          </div>
                          <div className="space-y-1">
                            <Input
                              id={`import-${key}`}
                              type="number"
                              step="any"
                              value={draft[key] ?? ""}
                              placeholder={
                                existing
                                  ? "Preservar salvo"
                                  : "Não identificado"
                              }
                              disabled={busy}
                              onChange={(e) => {
                                setDraft({ ...draft, [key]: e.target.value });
                                setReviewed(false);
                              }}
                            />
                            {draft[key] && (
                              <button
                                type="button"
                                className="text-xs underline"
                                disabled={busy}
                                onClick={() => {
                                  setDraft({ ...draft, [key]: "" });
                                  setReviewed(false);
                                }}
                              >
                                Ignorar e preservar salvo
                              </button>
                            )}
                          </div>
                        </div>
                      );
                    })}
                </div>
              </section>
            ))}
            <section className="space-y-3">
              <h3 className="font-semibold">Indicadores calculados</h3>
              <p className="text-xs text-muted-foreground">
                Prévia com as regras atuais do sistema e os valores preservados.
                Campos opcionais novos sem valor usam zero no cálculo.
              </p>
              <dl className="grid gap-2 sm:grid-cols-2">
                {[
                  ["Receita recebida", totals.receitaBruta],
                  ["Receita líquida", data.receitaLiquidaAmount],
                  ["Margem de contribuição", totals.margemContrib],
                  ["Resultado líquido", totals.resultadoLiquido],
                  ["Ponto de equilíbrio", totals.pontoEquilibrio],
                  ["Outros custos fixos", data.custoFixoOutrosAmount],
                  ["Outros custos variáveis", data.custoVariavelOutrosAmount],
                  ["Resultado de caixa global", totals.resultadoCaixaGlobal],
                ].map(([label, value]) => (
                  <div
                    key={String(label)}
                    className="flex justify-between gap-2 rounded bg-slate-50 p-2 text-sm"
                  >
                    <dt>{label}</dt>
                    <dd>{formatMoneyString(Number(value), 2)}</dd>
                  </div>
                ))}
              </dl>
              <p className="text-sm">
                Margem de contribuição: {totals.margemContribPerc.toFixed(2)}% ·
                Resultado líquido: {totals.resultadoLiquidoPercBruta.toFixed(2)}
                %
              </p>
            </section>
            {negativeOthers && (
              <p role="alert" className="text-sm text-amber-800">
                Detalhes excedem o total do agrupamento. Revise os valores; os
                totais não serão ajustados automaticamente.
              </p>
            )}
            {missing.length > 0 && (
              <p className="text-sm text-amber-800">
                Agrupamentos sem valor:{" "}
                {missing.map(([, label]) => label).join(", ")}. Preencha ou
                confirme abaixo que revisou a ausência e aceita zero para os
                agrupamentos novos sem valor.
              </p>
            )}
            <label className="flex items-start gap-2 text-sm">
              <input
                type="checkbox"
                checked={reviewed}
                disabled={busy || invalid}
                onChange={(e) => setReviewed(e.target.checked)}
              />
              Revisei os agrupamentos, classificações propostas, divergências e
              campos ausentes. Aprovo os valores acima, incluindo zero para
              campos novos sem valor.
            </label>
            {existing && (
              <label className="flex items-start gap-2 text-sm">
                <input
                  type="checkbox"
                  checked={overwrite}
                  disabled={busy}
                  onChange={(e) => setOverwrite(e.target.checked)}
                />
                Confirmo a substituição dos valores selecionados do fechamento
                existente.
              </label>
            )}
            <Button
              type="button"
              disabled={
                busy ||
                invalid ||
                !reviewed ||
                !periodConfirmed ||
                (!!existing && !overwrite)
              }
              onClick={save}
            >
              Aprovar e salvar
            </Button>
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}
