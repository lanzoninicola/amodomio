import { useFetcher } from "@remix-run/react";
import { useEffect, useState } from "react";
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent,
  AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle,
} from "~/components/ui/alert-dialog";
import { Label } from "~/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "~/components/ui/select";
import { toast } from "~/components/ui/use-toast";
import type { HttpResponse } from "~/utils/http-response.server";

type Usage = {
  conversionId: string; movementCount: number; pendingLineCount: number;
  blockedMovementCount: number; otherCostCount: number;
  usesConsumptionUnit: boolean; usesDefaultPurchaseUnit: boolean;
  requiresReplacement: boolean; canReplace: boolean;
};

type Props = {
  itemId: string;
  conversion: { id: string; purchaseUm: string };
  consumptionUm: string;
  replacements: Array<{ purchaseUm: string; factor: number; name: string }>;
  onClose: () => void;
};

export function PurchaseConversionRemovalDialog({ itemId, conversion, consumptionUm, replacements, onClose }: Props) {
  const preview = useFetcher<HttpResponse>();
  const removal = useFetcher<HttpResponse>();
  const previewSubmit = preview.submit;
  const [replacementUm, setReplacementUm] = useState("");
  const action = `/admin/items/${itemId}`;
  const deleting = removal.state !== "idle";
  const usage = preview.data?.status === 200 && preview.data.payload?.conversionId === conversion.id
    ? preview.data.payload as Usage : null;
  const selected = replacements.find((unit) => unit.purchaseUm === replacementUm);

  useEffect(() => {
    previewSubmit({ _action: "item-purchase-conversion-delete-preview", conversionId: conversion.id }, {
      method: "post", action,
    });
  }, [previewSubmit, conversion.id, action]);

  useEffect(() => {
    if (removal.state === "idle" && removal.data?.status === 200 &&
      removal.data.payload?.removedConversionId === conversion.id) {
      toast({ title: "Conversão removida", description: removal.data.message });
      onClose();
    }
  }, [removal.state, removal.data, conversion.id, onClose]);

  const disabled = deleting || preview.state !== "idle" || !usage ||
    (usage.requiresReplacement && (!usage.canReplace || !selected));

  return (
    <AlertDialog open onOpenChange={(open) => { if (!open && !deleting) onClose(); }}>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>Excluir conversão de {conversion.purchaseUm}?</AlertDialogTitle>
          <AlertDialogDescription>
            A exclusão será permitida após verificar os vínculos desta unidade com o item.
            Quando houver uso, será necessário substituir a unidade e recalcular os custos vinculados.
          </AlertDialogDescription>
        </AlertDialogHeader>
        {preview.state !== "idle" && <p role="status" className="text-sm">Verificando uso da unidade...</p>}
        {preview.data && preview.data.status >= 400 && (
          <p role="alert" className="text-sm text-red-600">{preview.data.message}</p>
        )}
        {usage && (
          <div className="space-y-3 text-sm">
            <p>{usage.movementCount} movimento(s) ativo(s) usam esta unidade.</p>
            {usage.usesDefaultPurchaseUnit && <p>Esta também é a unidade de compra padrão do item.</p>}
            {usage.usesConsumptionUnit && <p role="alert">A unidade de consumo principal precisa ser revista na aba Principal.</p>}
            {usage.pendingLineCount > 0 && <p role="alert">Há {usage.pendingLineCount} linha(s) de importação pendente(s). Revise-as no lote antes de excluir.</p>}
            {usage.blockedMovementCount > 0 && <p role="alert">Há {usage.blockedMovementCount} movimento(s) com conversão manual ou configuração diferente. Revise-os individualmente antes de excluir.</p>}
            {usage.otherCostCount > 0 && <p role="alert">Há {usage.otherCostCount} registro(s) de custo diretamente nesta unidade. Revise esses custos antes de excluir.</p>}
            {usage.requiresReplacement && usage.canReplace && (
              <div className="space-y-2">
                <Label htmlFor="replacement-purchase-unit">Unidade substituta</Label>
                <Select value={replacementUm} onValueChange={setReplacementUm} disabled={deleting}>
                  <SelectTrigger id="replacement-purchase-unit">
                    <SelectValue placeholder="Escolha a unidade correta" />
                  </SelectTrigger>
                  <SelectContent>
                    {replacements.map((unit) => (
                      <SelectItem key={unit.purchaseUm} value={unit.purchaseUm}>
                        {unit.purchaseUm} — {unit.name}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
                {replacements.length === 0 && <p>Cadastre outra conversão de compra antes de substituir esta unidade.</p>}
                {selected && (
                  <p className="rounded-md border border-amber-200 bg-amber-50 p-3 text-amber-950">
                    Cada 1 {conversion.purchaseUm} passará a ser registrado como 1 {selected.purchaseUm},
                    equivalente a {Number(selected.factor).toLocaleString("pt-BR", { maximumFractionDigits: 4 })} {consumptionUm}.
                    A quantidade comprada e o total pago serão mantidos. Os movimentos, as linhas de
                    importação e os custos vinculados serão corrigidos, com registro da alteração.
                  </p>
                )}
              </div>
            )}
            {!usage.requiresReplacement && <p>Nenhum uso encontrado. A conversão e seu vínculo com o item serão removidos.</p>}
          </div>
        )}
        {removal.data && removal.data.status >= 400 && (
          <p role="alert" className="text-sm text-red-600">{removal.data.message}</p>
        )}
        <AlertDialogFooter>
          <AlertDialogCancel disabled={deleting}>Cancelar</AlertDialogCancel>
          <AlertDialogAction disabled={disabled} onClick={(event) => {
            event.preventDefault();
            if (disabled) return;
            removal.submit({
              _action: "item-purchase-conversion-delete", conversionId: conversion.id, replacementUm,
            }, { method: "post", action });
          }}>
            {deleting ? "Processando..." : usage?.requiresReplacement
              ? "Substituir, recalcular e excluir" : "Excluir conversão"}
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
