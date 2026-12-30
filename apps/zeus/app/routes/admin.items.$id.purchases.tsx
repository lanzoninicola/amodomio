import { Form, Link, useOutletContext, useSubmit, useNavigation } from "@remix-run/react";
import { ArrowRight, Pencil, Plus, Trash2, X } from "lucide-react";
import { useRef, useState } from "react";
import { PurchaseConversionRemovalDialog } from "~/components/admin/purchase-conversion-removal-dialog";
import { DecimalInput } from "~/components/inputs/inputs";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "~/components/ui/alert-dialog";
import { Badge } from "~/components/ui/badge";
import { Button } from "~/components/ui/button";
import { Label } from "~/components/ui/label";
import { SearchableSelect } from "~/components/ui/searchable-select";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "~/components/ui/table";
import { buildAdminItemsMeta } from "~/domain/item/admin-items-meta";
import type { AdminItemOutletContext } from "./admin.items.$id";
import { Separator } from "~/components/ui/separator";

export const meta = buildAdminItemsMeta("Compras");

export default function AdminItemPurchasesTab() {
  const {
    item,
    costMetrics,
    averageWindowDays,
    measurementUnits,
    restrictedUnits,
    linkedUnitCodes,
  } = useOutletContext<AdminItemOutletContext>();

  const latestCost =
    costMetrics?.latestCost ||
    item._itemCostVariationCurrent ||
    item._itemCostVariationHistory?.[0] ||
    null;
  const referenceUnit =
    item.consumptionUm || latestCost?.unit || item.purchaseUm || "";
  const canConfigureConversion = !!item.consumptionUm;

  const submit = useSubmit();
  const navigation = useNavigation();
  const conversionFormRef = useRef<HTMLFormElement>(null);
  const [confirmRecalculation, setConfirmRecalculation] = useState(false);
  const saving = navigation.state !== "idle";

  function saveConversion(recalculate: boolean) {
    if (!conversionFormRef.current || saving) return;
    const data = new FormData(conversionFormRef.current);
    data.set("recalculate", String(recalculate));
    submit(data, { method: "post", action: ".." });
    setConfirmRecalculation(false);
  }

  const [removingConversion, setRemovingConversion] = useState<{ id: string; purchaseUm: string } | null>(null);
  const [editingConversionId, setEditingConversionId] = useState<string | null>(null);
  const [conversionUm, setConversionUm] = useState("");
  const [showConversionForm, setShowConversionForm] = useState(false);

  const conversions: Array<{ id: string; purchaseUm: string; factor: number }> =
    item.ItemPurchaseConversion ?? [];
  const itemUnits: Array<{ id: string; unitCode: string }> =
    item.ItemUnit ?? [];

  const usedConversionUnits = new Set(conversions.map((c) => c.purchaseUm));
  const pendingLinkedUnits = itemUnits.filter(
    (iu) => !usedConversionUnits.has(iu.unitCode)
  );
  const availableConversionUnits = measurementUnits.filter(
    (unit) =>
      unit.code !== item.consumptionUm && !usedConversionUnits.has(unit.code)
  );

  const returnTo = `/admin/items/${item.id}/purchases`;

  function getUnitMeta(unitCode: string) {
    return measurementUnits.find((unit) => unit.code === unitCode) ?? null;
  }

  function getUnitDisplayName(unitCode: string) {
    const unitName = getUnitMeta(unitCode)?.name || unitCode;
    return unitName.toLocaleLowerCase("pt-BR");
  }

  return (
    <div className="space-y-4 max-w-7xl">
      {removingConversion && (
        <PurchaseConversionRemovalDialog
          key={removingConversion.id}
          itemId={item.id}
          conversion={removingConversion}
          consumptionUm={item.consumptionUm || ""}
          replacements={conversions
            .filter((conversion) => conversion.id !== removingConversion.id &&
              conversion.purchaseUm !== item.consumptionUm && Number(conversion.factor) > 0 &&
              measurementUnits.some((unit) => unit.code === conversion.purchaseUm))
            .map((conversion) => ({ ...conversion, name: getUnitMeta(conversion.purchaseUm)?.name || conversion.purchaseUm }))}
          onClose={() => setRemovingConversion(null)}
        />
      )}
      {!canConfigureConversion && (
        <div className="rounded-lg border border-amber-200 bg-amber-50 p-3 text-sm text-amber-900">
          Defina primeiro a unidade de consumo na aba Principal para configurar
          as conversões.
        </div>
      )}

      {/* Conversões de compra */}
      <div className="">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="space-y-4">
            <h2 className="text-sm font-semibold tracking-wide ">
              Conversões de compra
            </h2>
            <p className="mt-0.5 text-xs text-slate-400">
              Fator fixo por unidade. Base:{" "}
              <span className="font-medium text-slate-600">
                {item.consumptionUm || "não definida"}
              </span>
            </p>
          </div>
          <Button
            type="button"
            size="sm"
            className="h-8 bg-black hover:bg-black/80 text-white"
            disabled={!canConfigureConversion}
            onClick={() => setShowConversionForm(true)}
          >
            <Plus className="mr-1.5 h-3.5 w-3.5" />
            Novo UM
          </Button>
        </div>

        {showConversionForm && canConfigureConversion && (
          <Form
            method="post"
            action=".."
            className="mt-3 rounded-lg border border-slate-200 bg-white p-4 shadow-sm"
          >
            <input
              type="hidden"
              name="_action"
              value="item-purchase-conversion-add"
            />
            <input type="hidden" name="purchaseUm" value={conversionUm} />
            <div className="mb-3 flex items-start justify-between gap-4">
              <div>
                <p className="text-sm font-medium text-slate-800">
                  Nova conversão de compra
                </p>
                <p className="mt-0.5 text-xs text-slate-500">
                  Selecione a embalagem comprada e informe quanto ela rende em{" "}
                  {item.consumptionUm}.
                </p>
              </div>
              <Button
                type="button"
                variant="ghost"
                size="icon"
                className="-mr-2 -mt-2 h-8 w-8 shrink-0 text-slate-400 hover:text-slate-700"
                aria-label="Cancelar nova conversão"
                onClick={() => {
                  setShowConversionForm(false);
                  setConversionUm("");
                }}
              >
                <X className="h-4 w-4" />
              </Button>
            </div>

            <div className="grid items-end gap-3 lg:grid-cols-[minmax(260px,1.25fr)_minmax(300px,1fr)_auto]">
              <div className="min-w-0">
                <Label className="text-xs text-slate-600">
                  Unidade de compra
                </Label>
                <SearchableSelect
                  value={conversionUm}
                  onValueChange={setConversionUm}
                  options={availableConversionUnits.map((unit) => ({
                    value: unit.code,
                    label: `${unit.code} — ${unit.name}`,
                    searchText: `${unit.code} ${unit.name}`,
                  }))}
                  placeholder="Buscar por código ou nome..."
                  searchPlaceholder="Buscar por código ou nome..."
                  emptyText="Nenhuma UM encontrada."
                  triggerClassName="mt-1 h-10 w-full max-w-none bg-white text-sm"
                  contentClassName="w-[380px]"
                />
              </div>

              <div className="min-w-0">
                <Label className="text-xs text-slate-600">
                  Equivalência de compra
                </Label>
                <div className="mt-1 flex h-10 items-center gap-2 rounded-md border border-slate-200 bg-slate-50 px-3">
                  <span className="whitespace-nowrap text-sm font-medium text-slate-700">
                    1 {conversionUm || "UM"}
                  </span>
                  <ArrowRight className="h-4 w-4 shrink-0 text-slate-400" />
                  <DecimalInput
                    name="factor"
                    fractionDigits={4}
                    placeholder="0,0000"
                    className="h-8 min-w-0 flex-1 border-0 bg-transparent px-1 text-right font-mono tabular-nums shadow-none focus-visible:ring-0"
                  />
                  <span className="shrink-0 text-sm font-semibold text-slate-700">
                    {item.consumptionUm}
                  </span>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2 lg:flex-nowrap">
                <Button
                  type="submit"
                  size="sm"
                  className="h-10 bg-slate-900 px-4 hover:bg-slate-700"
                  disabled={!conversionUm}
                >
                  Salvar
                </Button>
                <Button
                  asChild
                  type="button"
                  size="sm"
                  variant="outline"
                  className="h-10 whitespace-nowrap"
                >
                  <Link
                    to={`/admin/unidades-consumo/new?returnTo=${encodeURIComponent(
                      returnTo
                    )}&itemId=${encodeURIComponent(item.id)}`}
                  >
                    <Plus className="mr-1.5 h-3.5 w-3.5" />
                    Cadastrar UM
                  </Link>
                </Button>
              </div>
            </div>
          </Form>
        )}

        {conversions.length === 0 && pendingLinkedUnits.length === 0 ? (
          <p className="mt-3 text-sm text-slate-400">
            Nenhuma conversão configurada.
          </p>
        ) : (
          <div className="mt-3 overflow-x-auto rounded-lg border border-slate-100">
            <Table className="min-w-[1080px]">
              <TableHeader className="bg-slate-50/80">
                <TableRow>
                  <TableHead className="h-9 min-w-[120px] px-3 text-xs">
                    Unidade compra
                  </TableHead>
                  <TableHead className="h-9 min-w-[180px] px-3 text-xs">
                    Descrição unidade
                  </TableHead>
                  <TableHead className="h-9 min-w-[110px] px-3 text-xs">
                    Fator
                  </TableHead>
                  <TableHead className="h-9 min-w-[90px] px-3 text-xs">
                    Base
                  </TableHead>
                  <TableHead className="h-9 min-w-[100px] px-3 text-xs">
                    Tipo
                  </TableHead>
                  <TableHead className="h-9 min-w-[360px] px-3 text-xs">
                    Explicação
                  </TableHead>
                  <TableHead className="h-9 w-10 px-3" />
                </TableRow>
              </TableHeader>
              <TableBody>
                {conversions.map((conv) => {
                  const unitMeta = getUnitMeta(conv.purchaseUm);
                  const restrictedUnit = restrictedUnits.find(
                    (u) => u.code === conv.purchaseUm
                  );
                  return (
                    <TableRow key={conv.id} className="border-slate-100">
                      <TableCell className="px-3 py-2">
                        {unitMeta ? (
                          <Link
                            to={`/admin/unidades-consumo/${unitMeta.id}`}
                            target="_blank"
                            rel="noreferrer"
                            className="font-medium text-slate-800 underline underline-offset-2 hover:text-slate-950"
                          >
                            {conv.purchaseUm}
                          </Link>
                        ) : (
                          <span className="font-medium text-slate-800">
                            {conv.purchaseUm}
                          </span>
                        )}
                      </TableCell>
                      <TableCell className="px-3 py-2 text-sm text-slate-600">
                        {unitMeta?.name || "—"}
                      </TableCell>
                      <TableCell className="px-3 py-2 font-mono tabular-nums text-slate-700">
                        {editingConversionId === conv.id ? (
                          <Form
                            ref={conversionFormRef}
                            method="post"
                            action=".."
                            className="flex items-center gap-2"
                            onSubmit={(event) => {
                              event.preventDefault();
                              if (!saving) setConfirmRecalculation(true);
                            }}
                          >
                            <input type="hidden" name="_action" value="item-purchase-conversion-add" />
                            <input type="hidden" name="purchaseUm" value={conv.purchaseUm} />
                            <Label htmlFor={`factor-${conv.id}`} className="sr-only">
                              Fator de conversão de {conv.purchaseUm} para {item.consumptionUm}
                            </Label>
                            <DecimalInput
                              id={`factor-${conv.id}`}
                              name="factor"
                              defaultValue={Number(conv.factor)}
                              fractionDigits={4}
                              className="h-8 w-28 text-sm font-mono tabular-nums"
                            />
                            <Button type="submit" size="sm" variant="outline" className="h-8" disabled={saving}>
                              {saving ? "Salvando..." : "Salvar"}
                            </Button>
                            <Button type="button" size="sm" variant="ghost" className="h-8"
                              onClick={() => setEditingConversionId(null)}>
                              Cancelar
                            </Button>
                            <AlertDialog open={confirmRecalculation} onOpenChange={setConfirmRecalculation}>
                              <AlertDialogContent>
                                <AlertDialogHeader>
                                  <AlertDialogTitle>Recalcular movimentos de {conv.purchaseUm}?</AlertDialogTitle>
                                  <AlertDialogDescription>
                                    O novo fator pode ser aplicado aos movimentos ativos deste item
                                    que usam a conversão de {conv.purchaseUm} para {item.consumptionUm}.
                                    Os custos convertidos, o histórico vinculado e o custo atual
                                    quando originado desses movimentos serão atualizados.
                                    Quantidades e valores originais das compras e conversões manuais
                                    serão preservados. Fichas de custo e preços de venda não serão recalculados.
                                  </AlertDialogDescription>
                                </AlertDialogHeader>
                                <AlertDialogFooter className="flex-wrap gap-2">
                                  <AlertDialogCancel>Cancelar</AlertDialogCancel>
                                  <AlertDialogAction asChild>
                                    <Button type="button" variant="outline" disabled={saving}
                                      onClick={() => saveConversion(false)}>
                                      Salvar sem recalcular
                                    </Button>
                                  </AlertDialogAction>
                                  <AlertDialogAction disabled={saving} onClick={() => saveConversion(true)}>
                                    Salvar e recalcular movimentos
                                  </AlertDialogAction>
                                </AlertDialogFooter>
                              </AlertDialogContent>
                            </AlertDialog>
                          </Form>
                        ) : (
                          Number(conv.factor).toLocaleString("pt-BR", {
                            maximumFractionDigits: 4,
                          })
                        )}
                      </TableCell>
                      <TableCell className="px-3 py-2 text-slate-500">
                        {item.consumptionUm}
                      </TableCell>
                      <TableCell className="px-3 py-2">
                        {restrictedUnit ? (
                          <Badge
                            variant="outline"
                            className="border-violet-200 bg-violet-50 text-violet-700 text-xs"
                          >
                            restrita
                          </Badge>
                        ) : (
                          <Badge
                            variant="outline"
                            className="border-slate-200 bg-slate-50 text-slate-500 text-xs"
                          >
                            global
                          </Badge>
                        )}
                      </TableCell>
                      <TableCell className="px-3 py-2 text-sm text-slate-600">
                        1 {getUnitDisplayName(conv.purchaseUm)} (
                        {conv.purchaseUm}) equivale a{" "}
                        <span className="font-mono tabular-nums text-slate-700">
                          {Number(conv.factor).toLocaleString("pt-BR", {
                            maximumFractionDigits: 4,
                          })}
                        </span>{" "}
                        {item.consumptionUm}.
                      </TableCell>
                      <TableCell className="px-3 py-2">
                        <div className="flex items-center gap-1">
                          <Button
                            type="button"
                            variant="ghost"
                            size="sm"
                            className="h-7 px-2"
                            disabled={!canConfigureConversion || editingConversionId === conv.id}
                            aria-label={`Editar fator de ${conv.purchaseUm}`}
                            onClick={() => setEditingConversionId(conv.id)}
                          >
                            <Pencil className="mr-1 h-3.5 w-3.5" />

                          </Button>
                          <Button
                            type="button"
                            variant="ghost"
                            size="icon"
                            className="h-7 w-7 text-red-500"
                            disabled={saving}
                            aria-label={`Excluir conversão de ${conv.purchaseUm}`}
                            onClick={() => setRemovingConversion(conv)}
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </Button>
                        </div>
                      </TableCell>
                    </TableRow>
                  );
                })}

                {pendingLinkedUnits.map((iu) => (
                  <TableRow
                    key={iu.id}
                    className="border-violet-100 bg-violet-50/40"
                  >
                    <TableCell className="px-3 py-2">
                      {(() => {
                        const unitMeta = getUnitMeta(iu.unitCode);
                        return unitMeta ? (
                          <Link
                            to={`/admin/unidades-consumo/${unitMeta.id}`}
                            target="_blank"
                            rel="noreferrer"
                            className="font-medium text-violet-800 underline underline-offset-2 hover:text-violet-950"
                          >
                            {iu.unitCode}
                          </Link>
                        ) : (
                          <span className="font-medium text-violet-800">
                            {iu.unitCode}
                          </span>
                        );
                      })()}
                    </TableCell>
                    <TableCell className="px-3 py-2 text-sm text-violet-800">
                      {getUnitMeta(iu.unitCode)?.name || "—"}
                    </TableCell>
                    <TableCell className="px-3 py-2">
                      {canConfigureConversion ? (
                        <Form
                          method="post"
                          action=".."
                          className="flex items-center gap-2"
                        >
                          <input
                            type="hidden"
                            name="_action"
                            value="item-purchase-conversion-add"
                          />
                          <input
                            type="hidden"
                            name="purchaseUm"
                            value={iu.unitCode}
                          />
                          <DecimalInput
                            name="factor"
                            fractionDigits={4}
                            placeholder="0,0000"
                            className="w-28 h-7 text-sm font-mono tabular-nums"
                          />
                          <Button
                            type="submit"
                            size="sm"
                            variant="outline"
                            className="h-7 border-violet-300 text-violet-700 hover:bg-violet-100 text-xs px-2"
                          >
                            Salvar
                          </Button>
                        </Form>
                      ) : (
                        <span className="text-xs text-slate-400">—</span>
                      )}
                    </TableCell>
                    <TableCell className="px-3 py-2 text-slate-500">
                      {item.consumptionUm}
                    </TableCell>
                    <TableCell className="px-3 py-2">
                      <Badge
                        variant="outline"
                        className="border-violet-300 bg-violet-100 text-violet-700 text-xs"
                      >
                        sem fator
                      </Badge>
                    </TableCell>
                    <TableCell className="px-3 py-2 text-sm text-violet-800">
                      {canConfigureConversion
                        ? `Defina quantos ${item.consumptionUm
                        } existem em 1 ${getUnitDisplayName(iu.unitCode)} (${iu.unitCode
                        }).`
                        : `Defina a unidade de consumo para configurar 1 ${getUnitDisplayName(
                          iu.unitCode
                        )} (${iu.unitCode}).`}
                    </TableCell>
                    <TableCell className="px-3 py-2">
                      <Form method="post" action="..">
                        <input
                          type="hidden"
                          name="_action"
                          value="item-unit-unlink"
                        />
                        <input type="hidden" name="itemUnitId" value={iu.id} />
                        <Button
                          type="submit"
                          variant="ghost"
                          size="icon"
                          className="h-7 w-7 text-red-500 hover:bg-red-50 hover:text-red-600"
                          title="Remover vínculo com esta UM"
                          aria-label={`Remover vínculo com ${iu.unitCode}`}
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </Button>
                      </Form>
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
        )}

        {linkedUnitCodes.length > 0 && (
          <p className="mt-3 text-xs text-slate-400">
            Para vincular mais unidades restritas acesse{" "}
            <Link
              to="/admin/unidades-consumo"
              className="underline hover:text-slate-600"
            >
              Unidades de consumo
            </Link>
            .
          </p>
        )}
      </div>
    </div>
  );
}
