import { useEffect, useRef, useState } from "react";
import { Loader2 } from "lucide-react";
import type { ActionFunctionArgs } from "@remix-run/node";
import { Form, useActionData, useNavigation, useOutletContext } from "@remix-run/react";
import {
  AlertDialog,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from "~/components/ui/alert-dialog";
import { Switch } from "~/components/ui/switch";
import { invalidateCardapioIndexCache } from "~/domain/cardapio/cardapio-cache.server";
import { buildAdminItemsMeta } from "~/domain/item/admin-items-meta";
import type { AdminItemVendaOutletContext } from "./admin.items.$id.venda";
import prismaClient from "~/lib/prisma/client.server";
import { badRequest, ok, serverError } from "~/utils/http-response.server";

export const meta = buildAdminItemsMeta("Venda por canais");

function formatPercent(value: number) {
  return `${Number(value || 0).toFixed(2)}%`;
}

function formatCurrency(value: number) {
  return new Intl.NumberFormat("pt-BR", {
    style: "currency",
    currency: "BRL",
  }).format(Number(value || 0));
}

export async function action({ request, params }: ActionFunctionArgs) {
  try {
    const itemId = params.id;
    if (!itemId) return badRequest("Item inválido");

    const db = prismaClient as any;
    const formData = await request.formData();
    const actionName = String(formData.get("_action") || "");

    if (
      actionName !== "toggle-item-channel" &&
      actionName !== "toggle-item-channel-visible" &&
      actionName !== "toggle-item-upcoming"
    ) {
      return badRequest("Ação inválida");
    }

    if (actionName === "toggle-item-upcoming") {
      const upcoming = String(formData.get("upcoming") || "").trim() === "true";
      const item = await db.item.findUnique({
        where: { id: itemId },
        select: { id: true, name: true },
      });

      if (!item) return badRequest("Item não encontrado");

      await db.itemSellingInfo.upsert({
        where: { itemId },
        update: {
          upcoming,
        },
        create: {
          itemId,
          upcoming,
        },
      });

      await invalidateCardapioIndexCache();

      return ok(
        upcoming
          ? "Item marcado como lançamento futuro."
          : "Item removido de lançamento futuro."
      );
    }

    const itemSellingChannelId = String(
      formData.get("itemSellingChannelId") || ""
    ).trim();
    if (!itemSellingChannelId) return badRequest("Canal inválido");

    const [item, channel] = await Promise.all([
      db.item.findUnique({
        where: { id: itemId },
        select: { id: true, name: true },
      }),
      db.itemSellingChannel.findUnique({
        where: { id: itemSellingChannelId },
        select: { id: true, key: true, name: true },
      }),
    ]);

    if (!item) return badRequest("Item não encontrado");
    if (!channel) return badRequest("Canal não encontrado");

    if (actionName === "toggle-item-channel-visible") {
      const visible = String(formData.get("visible") || "").trim() === "true";
      const channelKey = String(channel.key || "").toLowerCase();
      const channelItem = await db.itemSellingChannelItem.findFirst({
        where: {
          itemId,
          itemSellingChannelId,
        },
        select: {
          id: true,
        },
      });

      if (!channelItem) {
        return badRequest(
          "Vincule o item ao canal antes de controlar a visibilidade."
        );
      }

      if (visible && channelKey !== "cardapio") {
        const cardapioChannelItem = await db.itemSellingChannelItem.findFirst({
          where: {
            itemId,
            ItemSellingChannel: {
              key: "cardapio",
            },
          },
          select: {
            visible: true,
          },
        });

        if (cardapioChannelItem?.visible !== true) {
          return badRequest(
            "Para exibir em outros canais, primeiro deixe o item visível no cardápio."
          );
        }
      }

      if (!visible && channelKey === "cardapio") {
        await db.itemSellingChannelItem.updateMany({
          where: {
            itemId,
          },
          data: {
            visible: false,
          },
        });
        await invalidateCardapioIndexCache();

        return ok(
          "Item ocultado no cardápio e em todos os outros canais de venda."
        );
      }

      await db.itemSellingChannelItem.update({
        where: {
          id: channelItem.id,
        },
        data: {
          visible,
        },
      });

      if (channelKey === "cardapio") {
        await invalidateCardapioIndexCache();
      }

      return ok(
        visible
          ? `Item marcado como visível no canal ${channel.name}.`
          : `Item ocultado no canal ${channel.name}.`
      );
    }

    const enabled = String(formData.get("enabled") || "").trim() === "true";

    if (enabled) {
      await db.itemSellingChannelItem.upsert({
        where: {
          itemId_itemSellingChannelId: {
            itemId,
            itemSellingChannelId,
          },
        },
        update: {},
        create: {
          itemId,
          itemSellingChannelId,
          visible: false,
        },
      });

      return ok(`Item vinculado ao canal ${channel.name}.`);
    }

    const connectedPriceCount =
      typeof db.itemSellingPriceVariation?.count === "function"
        ? await db.itemSellingPriceVariation.count({
          where: {
            itemId,
            itemSellingChannelId,
          },
        })
        : 0;
    const confirmedPriceRemoval =
      String(formData.get("confirmPriceRemoval") || "").trim() === "true";

    if (connectedPriceCount > 0 && !confirmedPriceRemoval) {
      return badRequest(
        `Confirme a remocao do canal ${channel.name}. Existem ${connectedPriceCount} preco(s) conectado(s) que serao apagados.`
      );
    }

    await db.$transaction(async (tx: any) => {
      if (connectedPriceCount > 0) {
        await tx.itemSellingPriceVariation.deleteMany({
          where: {
            itemId,
            itemSellingChannelId,
          },
        });
      }

      await tx.itemSellingChannelItem.deleteMany({
        where: {
          itemId,
          itemSellingChannelId,
        },
      });
    });

    if (String(channel.key || "").toLowerCase() === "cardapio") {
      await invalidateCardapioIndexCache();
    }

    return ok(
      connectedPriceCount > 0
        ? `Item removido do canal ${channel.name}. ${connectedPriceCount} preco(s) conectado(s) foram apagados.`
        : `Item desvinculado do canal ${channel.name}.`
    );
  } catch (error) {
    return serverError(error);
  }
}

export default function AdminItemVendaCanaisRoute() {
  const actionData = useActionData<typeof action>();
  const { channels, nativePublication } =
    useOutletContext<AdminItemVendaOutletContext>();
  const navigation = useNavigation();
  const busy = navigation.state !== "idle";
  const [removingChannel, setRemovingChannel] = useState<string | null>(null);
  const submitted = useRef(false);
  const pendingChannel = channels.find(
    (channel) => channel.id === navigation.formData?.get("itemSellingChannelId")
  );
  const isRemoving = navigation.formData?.get("_action") === "toggle-item-channel"
    && navigation.formData?.get("enabled") === "false";
  const progressMessage = navigation.state === "loading"
    ? "Atualizando os canais e os preços exibidos. Aguarde…"
    : isRemoving
      ? `Removendo o vínculo com ${pendingChannel?.name || "o canal"} e seus preços conectados. Aguarde…`
      : "Salvando a alteração. Aguarde…";

  useEffect(() => {
    if (navigation.state !== "idle") {
      submitted.current = true;
    } else if (submitted.current) {
      submitted.current = false;
      if (actionData && actionData.status < 400) setRemovingChannel(null);
    }
  }, [navigation.state, actionData]);
  const cardapioVisible = channels.some(
    (channel) => channel.key === "cardapio" && channel.visibleForItem
  );

  return (
    <div className="space-y-4">
      {busy ? (
        <div role="status" aria-live="polite" className="flex items-center gap-2 rounded-md border border-blue-200 bg-blue-50 px-3 py-2 text-sm text-blue-800">
          <Loader2 className="h-4 w-4 shrink-0 animate-spin" aria-hidden="true" />
          {progressMessage}
        </div>
      ) : null}
      {!busy && actionData?.message ? (
        <div
          role={actionData.status >= 400 ? "alert" : "status"}
          className={`rounded-md border px-3 py-2 text-sm ${actionData.status >= 400
            ? "border-red-200 bg-red-50 text-red-700"
            : "border-emerald-200 bg-emerald-50 text-emerald-700"
            }`}
        >
          {actionData.message}
        </div>
      ) : null}

      <div className="">


        <Form
          id="item-upcoming-form"
          method="post"
          className={`mt-4 rounded-lg border px-3 py-3  max-w-2xl ${nativePublication?.upcoming
            ? "border-amber-200 bg-amber-50"
            : "border-slate-200 bg-slate-50"
            }`}
        >
          <input type="hidden" name="_action" value="toggle-item-upcoming" />
          <input
            id="item-upcoming-value"
            type="hidden"
            name="upcoming"
            value={nativePublication?.upcoming ? "true" : "false"}
          />
          <div className="flex items-center justify-between gap-4">
            <div>
              <div className="text-sm font-semibold text-slate-900">
                Lançamento futuro
              </div>
              <p
                className={`mt-1 text-xs ${nativePublication?.upcoming
                  ? "text-amber-900"
                  : "text-slate-500"
                  }`}
              >
                {nativePublication?.upcoming
                  ? "Mesmo vinculado aos canais, este item ainda não fica visível publicamente."
                  : "Quando ativo, o item fica fora da vitrine pública nativa sem desfazer os vínculos por canal."}
              </p>
            </div>
            <Switch
              disabled={busy}
              checked={nativePublication?.upcoming === true}
              onCheckedChange={(checked) => {
                const input = document.getElementById(
                  "item-upcoming-value"
                ) as HTMLInputElement | null;
                const form = document.getElementById(
                  "item-upcoming-form"
                ) as HTMLFormElement | null;
                if (input) input.value = checked ? "true" : "false";
                form?.requestSubmit();
              }}
            />
          </div>
        </Form>
      </div>

      <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-4">
        {channels.map((channel) => (
          <section
            key={channel.key}
            className="rounded-xl border border-slate-200 bg-white p-4"
          >
            <div className="flex items-start justify-between gap-3">
              <div>
                <h3 className="text-sm font-semibold text-slate-900">
                  {channel.name}
                </h3>
                {channel.description ? (
                  <p className="mt-1 text-xs text-slate-600">
                    {channel.description}
                  </p>
                ) : null}
              </div>
              <span
                className={`rounded-full px-2 py-1 text-[11px] font-semibold uppercase tracking-wide ${channel.enabledForItem
                  ? "bg-emerald-100 text-emerald-700"
                  : "bg-slate-100 text-slate-600"
                  }`}
              >
                {channel.enabledForItem
                  ? "Item no canal"
                  : "Item fora do canal"}
              </span>
            </div>

            <dl className="mt-4 space-y-2 text-sm text-slate-700">
              <div className="flex items-center justify-between gap-2">
                <dt className="text-slate-500">Chave</dt>
                <dd className="font-mono text-xs uppercase">{channel.key}</dd>
              </div>
              <div className="flex items-center justify-between gap-2">
                <dt className="text-slate-500">Nome no banco</dt>
                <dd className="text-right">{channel.dbName || "-"}</dd>
              </div>
              <div className="flex items-center justify-between gap-2">
                <dt className="text-slate-500">Cadastro do canal</dt>
                <dd>{channel.isConfigured ? "Configurado" : "Sem cadastro"}</dd>
              </div>
              <div className="flex items-center justify-between gap-2">
                <dt className="text-slate-500">Taxa fixa</dt>
                <dd>{formatCurrency(channel.feeAmount)}</dd>
              </div>
              <div className="flex items-center justify-between gap-2">
                <dt className="text-slate-500">Taxa %</dt>
                <dd>{formatPercent(channel.taxPerc)}</dd>
              </div>
              <div className="flex items-center justify-between gap-2">
                <dt className="text-slate-500">Pagamento online</dt>
                <dd>{formatPercent(channel.onlinePaymentTaxPerc)}</dd>
              </div>
              <div className="flex items-center justify-between gap-2">
                <dt className="text-slate-500">Margem alvo</dt>
                <dd>{formatPercent(channel.targetMarginPerc)}</dd>
              </div>
              <div className="flex items-center justify-between gap-2">
                <dt className="text-slate-500">Tipo</dt>
                <dd>
                  {channel.isMarketplace ? "Marketplace" : "Canal direto"}
                </dd>
              </div>
              <div className="flex items-center justify-between gap-2">
                <dt className="text-slate-500">Visibilidade</dt>
                <dd>{channel.visibleForItem ? "Visível" : "Oculto"}</dd>
              </div>
              <div className="flex items-center justify-between gap-2">
                <dt className="text-slate-500">Publicações nativas</dt>
                <dd>{channel.nativeActivePublications}</dd>
              </div>
              <div className="flex items-center justify-between gap-2">
                <dt className="text-slate-500">Publicações legadas</dt>
                <dd>{channel.legacyActivePublications}</dd>
              </div>
              <div className="flex items-center justify-between gap-2">
                <dt className="text-slate-500">Total ativas</dt>
                <dd>{channel.activePublications}</dd>
              </div>
              <div className="flex items-center justify-between gap-2">
                <dt className="text-slate-500">Entradas de preço</dt>
                <dd>{channel.totalPriceEntries}</dd>
              </div>
            </dl>

            <div className="mt-4 space-y-3 border-t border-slate-100 pt-4">
              <p className="text-xs text-slate-500">
                {channel.enabledForItem
                  ? "Este item participa deste canal. Voce pode configurar precos e manter a exposicao publica desligada ate publicar."
                  : "Enquanto este canal nao estiver vinculado, o item nao entra nele e seus precos ficam fora da configuracao ativa."}
              </p>

              {channel.id ? (
                <div className="space-y-3">
                  {channel.enabledForItem ? (
                    <Form
                      id={`channel-visible-form-${channel.key}`}
                      method="post"
                      className="rounded-lg border border-slate-200 px-3 py-3"
                    >
                      <input
                        type="hidden"
                        name="_action"
                        value="toggle-item-channel-visible"
                      />
                      <input
                        type="hidden"
                        name="itemSellingChannelId"
                        value={channel.id}
                      />
                      <div className="flex items-center justify-between gap-3">
                        <div>
                          <div className="text-xs font-semibold text-slate-900">
                            Visivel neste canal
                          </div>
                          <div className="text-xs text-slate-500">
                            {channel.key !== "cardapio" && !cardapioVisible
                              ? "Oculto enquanto o cardapio estiver oculto."
                              : "Controla a exposicao publica sem desfazer o vinculo comercial."}
                          </div>
                        </div>
                        <Switch
                          checked={channel.visibleForItem}
                          disabled={
                            busy || (channel.key !== "cardapio" && !cardapioVisible)
                          }
                          onCheckedChange={(checked) => {
                            const input = document.getElementById(
                              `channel-visible-${channel.key}`
                            ) as HTMLInputElement | null;
                            const form = document.getElementById(
                              `channel-visible-form-${channel.key}`
                            ) as HTMLFormElement | null;
                            if (input) input.value = checked ? "true" : "false";
                            form?.requestSubmit();
                          }}
                        />
                      </div>
                      <input
                        id={`channel-visible-${channel.key}`}
                        type="hidden"
                        name="visible"
                        value={channel.visibleForItem ? "true" : "false"}
                      />
                    </Form>
                  ) : null}

                  {channel.enabledForItem && channel.totalPriceEntries > 0 ? (
                    <AlertDialog
                      open={removingChannel === channel.key}
                      onOpenChange={(open) => {
                        if (!busy) setRemovingChannel(open ? channel.key : null);
                      }}
                    >
                      <AlertDialogTrigger asChild>
                        <button
                          type="button"
                          disabled={busy}
                          className="inline-flex h-9 w-full items-center justify-center rounded-md border border-red-200 bg-white px-3 text-xs font-semibold text-red-700 transition hover:bg-red-50"
                        >
                          Remover do canal
                        </button>
                      </AlertDialogTrigger>
                      <AlertDialogContent aria-busy={busy}>
                        <AlertDialogHeader>
                          <AlertDialogTitle>
                            Remover item do canal?
                          </AlertDialogTitle>
                          <AlertDialogDescription>
                            Este item tem {channel.totalPriceEntries} preco(s)
                            conectado(s) ao canal {channel.name}. Ao confirmar,
                            o vinculo com o canal e esses precos serao apagados.
                          </AlertDialogDescription>
                        </AlertDialogHeader>
                        <Form
                          method="post"
                          id={`channel-remove-form-${channel.key}`}
                        >
                          <input
                            type="hidden"
                            name="_action"
                            value="toggle-item-channel"
                          />
                          <input
                            type="hidden"
                            name="itemSellingChannelId"
                            value={channel.id}
                          />
                          <input type="hidden" name="enabled" value="false" />
                          <input
                            type="hidden"
                            name="confirmPriceRemoval"
                            value="true"
                          />
                        </Form>
                        {busy ? (
                          <div role="status" className="flex items-center gap-2 text-sm text-blue-800">
                            <Loader2 className="h-4 w-4 shrink-0 animate-spin" aria-hidden="true" />
                            {progressMessage}
                          </div>
                        ) : actionData && actionData.status >= 400 ? (
                          <p role="alert" className="text-sm text-red-700">{actionData.message}</p>
                        ) : null}
                        <AlertDialogFooter>
                          <AlertDialogCancel disabled={busy}>Cancelar</AlertDialogCancel>
                          <button
                            type="submit"
                            form={`channel-remove-form-${channel.key}`}
                            disabled={busy}
                            className="inline-flex h-10 items-center justify-center rounded-md bg-red-600 px-4 text-sm font-medium text-white hover:bg-red-700 disabled:cursor-wait disabled:opacity-60"
                          >
                            {busy ? "Removendo…" : "Remover e apagar preços"}
                          </button>
                        </AlertDialogFooter>
                      </AlertDialogContent>
                    </AlertDialog>
                  ) : (
                    <Form
                      id={
                        channel.enabledForItem
                          ? undefined
                          : `channel-link-form-${channel.key}`
                      }
                      method="post"
                      className="w-full"
                    >
                      <input
                        type="hidden"
                        name="_action"
                        value="toggle-item-channel"
                      />
                      <input
                        type="hidden"
                        name="itemSellingChannelId"
                        value={channel.id}
                      />
                      <input
                        type="hidden"
                        name="enabled"
                        value={channel.enabledForItem ? "false" : "true"}
                      />
                      <button
                        type="submit"
                        disabled={busy}
                        className={`inline-flex h-9 w-full items-center justify-center rounded-md px-3 text-xs font-semibold transition ${channel.enabledForItem
                          ? "border border-slate-200 bg-white text-slate-700 hover:bg-slate-50"
                          : "bg-slate-900 text-white hover:bg-slate-700"
                          }`}
                      >
                        {channel.enabledForItem
                          ? "Remover do canal"
                          : "Vincular ao canal"}
                      </button>
                    </Form>
                  )}
                </div>
              ) : (
                <div className="rounded-lg border border-dashed border-slate-200 px-3 py-3 text-xs text-slate-400">
                  Cadastre este canal em `/admin/canais-venda` para habilitá-lo
                  aqui.
                </div>
              )}
            </div>
          </section>
        ))}
      </div>
    </div>
  );
}
