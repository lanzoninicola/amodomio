import { Suspense } from "react";
import {
  Await,
  Form,
  Link,
  useActionData,
  useLoaderData,
  useNavigation,
  useRevalidator,
  useRouteLoaderData,
} from "@remix-run/react";
import { RefreshCw, Save } from "lucide-react";
import { Badge } from "~/components/ui/badge";
import { Button } from "~/components/ui/button";
import { Input } from "~/components/ui/input";
import { Label } from "~/components/ui/label";
import { Separator } from "~/components/ui/separator";
import type {
  createTikTokEnvironmentAction,
  createTikTokEnvironmentLoader,
} from "../tiktok-integration.server";
import type { loader as parentLoader } from "~/routes/admin.marketing.integracoes.tiktok";
import { TIKTOK_PRIVACY_LABELS } from "../tiktok-publication.shared";

export function TikTokEnvironmentSettings() {
  const { config, account, connectionNotice } =
    useLoaderData<ReturnType<typeof createTikTokEnvironmentLoader>>();
  const actionData =
    useActionData<ReturnType<typeof createTikTokEnvironmentAction>>();
  const parent = useRouteLoaderData<typeof parentLoader>(
    "routes/admin.marketing.integracoes.tiktok"
  );
  const navigation = useNavigation();
  const revalidator = useRevalidator();
  const busy = navigation.state !== "idle";
  const isSandbox = config.environment === "sandbox";
  const name = isSandbox ? "Sandbox" : "Produção";
  const active = parent?.activeEnvironment === config.environment;
  const ready = Boolean(
    config.clientKey &&
      config.callbackUrl &&
      config.secretConfigured &&
      config.encryptionConfigured
  );
  const returnTo = `/admin/marketing/integracoes/tiktok/${
    isSandbox ? "sandbox" : "producao"
  }`;
  const connectUrl = `/auth/social/tiktok?environment=${
    config.environment
  }&returnTo=${encodeURIComponent(returnTo)}`;
  return (
    <div className="space-y-6">
      {actionData && (
        <p
          role={actionData.ok ? "status" : "alert"}
          className={`text-sm ${
            actionData.ok ? "text-emerald-700" : "text-red-700"
          }`}
        >
          {actionData.message}
        </p>
      )}
      {connectionNotice === "connected" && (
        <p role="status" className="text-sm text-emerald-700">
          Conta autorizada no ambiente {name}.
        </p>
      )}
      {connectionNotice === "denied" && (
        <p role="alert" className="text-sm text-amber-700">
          A autorização foi cancelada. Nenhuma nova conexão foi salva.
        </p>
      )}
      <section aria-labelledby="tiktok-app-settings" className="space-y-5">
        <div className="space-y-1">
          <h3 id="tiktok-app-settings" className="text-lg font-semibold">
            Configuração do aplicativo · {name}
          </h3>
          <p className="text-sm text-slate-500">
            Salve os valores no banco para usá-los na integração deste ambiente.
          </p>
        </div>
        <Form
          method="post"
          key={`${config.environment}:${config.clientKey}:${config.callbackUrl}:${config.appId}:${config.sandboxId}`}
          className="space-y-5"
        >
          <input type="hidden" name="_intent" value="save-settings" />
          <fieldset disabled={busy} className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-2">
              <Label htmlFor="tiktok-client-key">Client key</Label>
              <Input
                id="tiktok-client-key"
                name="clientKey"
                defaultValue={config.clientKey}
                autoComplete="off"
                required
              />
              <p className="text-xs text-slate-500">{config.keySource}</p>
            </div>
            <div className="space-y-2">
              <Label htmlFor="tiktok-app-id">App ID</Label>
              <Input
                id="tiktok-app-id"
                name="appId"
                defaultValue={config.appId}
                inputMode="numeric"
              />
              <p className="text-xs text-slate-500">
                Identificador do aplicativo no portal, compartilhado entre os
                ambientes.
              </p>
            </div>
            {isSandbox && (
              <div className="space-y-2 sm:col-span-2">
                <Label htmlFor="tiktok-sandbox-id">Sandbox ID</Label>
                <Input
                  id="tiktok-sandbox-id"
                  name="sandboxId"
                  defaultValue={config.sandboxId}
                  inputMode="numeric"
                />
              </div>
            )}
            <div className="space-y-2 sm:col-span-2">
              <Label htmlFor="tiktok-callback">Callback OAuth</Label>
              <Input
                id="tiktok-callback"
                name="callbackUrl"
                type="url"
                defaultValue={config.callbackUrl}
                required
              />
              <p className="text-xs text-slate-500">
                Cadastre exatamente esta URL no aplicativo {name} do TikTok.{" "}
                {config.callbackSource}
              </p>
            </div>
          </fieldset>
          <div className="flex justify-end">
            <Button type="submit" disabled={busy}>
              <Save className="mr-2 h-4 w-4" />
              Salvar configurações
            </Button>
          </div>
        </Form>
      </section>
      <Separator />
      <section aria-labelledby="tiktok-secrets" className="space-y-2">
        <div className="space-y-1">
          <h3 id="tiktok-secrets" className="text-lg font-semibold">
            Secrets do ambiente
          </h3>
          <p className="text-sm text-slate-500">
            Configurados no servidor para proteger o aplicativo e os tokens.
          </p>
        </div>
        <div className="flex flex-wrap items-center justify-between gap-3 py-3 text-sm">
          <span>
            Client secret · <code>{config.secretName}</code>
          </span>
          <Badge variant={config.secretConfigured ? "default" : "outline"}>
            {config.secretConfigured ? "Configurado" : "Pendente"}
          </Badge>
        </div>
        <Separator />
        <div className="flex flex-wrap items-center justify-between gap-3 py-3 text-sm">
          <span>
            Proteção dos tokens · <code>SOCIAL_TOKEN_ENCRYPTION_SECRET</code>
          </span>
          <Badge variant={config.encryptionConfigured ? "default" : "outline"}>
            {config.encryptionConfigured ? "Configurada" : "Pendente"}
          </Badge>
        </div>
      </section>
      <Separator />
      <section aria-labelledby="tiktok-account" className="space-y-4">
        <div className="space-y-1">
          <h3 id="tiktok-account" className="text-lg font-semibold">
            Conta conectada · {name}
          </h3>
          <p className="text-sm text-slate-500">
            A autorização fica vinculada a este ambiente. Reconecte após mudar a
            client key.
          </p>
        </div>
        <Suspense
          fallback={
            <p role="status" className="text-sm text-slate-500">
              Consultando conta…
            </p>
          }
        >
          <Await
            resolve={account}
            errorElement={
              <p role="alert" className="text-sm text-amber-700">
                Não foi possível consultar a conta. Tente atualizar a conexão.
              </p>
            }
          >
            {(data) => (
              <div className="space-y-4">
                <Badge variant={data.connected ? "default" : "outline"}>
                  {data.connected ? "Autorização armazenada" : "Não conectada"}
                </Badge>
                {data.username || data.nickname ? (
                  <dl className="grid gap-4 text-sm sm:grid-cols-2">
                    <div>
                      <dt className="text-slate-500">Conta TikTok</dt>
                      <dd className="font-medium">
                        {data.username ? `@${data.username}` : data.nickname}
                      </dd>
                    </div>
                    <div>
                      <dt className="text-slate-500">
                        Visibilidades disponíveis
                      </dt>
                      <dd>
                        {data.privacyLevels
                          .map((value) => TIKTOK_PRIVACY_LABELS[value] || value)
                          .join(", ") || "Nenhuma confirmada"}
                      </dd>
                    </div>
                    {data.maxDuration > 0 && (
                      <div>
                        <dt className="text-slate-500">
                          Duração máxima de vídeo
                        </dt>
                        <dd>{data.maxDuration} segundos</dd>
                      </div>
                    )}
                  </dl>
                ) : null}
                {data.error && (
                  <p role="alert" className="text-sm text-amber-700">
                    {data.error}
                  </p>
                )}
              </div>
            )}
          </Await>
        </Suspense>
        <div className="flex flex-wrap gap-3">
          {ready ? (
            <Button asChild>
              <Link to={connectUrl} reloadDocument>
                Conectar / reconectar TikTok
              </Link>
            </Button>
          ) : (
            <Button type="button" disabled>
              Conectar TikTok
            </Button>
          )}
          <Button
            type="button"
            variant="outline"
            onClick={() => revalidator.revalidate()}
            disabled={busy || revalidator.state !== "idle"}
          >
            <RefreshCw className="mr-2 h-4 w-4" />
            Atualizar conexão
          </Button>
        </div>
        {!ready && (
          <p className="text-xs text-amber-700">
            Salve a client key e o callback e configure os secrets antes de
            conectar.
          </p>
        )}
        <p className="text-xs text-slate-500">
          Permissão solicitada: video.publish. A conexão não comprova aprovação
          do aplicativo ou verificação do domínio no TikTok.
        </p>
      </section>
      <Separator />
      <section
        className="space-y-3"
        aria-labelledby="tiktok-active-environment"
      >
        <h3 id="tiktok-active-environment" className="text-lg font-semibold">
          Uso nas publicações
        </h3>
        {active ? (
          <p className="text-sm text-emerald-700">
            {name} é o ambiente ativo para publicar.
          </p>
        ) : (
          <>
            <p className="text-sm text-slate-500">
              Salvar ou conectar esta configuração mantém o ambiente ativo
              atual.
            </p>
            <Form method="post">
              <Button
                type="submit"
                name="_intent"
                value="activate"
                variant="outline"
                disabled={busy || !ready}
              >
                Usar {name} nas publicações
              </Button>
            </Form>
          </>
        )}
        {/^\d+$/.test(config.appId) && (
          <a
            href={
              isSandbox && /^\d+$/.test(config.sandboxId)
                ? `https://developers.tiktok.com/app/${config.appId}/sandbox/${config.sandboxId}`
                : `https://developers.tiktok.com/app/${config.appId}`
            }
            target="_blank"
            rel="noreferrer"
            className="inline-flex min-h-11 items-center text-sm underline"
          >
            Abrir {name} no TikTok for Developers
          </a>
        )}
      </section>
    </div>
  );
}
