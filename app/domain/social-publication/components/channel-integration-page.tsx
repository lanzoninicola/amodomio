import { Suspense } from "react";
import { Await, Link, useLoaderData, useRevalidator } from "@remix-run/react";
import { RefreshCw } from "lucide-react";
import { Badge } from "~/components/ui/badge";
import { Button } from "~/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "~/components/ui/card";
import {
  PUBLICATION_CHANNEL_PAGES,
  type DedicatedChannel,
} from "../channel-integrations.shared";
import type { createChannelLoader } from "../channel-integrations.server";

export function ChannelIntegrationPage({
  channel,
}: {
  channel: DedicatedChannel;
}) {
  const { inspection, connectionNotice } =
    useLoaderData<ReturnType<typeof createChannelLoader>>();
  const revalidator = useRevalidator();
  const page = PUBLICATION_CHANNEL_PAGES.find((item) => item.id === channel)!;
  return (
    <section className="space-y-6">
      <header className="flex flex-wrap items-center justify-between gap-3">
        <div className="space-y-1">
          <h2 className="text-2xl font-semibold tracking-tight">
            {page.title}
          </h2>
          <p className="text-sm text-slate-500">{page.description}</p>
        </div>
        <Button
          type="button"
          variant="outline"
          onClick={() => revalidator.revalidate()}
          disabled={revalidator.state !== "idle"}
        >
          <RefreshCw className="mr-2 h-4 w-4" />
          {revalidator.state === "idle" ? "Atualizar conexão" : "Consultando…"}
        </Button>
      </header>
      {connectionNotice === "connected" && (
        <p
          role="status"
          className="rounded-xl bg-emerald-50 p-4 text-sm text-emerald-900"
        >
          Autorização Google atualizada.
        </p>
      )}
      {connectionNotice === "denied" && (
        <p
          role="alert"
          className="rounded-xl bg-amber-50 p-4 text-sm text-amber-900"
        >
          A autorização foi cancelada.
        </p>
      )}
      <Suspense
        fallback={
          <p role="status" className="text-sm text-slate-500">
            Consultando configuração do canal…
          </p>
        }
      >
        <Await
          resolve={inspection}
          errorElement={
            <div role="alert" className="space-y-3 rounded-xl border p-5">
              <p>
                Não foi possível consultar este canal. Confira a configuração e
                tente atualizar.
              </p>
              <Link
                to={`/admin/administracao/settings?context=${
                  channel === "whatsapp" ? "whatsapp" : "marketing-social"
                }`}
                className="inline-flex min-h-11 items-center underline"
              >
                Abrir Settings
              </Link>
            </div>
          }
        >
          {(data) => (
            <>
              <Card>
                <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-3">
                  <CardTitle className="text-lg">
                    Conexão e configuração
                  </CardTitle>
                  <Badge variant={data.ready ? "default" : "outline"}>
                    {data.status}
                  </Badge>
                </CardHeader>
                <CardContent className="space-y-6">
                  <dl className="grid gap-5 sm:grid-cols-2">
                    {data.details.map((detail) => (
                      <div key={detail.label}>
                        <dt className="text-xs font-medium uppercase tracking-wide text-slate-500">
                          {detail.label}
                        </dt>
                        <dd className="mt-1 break-all text-sm font-medium">
                          {detail.value}
                        </dd>
                      </div>
                    ))}
                  </dl>
                  {data.checks.length > 0 && (
                    <ul className="divide-y border-y">
                      {data.checks.map((check) => (
                        <li
                          key={check.label}
                          className="flex flex-wrap items-center justify-between gap-3 py-3 text-sm"
                        >
                          <span>{check.label}</span>
                          <Badge variant={check.ready ? "default" : "outline"}>
                            {check.ready ? "Confirmado" : "Pendente"}
                          </Badge>
                        </li>
                      ))}
                    </ul>
                  )}
                  <div className="flex flex-wrap gap-3">
                    {data.actions.map((action) => (
                      <Button key={action.href} variant="outline" asChild>
                        <Link to={action.href} reloadDocument={action.document}>
                          {action.label}
                        </Link>
                      </Button>
                    ))}
                  </div>
                </CardContent>
              </Card>
              <div className="space-y-2 text-sm text-slate-600">
                {data.notices.map((notice) => (
                  <p key={notice}>{notice}</p>
                ))}
              </div>
            </>
          )}
        </Await>
      </Suspense>
    </section>
  );
}
