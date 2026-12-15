import {
  defer,
  json,
  type ActionFunctionArgs,
  type LoaderFunctionArgs,
} from "@remix-run/node";
import {
  Await,
  Form,
  Link,
  useFetcher,
  useActionData,
  useLoaderData,
  useNavigation,
} from "@remix-run/react";
import { Suspense, useEffect, useState } from "react";
import { Button } from "~/components/ui/button";
import { Input } from "~/components/ui/input";
import { Label } from "~/components/ui/label";
import { Textarea } from "~/components/ui/textarea";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "~/components/ui/select";
import { getContentPost } from "~/domain/content-post/content-post.server";
import {
  requireSocialAdmin,
  socialConnection,
} from "~/domain/social-publication/social-auth.server";
import {
  getTikTokCreator,
  getYoutubeChannel,
} from "~/domain/social-publication/social-adapters.server";
import {
  distributePost,
  refreshSocialPost,
  releaseStaleSocialPost,
} from "~/domain/social-publication/social-publisher.server";
import {
  SOCIAL_CHANNELS,
  SOCIAL_LABELS,
  readSocialOptions,
  type SocialChannel,
} from "~/domain/social-publication/social-publication.shared";
import { getInstagramConnection } from "~/domain/instagram/instagram-facebook-login.server";
import { getSocialSettings } from "~/domain/social-publication/social-settings.server";
import { isAllowedRequestOrigin } from "~/domain/security/origin.server";
import { enforceRateLimit } from "~/domain/z-api/route-helpers.server";

async function loadConnections() {
  const [tiktok, google, instagram, settings] = await Promise.all([
    socialConnection("tiktok"),
    socialConnection("google"),
    getInstagramConnection(),
    getSocialSettings(),
  ]);
  const creator = tiktok ? await getTikTokCreator().catch(() => null) : null;
  const youtubeChannel = google
    ? await getYoutubeChannel().catch(() => undefined)
    : undefined;
  return {
    youtubeChannel,
    tiktok,
    google,
    instagram: instagram?.status === "connected",
    googleLocation: Boolean(settings.googleLocation),
    creator,
  };
}
export async function loader({ request, params }: LoaderFunctionArgs) {
  await requireSocialAdmin(request);
  const connections = loadConnections();
  const post = await getContentPost(String(params.id || ""));
  return defer(
    {
      post: {
        id: post.id,
        status: post.status,
        title: post.title,
        caption: post.caption,
        Media: post.Media.map(({ id, title, kind, mediaUrl }) => ({
          id,
          title,
          kind,
          mediaUrl,
        })),
        Targets: post.Targets.map(
          ({ channel, status, lastError, lastPublishedAt }) => ({
            channel,
            status,
            lastError,
            lastPublishedAt,
          })
        ),
      },
      connections,
    },
    { headers: { "Cache-Control": "no-store" } }
  );
}
export async function action({ request, params }: ActionFunctionArgs) {
  await requireSocialAdmin(request);
  if (request.method !== "POST")
    throw new Response("Método inválido", { status: 405 });
  if (!isAllowedRequestOrigin(request))
    throw new Response("Origem inválida", { status: 403 });
  const limited = enforceRateLimit(request, 12, "social-distribution");
  if (limited) return limited;
  const form = await request.formData(),
    postId = String(params.id || "");
  try {
    const intent = String(form.get("_intent") || "");
    if (intent === "refresh") {
      await refreshSocialPost(postId);
      return json({
        results: [],
        message:
          "Resultados consultados. Canais em processamento podem levar alguns minutos.",
      });
    }
    if (intent === "release" && form.get("retryReviewed") === "on") {
      await releaseStaleSocialPost(postId);
      return json({
        results: [],
        message:
          "Envios interrompidos há mais de 10 minutos foram liberados para conferência.",
      });
    }
    if (intent !== "publish") throw new Error("Operação inválida.");
    const results = await distributePost({
      postId,
      mediaId: String(form.get("mediaId") || ""),
      googleMediaId: String(form.get("googleMediaId") || ""),
      channels: form.getAll("channel").map(String),
      title: String(form.get("title") || ""),
      caption: String(form.get("caption") || ""),
      options: readSocialOptions(form),
      retryReviewed: form.get("retryReviewed") === "on",
    });
    return json({
      results,
      message: "Confira abaixo o resultado de cada canal.",
    });
  } catch (error) {
    return json(
      {
        results: [],
        message:
          error instanceof Error
            ? error.message
            : "Não foi possível concluir a operação.",
      },
      { status: 400 }
    );
  }
}
const statusLabels: Record<string, string> = {
  draft: "Rascunho",
  needs_sync: "Aguardando publicação",
  active: "Confirmado pelo serviço",
  processing: "Processando na plataforma",
  publishing: "Enviando",
  failed: "Falhou — confira antes de reenviar",
  unknown: "Envio sem confirmação",
  removal_pending: "Remoção manual pendente",
  removed: "Desativado",
};
export default function DistributePage() {
  const { post, connections } = useLoaderData<typeof loader>();
  return (
    <Suspense
      fallback={<p role="status">Consultando conexões dos canais...</p>}
    >
      <Await
        resolve={connections}
        errorElement={
          <p role="alert">
            Não foi possível consultar as conexões. Recarregue a página.
          </p>
        }
      >
        {(connection) => (
          <DistributionForm post={post} connection={connection} />
        )}
      </Await>
    </Suspense>
  );
}
function DistributionForm({
  post,
  connection,
}: {
  post: ReturnType<typeof useLoaderData<typeof loader>>["post"];
  connection: Awaited<ReturnType<typeof loadConnections>>;
}) {
  const feedback = useActionData<typeof action>(),
    navigation = useNavigation(),
    busy = navigation.state !== "idle";
  const statusFetcher = useFetcher<typeof action>();
  const processing = post.Targets.some(
    (target) => target.status === "processing"
  );
  useEffect(() => {
    if (!processing || statusFetcher.state !== "idle") return;
    const timer = setTimeout(
      () => statusFetcher.submit({ _intent: "refresh" }, { method: "post" }),
      15_000
    );
    return () => clearTimeout(timer);
  }, [processing, statusFetcher]);
  const [mediaId, setMediaId] = useState(
    post.Media.length === 1 ? post.Media[0].id : ""
  );
  const [channels, setChannels] = useState<SocialChannel[]>([]);
  const [commercial, setCommercial] = useState(false),
    [paid, setPaid] = useState(false);
  const media = post.Media.find((item) => item.id === mediaId),
    creator = connection.creator;
  const ready = (channel: SocialChannel) =>
    channel === "whatsapp-status" ||
    (channel === "instagram-feed" && connection.instagram) ||
    (channel === "tiktok" && Boolean(creator)) ||
    (channel === "google-business" &&
      connection.google &&
      connection.googleLocation) ||
    (channel === "youtube-shorts" &&
      connection.google &&
      Boolean(connection.youtubeChannel));
  const kindAllowed = (channel: SocialChannel) =>
    !media ||
    (channel === "youtube-shorts"
      ? media.kind === "video"
      : channel === "google-business"
      ? media.kind === "image" ||
        post.Media.some((item) => item.kind === "image")
      : true);
  const selectedTiktok = channels.includes("tiktok"),
    selectedYoutube = channels.includes("youtube-shorts");
  return (
    <div className="grid gap-6">
      <div className="space-y-2">
        <h2 className="text-lg font-semibold">Publicar nos canais</h2>
        <p className="text-sm text-muted-foreground">
          Escolha uma mídia e os canais. Cada plataforma confirma o
          processamento separadamente.
        </p>
        <div className="flex flex-wrap gap-3 text-sm underline">
          <a href="/auth/social/tiktok">
            {connection.tiktok ? "Reconectar TikTok" : "Conectar TikTok"}
          </a>
          <a href="/auth/social/google">
            {connection.google
              ? "Reconectar Google / YouTube"
              : "Conectar Google / YouTube"}
          </a>
          <Link to="/admin/marketing/instagram">Conexão Instagram</Link>
          <Link to="/admin/administracao/settings">Configurações</Link>
        </div>
        {!connection.googleLocation ? (
          <p className="text-sm text-muted-foreground">
            Para o Google Meu Negócio, configure a unidade em marketing-social /
            google.business.location.
          </p>
        ) : null}
        {connection.tiktok && !creator ? (
          <p role="alert" className="text-sm text-amber-800">
            Não foi possível consultar a conta TikTok. Reconecte ou tente
            novamente mais tarde.
          </p>
        ) : null}
      </div>
      <Form method="post" className="grid gap-5">
        <fieldset disabled={busy} className="grid gap-5">
          <legend className="sr-only">Conteúdo e destinos da publicação</legend>
          <div className="grid gap-3">
            <Label>Mídia</Label>
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
              {post.Media.map((item) => (
                <label
                  key={item.id}
                  className={`cursor-pointer rounded-xl border p-2 ${
                    mediaId === item.id
                      ? "border-slate-950"
                      : "border-slate-200"
                  }`}
                >
                  {item.kind === "video" ? (
                    <video
                      src={item.mediaUrl}
                      preload="metadata"
                      controls
                      className="mb-2 aspect-square w-full rounded-lg object-contain"
                    />
                  ) : (
                    <img
                      src={item.mediaUrl}
                      alt={item.title}
                      loading="lazy"
                      className="mb-2 aspect-square w-full rounded-lg object-cover"
                    />
                  )}
                  <span className="flex items-center gap-2 text-sm">
                    <input
                      type="radio"
                      name="mediaId"
                      value={item.id}
                      checked={mediaId === item.id}
                      onChange={() => {
                        setMediaId(item.id);
                        setChannels([]);
                      }}
                      required
                    />
                    {item.title}
                  </span>
                </label>
              ))}
            </div>
            {!post.Media.length ? (
              <Link className="text-sm underline" to="../midias">
                Adicionar imagem ou vídeo
              </Link>
            ) : null}
          </div>
          <div className="grid gap-2">
            <Label htmlFor="social-title">Título</Label>
            <Input
              id="social-title"
              name="title"
              defaultValue={post.title}
              required
            />
          </div>
          <div className="grid gap-2">
            <Label htmlFor="social-caption">Legenda</Label>
            <Textarea
              id="social-caption"
              name="caption"
              rows={4}
              defaultValue={post.caption || ""}
            />
          </div>
          <fieldset className="grid gap-2">
            <legend className="mb-2 text-sm font-medium">Canais</legend>
            {SOCIAL_CHANNELS.map((channel) => {
              const available = ready(channel) && kindAllowed(channel);
              const target = post.Targets.find(
                (item) => item.channel === channel
              );
              return (
                <label
                  key={channel}
                  className="flex items-start gap-3 rounded-xl border p-3 text-sm"
                >
                  <input
                    type="checkbox"
                    name="channel"
                    value={channel}
                    disabled={!available}
                    checked={channels.includes(channel)}
                    onChange={(event) =>
                      setChannels((current) =>
                        event.target.checked
                          ? [...current, channel]
                          : current.filter((item) => item !== channel)
                      )
                    }
                    className="mt-1"
                  />
                  <span>
                    <span className="font-medium">
                      {SOCIAL_LABELS[channel]}
                    </span>
                    <span className="block text-muted-foreground">
                      {!ready(channel)
                        ? "Conexão ou configuração pendente"
                        : !kindAllowed(channel)
                        ? channel === "youtube-shorts"
                          ? "Selecione um vídeo"
                          : "Selecione uma imagem"
                        : target
                        ? statusLabels[target.status] || target.status
                        : "Pronto para configurar o envio"}
                    </span>
                    {target?.lastError ? (
                      <span className="block text-amber-800">
                        {target.lastError}
                      </span>
                    ) : null}
                  </span>
                </label>
              );
            })}
          </fieldset>
          {channels.includes("google-business") && media?.kind === "video" ? (
            <div className="grid max-w-md gap-2">
              <Label htmlFor="google-media">
                Imagem para acompanhar o vídeo no Google Meu Negócio
              </Label>
              <Select name="googleMediaId" required>
                <SelectTrigger id="google-media">
                  <SelectValue placeholder="Escolha uma imagem cadastrada" />
                </SelectTrigger>
                <SelectContent>
                  {post.Media.filter((item) => item.kind === "image").map(
                    (item) => (
                      <SelectItem key={item.id} value={item.id}>
                        {item.title}
                      </SelectItem>
                    )
                  )}
                </SelectContent>
              </Select>
            </div>
          ) : null}
          {selectedTiktok && creator ? (
            <fieldset className="grid gap-3 rounded-xl border p-4">
              <legend className="px-1 text-sm font-semibold">
                TikTok — {creator.creator_nickname}
              </legend>
              <Label htmlFor="social-privacy">Quem pode ver</Label>
              <Select name="privacy" required>
                <SelectTrigger id="social-privacy">
                  <SelectValue placeholder="Escolha a visibilidade" />
                </SelectTrigger>
                <SelectContent>
                  {creator.privacy_level_options.map((value) => (
                    <SelectItem
                      key={value}
                      value={value}
                      disabled={paid && value === "SELF_ONLY"}
                    >
                      {(
                        {
                          PUBLIC_TO_EVERYONE: "Todos",
                          MUTUAL_FOLLOW_FRIENDS: "Amigos",
                          FOLLOWER_OF_CREATOR: "Seguidores",
                          SELF_ONLY: "Somente eu",
                        } as Record<string, string>
                      )[value] || value}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              <label className="flex gap-2 text-sm">
                <input
                  type="checkbox"
                  name="allowComment"
                  disabled={creator.comment_disabled}
                />
                Permitir comentários
              </label>
              {media?.kind === "video" ? (
                <>
                  <label className="flex gap-2 text-sm">
                    <input
                      type="checkbox"
                      name="allowDuet"
                      disabled={creator.duet_disabled}
                    />
                    Permitir Dueto
                  </label>
                  <label className="flex gap-2 text-sm">
                    <input
                      type="checkbox"
                      name="allowStitch"
                      disabled={creator.stitch_disabled}
                    />
                    Permitir Costurar
                  </label>
                  <p className="text-xs text-muted-foreground">
                    Limite desta conta: {creator.max_video_post_duration_sec}{" "}
                    segundos.
                  </p>
                </>
              ) : null}
              <label className="flex gap-2 text-sm">
                <input
                  type="checkbox"
                  name="commercial"
                  checked={commercial}
                  onChange={(event) => {
                    setCommercial(event.target.checked);
                    setPaid(false);
                  }}
                />
                Este conteúdo promove uma marca, produto ou serviço
              </label>
              {commercial ? (
                <>
                  <label className="flex gap-2 text-sm">
                    <input type="checkbox" name="ownBrand" />
                    Minha empresa — será identificado como conteúdo promocional
                  </label>
                  <label className="flex gap-2 text-sm">
                    <input
                      type="checkbox"
                      name="paidPartnership"
                      checked={paid}
                      onChange={(event) => setPaid(event.target.checked)}
                    />
                    Outra marca — será identificado como parceria paga (não
                    permite “Somente eu”)
                  </label>
                </>
              ) : null}
              <label className="flex gap-2 text-sm">
                <input type="checkbox" name="consent" required />
                <span>
                  Ao publicar, concordo com a{" "}
                  <a
                    className="underline"
                    href="https://www.tiktok.com/legal/page/global/music-usage-confirmation/en"
                    target="_blank"
                    rel="noreferrer"
                  >
                    confirmação de uso de música do TikTok
                  </a>
                  {paid ? (
                    <>
                      {" "}
                      e com a{" "}
                      <a
                        className="underline"
                        href="https://www.tiktok.com/legal/page/global/bc-policy/en"
                        target="_blank"
                        rel="noreferrer"
                      >
                        política de conteúdo de marca
                      </a>
                    </>
                  ) : null}
                  .
                </span>
              </label>
              <p className="text-xs text-muted-foreground">
                Apps sem auditoria publicam apenas de forma privada. O domínio
                das mídias precisa estar verificado no TikTok Developers. O
                processamento pode levar alguns minutos.
              </p>
            </fieldset>
          ) : null}
          {selectedYoutube ? (
            <fieldset className="grid gap-3 rounded-xl border p-4">
              <legend className="px-1 text-sm font-semibold">
                YouTube Shorts — {connection.youtubeChannel}
              </legend>
              <p className="text-sm text-muted-foreground">
                Vídeo vertical ou quadrado, até 3 minutos e 100 MB. O YouTube
                determina a classificação como Short.
              </p>
              <Label htmlFor="youtube-privacy">Visibilidade</Label>
              <Select name="youtubePrivacy" defaultValue="private">
                <SelectTrigger id="youtube-privacy">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="private">Privado</SelectItem>
                  <SelectItem value="unlisted">Não listado</SelectItem>
                  <SelectItem value="public">Público</SelectItem>
                </SelectContent>
              </Select>
              <label className="flex gap-2 text-sm">
                <input type="checkbox" name="madeForKids" />
                Este vídeo é conteúdo para crianças
              </label>
            </fieldset>
          ) : null}
          <label className="flex gap-2 text-sm text-muted-foreground">
            <input type="checkbox" name="retryReviewed" />
            Em caso de falha, já conferi a conta e confirmo uma nova tentativa.
            Canais já enviados serão ignorados.
          </label>
          {post.status !== "active" ? (
            <p className="text-sm text-amber-800">
              Ative a publicação na aba Conteúdo para enviar.
            </p>
          ) : null}
          <div className="flex flex-wrap gap-3">
            <Button
              type="submit"
              name="_intent"
              value="publish"
              disabled={post.status !== "active" || !media || !channels.length}
            >
              {busy ? "Aguarde..." : "Publicar nos canais selecionados"}
            </Button>
            <Button
              type="submit"
              name="_intent"
              value="refresh"
              variant="outline"
              formNoValidate
            >
              Consultar resultados
            </Button>
            <Button
              type="submit"
              name="_intent"
              value="release"
              variant="ghost"
              formNoValidate
            >
              Liberar envio interrompido
            </Button>
          </div>
        </fieldset>
        <div role="status" aria-live="polite" className="grid gap-2 text-sm">
          {feedback ? (
            <>
              <p>{feedback.message}</p>
              {feedback.results.map((result) => (
                <p
                  key={result.channel}
                  className={
                    result.state === "failed"
                      ? "text-red-700"
                      : "text-slate-700"
                  }
                >
                  <strong>{SOCIAL_LABELS[result.channel]}:</strong>{" "}
                  {result.message}
                </p>
              ))}
            </>
          ) : null}
        </div>
      </Form>
      <p className="text-xs text-muted-foreground">
        Arquivar ou eliminar este cadastro não remove posts permanentes das
        redes. Remova-os na própria plataforma.
      </p>
    </div>
  );
}
