import { Suspense, useEffect, useRef, useState } from "react";
import { Await, Form, Link, useFetcher, useNavigation } from "@remix-run/react";
import {
  Check,
  CheckCircle2,
  ChevronRight,
  ExternalLink,
  Image as ImageIcon,
  Link2,
  Loader2,
  Play,
  RefreshCw,
  Save,
  Send,
  Settings2,
  Video,
} from "lucide-react";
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
import {
  SOCIAL_CHANNELS,
  SOCIAL_LABELS,
  validateMedia,
  type SocialChannel,
} from "../social-publication.shared";
import { TikTokPublicationConfirmation } from "./tiktok-publication-confirmation";
import {
  tikTokConsentContext,
  tikTokDisclosure,
} from "../tiktok-publication.shared";
import type { SocialOptions } from "../social-publication.shared";
import type { CreatorInfo } from "../social-adapters.server";

export type ComposerPost = {
  id: string;
  status: string;
  title: string;
  caption: string | null;
  Media: Array<{ id: string; title: string; kind: string; mediaUrl: string }>;
  Targets: Array<{
    channel: string;
    status: string;
    lastError: string | null;
    lastPublishedAt: string | Date | null;
    updatedAt: string | Date;
    url: string | null;
  }>;
};
export type ComposerConnections = {
  youtubeChannel?: string;
  tiktok: boolean;
  google: boolean;
  instagram: boolean;
  instagramUsername?: string | null;
  whatsapp: boolean;
  googleLocation: boolean;
  creator: CreatorInfo | null;
  tiktokError?: string;
  tiktokClientKey?: string;
  tiktokEnvironment?: "production" | "sandbox";
  setup: { tiktok: boolean; google: boolean };
};
export type ComposerFeedback = {
  message: string;
  ok?: boolean;
  results: Array<{ channel: SocialChannel; state: string; message: string }>;
};
const stateLabels: Record<string, string> = {
  active: "Publicado",
  processing: "Processando",
  publishing: "Enviando",
  unknown: "Conferir envio",
  failed: "Falhou",
  removal_pending: "Remoção manual pendente",
  removed: "Desativado",
};
const sentStates = ["active", "processing", "publishing", "removal_pending"];

export function PublicationComposer({
  post,
  connections,
  feedback,
}: {
  post: ComposerPost;
  connections: Promise<ComposerConnections>;
  feedback?: ComposerFeedback;
}) {
  const [mediaId, setMediaId] = useState(post.Media[0]?.id || "");
  const [title, setTitle] = useState(post.title),
    [caption, setCaption] = useState(post.caption || "");
  const media = post.Media.find((item) => item.id === mediaId);
  const navigation = useNavigation(),
    busy = navigation.state !== "idle";
  const statusFetcher = useFetcher();
  const submitStatus = useRef<HTMLDivElement>(null);
  const processing = post.Targets.some(
    (target) => target.status === "processing"
  );
  useEffect(() => {
    if (!processing || statusFetcher.state !== "idle" || busy) return;
    const timer = setTimeout(
      () => statusFetcher.submit({ _intent: "refresh" }, { method: "post" }),
      15_000
    );
    return () => clearTimeout(timer);
  }, [processing, statusFetcher, busy]);
  useEffect(() => {
    if (feedback) submitStatus.current?.focus({ preventScroll: true });
  }, [feedback]);
  return (
    <Form method="post" className="space-y-5">
      <header className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-semibold tracking-tight">
            Uma publicação, vários canais
          </h2>
          <p className="mt-1 text-sm text-slate-500">
            Escolha a mídia, ajuste o texto e marque onde quer publicar.
          </p>
        </div>
        <Button
          type="submit"
          name="_intent"
          value="save"
          variant="outline"
          size="sm"
          formNoValidate
          disabled={busy || !title.trim()}
        >
          <Save className="mr-2 size-4" aria-hidden="true" />
          Salvar texto
        </Button>
      </header>
      {feedback ? (
        <div
          ref={submitStatus}
          tabIndex={-1}
          role={feedback.ok === false ? "alert" : "status"}
          className={`rounded-xl border px-4 py-3 text-sm outline-none ${
            feedback.ok === false
              ? "border-amber-200 bg-amber-50 text-amber-900"
              : "border-slate-200 bg-slate-50 text-slate-700"
          }`}
        >
          <p>{feedback.message}</p>
          {feedback.results
            .filter((result) => ["failed", "unknown"].includes(result.state))
            .map((result) => (
              <p key={result.channel} className="mt-1">
                <strong>{SOCIAL_LABELS[result.channel]}:</strong>{" "}
                {result.message}
              </p>
            ))}
        </div>
      ) : null}
      <div className="grid items-start gap-5 lg:grid-cols-[minmax(0,1fr)_340px]">
        <section
          className="min-w-0 space-y-5 rounded-2xl border border-slate-200 bg-white p-4 sm:p-5"
          aria-label="Mídia e texto"
        >
          <div className="flex items-center justify-between gap-3">
            <h3 className="text-sm font-semibold">1. Mídia</h3>
            <Link
              to="../midias"
              className="inline-flex items-center gap-1 text-xs text-slate-500 underline underline-offset-4"
            >
              Gerenciar mídias
              <ChevronRight className="size-3" aria-hidden="true" />
            </Link>
          </div>
          {media ? (
            <div className="relative overflow-hidden rounded-xl bg-slate-950">
              <div className="flex min-h-52 items-center justify-center sm:h-72">
                {media.kind === "video" ? (
                  <video
                    key={media.id}
                    src={media.mediaUrl}
                    controls
                    playsInline
                    preload="metadata"
                    className="max-h-80 w-full object-contain sm:h-72"
                  />
                ) : (
                  <img
                    src={media.mediaUrl}
                    alt={media.title}
                    className="max-h-80 w-full object-contain sm:h-72"
                  />
                )}
              </div>
              <span className="absolute left-3 top-3 inline-flex items-center gap-1.5 rounded-full bg-black/65 px-2.5 py-1 text-xs text-white">
                {media.kind === "video" ? (
                  <Video className="size-3.5" aria-hidden="true" />
                ) : (
                  <ImageIcon className="size-3.5" aria-hidden="true" />
                )}
                {media.kind === "video" ? "Vídeo" : "Imagem"}
              </span>
            </div>
          ) : (
            <div className="grid min-h-52 place-content-center gap-3 rounded-xl border border-dashed bg-slate-50 p-6 text-center">
              <ImageIcon
                className="mx-auto size-8 text-slate-400"
                aria-hidden="true"
              />
              <p className="text-sm text-slate-500">
                Adicione uma imagem ou vídeo para começar.
              </p>
              <Link to="../midias" className="text-sm font-medium underline">
                Adicionar mídia
              </Link>
            </div>
          )}
          <fieldset disabled={busy} className="flex gap-2 overflow-x-auto pb-1">
            <legend className="sr-only">Escolha a mídia da publicação</legend>
            {post.Media.map((item, index) => (
              <label key={item.id} className="relative shrink-0 cursor-pointer">
                <input
                  className="peer sr-only"
                  type="radio"
                  name="mediaId"
                  value={item.id}
                  checked={mediaId === item.id}
                  onChange={() => setMediaId(item.id)}
                  aria-label={`${item.kind === "video" ? "Vídeo" : "Imagem"} ${
                    index + 1
                  }: ${item.title}`}
                />
                <span className="flex size-16 items-center justify-center overflow-hidden rounded-lg border-2 border-transparent bg-slate-100 peer-checked:border-slate-900 peer-focus-visible:ring-2 peer-focus-visible:ring-blue-500 peer-focus-visible:ring-offset-2">
                  {item.kind === "video" ? (
                    <Play
                      className="size-5 text-slate-600"
                      aria-hidden="true"
                    />
                  ) : (
                    <img
                      src={item.mediaUrl}
                      alt=""
                      loading="lazy"
                      className="size-full object-cover"
                    />
                  )}
                </span>
                {item.id === mediaId ? (
                  <Check
                    className="pointer-events-none absolute bottom-1 right-1 size-4 rounded-full bg-slate-950 p-0.5 text-white"
                    aria-hidden="true"
                  />
                ) : null}
              </label>
            ))}
          </fieldset>
          <div className="space-y-4 border-t border-slate-100 pt-5">
            <h3 className="text-sm font-semibold">2. Texto da publicação</h3>
            <div className="space-y-2">
              <Label htmlFor="social-title" className="text-xs text-slate-600">
                Título
              </Label>
              <Input
                id="social-title"
                name="title"
                value={title}
                onChange={(event) => setTitle(event.target.value)}
                disabled={busy}
                required
              />
              <p className="text-xs text-slate-400">
                Usado no YouTube e nas publicações com foto no TikTok.
              </p>
            </div>
            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <Label
                  htmlFor="social-caption"
                  className="text-xs text-slate-600"
                >
                  Legenda
                </Label>
                <span className="text-xs tabular-nums text-slate-400">
                  {caption.length} caracteres
                </span>
              </div>
              <Textarea
                id="social-caption"
                name="caption"
                value={caption}
                onChange={(event) => setCaption(event.target.value)}
                disabled={busy}
                rows={6}
                placeholder="Conte o que você quer compartilhar..."
                className="resize-y"
              />
              <p className="text-xs text-slate-400">
                A mesma legenda será enviada aos canais selecionados.
              </p>
            </div>
          </div>
        </section>
        <Suspense
          fallback={
            <div
              role="status"
              className="rounded-2xl border bg-white p-5 text-sm text-slate-500"
            >
              <Loader2
                className="mr-2 inline size-4 animate-spin"
                aria-hidden="true"
              />
              Verificando os canais...
            </div>
          }
        >
          <Await
            resolve={connections}
            errorElement={
              <div
                role="alert"
                className="rounded-2xl border border-amber-200 bg-amber-50 p-5 text-sm text-amber-900"
              >
                Não foi possível verificar as conexões. Recarregue a página para
                tentar novamente.
              </div>
            }
          >
            {(connection) => (
              <PublishControls
                post={post}
                connection={connection}
                media={media}
                title={title}
                caption={caption}
                busy={busy}
                refreshing={statusFetcher.state !== "idle"}
              />
            )}
          </Await>
        </Suspense>
      </div>
      <nav
        aria-label="Termos e privacidade das publicações"
        className="flex flex-wrap gap-x-5 gap-y-2 border-t border-slate-100 pt-4 text-xs text-slate-500"
      >
        <Link
          to="/terms/publicacoes"
          target="_blank"
          rel="noreferrer"
          className="underline underline-offset-4"
        >
          Termos de uso da central
        </Link>
        <Link
          to="/privacy/publicacoes"
          target="_blank"
          rel="noreferrer"
          className="underline underline-offset-4"
        >
          Privacidade e exclusão de dados
        </Link>
      </nav>
    </Form>
  );
}

function PublishControls({
  post,
  connection,
  media,
  title,
  caption,
  busy,
  refreshing,
}: {
  post: ComposerPost;
  connection: ComposerConnections;
  media?: ComposerPost["Media"][number];
  title: string;
  caption: string;
  busy: boolean;
  refreshing: boolean;
}) {
  const [channels, setChannels] = useState<SocialChannel[]>([]);
  const [privacy, setPrivacy] = useState("");
  const [commercial, setCommercial] = useState(false),
    [ownBrand, setOwnBrand] = useState(false),
    [paid, setPaid] = useState(false);
  const [allowComment, setAllowComment] = useState(false);
  const [allowDuet, setAllowDuet] = useState(false);
  const [allowStitch, setAllowStitch] = useState(false);
  const [confirmedTikTokContext, setConfirmedTikTokContext] = useState("");
  const images = post.Media.filter((item) => item.kind === "image");
  const [googleMedia, setGoogleMedia] = useState(
    images.length === 1 ? images[0].id : ""
  );
  const creator = connection.creator;
  const confirmationOptions: SocialOptions = {
    privacy,
    commercial,
    ownBrand,
    paidPartnership: paid,
    allowComment,
    allowDuet,
    allowStitch,
    consent: false,
    madeForKids: false,
    youtubePrivacy: "private",
  };
  const tikTokContext = tikTokConsentContext({
    environment: connection.tiktokEnvironment,
    clientKey: connection.tiktokClientKey,
    account: creator?.creator_username || creator?.creator_nickname || "",
    media: media?.mediaUrl || "",
    title,
    caption,
    options: confirmationOptions,
  });
  const consent = confirmedTikTokContext === tikTokContext;

  const ready = (channel: SocialChannel) =>
    channel === "whatsapp-status"
      ? connection.whatsapp
      : channel === "instagram-feed"
      ? connection.instagram
      : channel === "tiktok"
      ? Boolean(creator)
      : channel === "google-business"
      ? connection.google && connection.googleLocation
      : Boolean(connection.youtubeChannel);
  const compatible = (channel: SocialChannel) =>
    Boolean(media) &&
    (channel === "youtube-shorts"
      ? media?.kind === "video"
      : channel === "google-business"
      ? media?.kind === "image" || images.length > 0
      : true);
  const canSelect = (channel: SocialChannel) =>
    ready(channel) &&
    compatible(channel) &&
    !sentStates.includes(
      post.Targets.find((target) => target.channel === channel)?.status || ""
    );
  const selected = channels.filter(canSelect);
  const selectedTiktok = selected.includes("tiktok"),
    selectedYoutube = selected.includes("youtube-shorts");
  const needsReview = selected.some((channel) =>
    ["unknown", "failed"].includes(
      post.Targets.find((target) => target.channel === channel)?.status || ""
    )
  );
  const [reviewed, setReviewed] = useState(false);
  const stale = post.Targets.some(
    (target) =>
      target.status === "publishing" &&
      Date.now() - new Date(target.updatedAt).getTime() > 600_000
  );
  const returnTo = encodeURIComponent(
    `/admin/marketing/publicacoes/${post.id}/distribuir`
  );
  const connectHref = (channel: SocialChannel) =>
    channel === "whatsapp-status"
      ? "/admin/whatsapp"
      : channel === "instagram-feed"
      ? "/admin/marketing/integracoes/instagram"
      : channel === "tiktok"
      ? connection.setup.tiktok
        ? `/auth/social/tiktok?returnTo=${returnTo}`
        : "/admin/administracao/settings?context=marketing-social"
      : connection.setup.google &&
        !(
          channel === "google-business" &&
          connection.google &&
          !connection.googleLocation
        )
      ? `/auth/social/google?returnTo=${returnTo}`
      : "/admin/administracao/settings?context=marketing-social";
  let issue = !media
    ? "Adicione uma mídia para começar."
    : !selected.length
    ? "Selecione pelo menos um canal disponível."
    : "";
  for (const channel of selected) {
    try {
      if (media)
        validateMedia(
          channel,
          channel === "google-business" ? "image" : media.kind,
          title,
          caption
        );
    } catch (error) {
      issue =
        error instanceof Error
          ? `${SOCIAL_LABELS[channel]}: ${error.message}`
          : "Revise o conteúdo.";
      break;
    }
  }
  if (selectedTiktok && !privacy)
    issue = "Escolha quem pode ver a publicação no TikTok.";
  else if (selectedTiktok && commercial && !ownBrand && !paid)
    issue = "Informe qual marca está sendo promovida.";
  else if (selectedTiktok && !consent)
    issue = "Confirme os termos do TikTok para publicar.";
  else if (
    selected.includes("google-business") &&
    media?.kind === "video" &&
    !googleMedia
  )
    issue = "Escolha uma imagem para o Google Meu Negócio.";
  else if (needsReview && !reviewed)
    issue = "Confira a publicação anterior e confirme a nova tentativa.";
  return (
    <aside className="min-w-0 space-y-4">
      <input
        type="hidden"
        name="tiktokEnvironment"
        value={connection.tiktokEnvironment || "production"}
      />
      <input
        type="hidden"
        name="tiktokClientKey"
        value={connection.tiktokClientKey || ""}
      />
      <section className="rounded-2xl border border-slate-200 bg-white p-4 sm:p-5">
        <div className="mb-4 flex items-center justify-between gap-2">
          <h3 className="text-sm font-semibold">3. Onde publicar</h3>
          <button
            type="button"
            disabled={busy || !media}
            onClick={() => setChannels(SOCIAL_CHANNELS.filter(canSelect))}
            className="text-xs text-slate-500 underline underline-offset-4 disabled:opacity-50"
          >
            Selecionar disponíveis
          </button>
        </div>
        <fieldset disabled={busy} className="space-y-2">
          <legend className="sr-only">Canais de publicação</legend>
          {SOCIAL_CHANNELS.map((channel) => {
            const target = post.Targets.find(
                (item) => item.channel === channel
              ),
              done = target && sentStates.includes(target.status);
            const available = canSelect(channel),
              checked = selected.includes(channel);
            const subtitle = done
              ? target.channel === "whatsapp-status" &&
                target.status === "active"
                ? "Enviado ao WhatsApp"
                : stateLabels[target.status]
              : !ready(channel)
              ? channel === "tiktok" && connection.tiktokError
                ? connection.tiktokError
                : "Conexão pendente"
              : !compatible(channel)
              ? !media
                ? "Escolha uma mídia"
                : channel === "youtube-shorts"
                ? "Disponível para vídeo"
                : "Adicione uma imagem"
              : channel === "tiktok"
              ? creator?.creator_nickname
              : channel === "youtube-shorts"
              ? connection.youtubeChannel
              : channel === "instagram-feed"
              ? connection.instagramUsername
                ? `@${connection.instagramUsername}`
                : "Imagem no feed · vídeo como Reel"
              : "Pronto para publicar";
            return (
              <div
                key={channel}
                className={`rounded-xl border transition-colors ${
                  checked ? "border-slate-900 bg-slate-50" : "border-slate-100"
                }`}
              >
                <label
                  className={`flex items-center gap-3 p-3 ${
                    available ? "cursor-pointer" : "cursor-default"
                  }`}
                >
                  <input
                    type="checkbox"
                    name="channel"
                    value={channel}
                    checked={checked}
                    disabled={!available}
                    onChange={(event) =>
                      setChannels((current) =>
                        event.target.checked
                          ? [
                              ...current.filter((item) => item !== channel),
                              channel,
                            ]
                          : current.filter((item) => item !== channel)
                      )
                    }
                    className="size-4 shrink-0 accent-slate-900"
                  />
                  <span className="min-w-0 flex-1">
                    <span className="block text-sm font-medium text-slate-800">
                      {SOCIAL_LABELS[channel]}
                    </span>
                    <span
                      className={`mt-0.5 block truncate text-xs ${
                        done && target.status === "active"
                          ? "text-emerald-700"
                          : "text-slate-500"
                      }`}
                    >
                      {subtitle}
                    </span>
                  </span>
                  {target &&
                  ["processing", "publishing"].includes(target.status) ? (
                    <Loader2
                      className="size-4 shrink-0 animate-spin text-slate-400"
                      aria-label="Processando"
                    />
                  ) : done && target.status === "active" ? (
                    <CheckCircle2
                      className="size-4 shrink-0 text-emerald-600"
                      aria-hidden="true"
                    />
                  ) : !ready(channel) ? (
                    <Link2
                      className="size-4 shrink-0 text-slate-400"
                      aria-hidden="true"
                    />
                  ) : null}
                </label>
                {!ready(channel) &&
                !(channel === "tiktok" && connection.tiktokError) ? (
                  <div className="px-3 pb-3 pl-10">
                    <a
                      href={connectHref(channel)}
                      className="text-xs font-medium underline underline-offset-4"
                    >
                      {channel === "google-business" && connection.google
                        ? "Escolher unidade nas configurações"
                        : (channel === "tiktok" && !connection.setup.tiktok) ||
                          ((channel === "google-business" ||
                            channel === "youtube-shorts") &&
                            !connection.setup.google)
                        ? "Configurar conexão"
                        : "Conectar conta"}
                    </a>
                  </div>
                ) : null}
                {target?.lastError ? (
                  <p className="px-3 pb-3 pl-10 text-xs text-amber-800">
                    {target.lastError}
                  </p>
                ) : null}
                {target?.url && target.status === "active" ? (
                  <a
                    href={target.url}
                    target="_blank"
                    rel="noreferrer"
                    className="mb-3 ml-10 inline-flex items-center gap-1 text-xs text-slate-500 underline"
                  >
                    Abrir publicação
                    <ExternalLink className="size-3" aria-hidden="true" />
                  </a>
                ) : null}
              </div>
            );
          })}
        </fieldset>
        {post.Targets.some((target) =>
          ["processing", "publishing"].includes(target.status)
        ) ? (
          <Button
            type="submit"
            name="_intent"
            value="refresh"
            variant="ghost"
            size="sm"
            className="mt-3"
            formNoValidate
            disabled={busy || refreshing}
          >
            <RefreshCw
              className={`mr-2 size-3.5 ${refreshing ? "animate-spin" : ""}`}
              aria-hidden="true"
            />
            {refreshing ? "Consultando..." : "Atualizar resultados"}
          </Button>
        ) : null}
      </section>
      {selected.includes("google-business") && media?.kind === "video" ? (
        <section className="space-y-3 rounded-2xl border bg-white p-4">
          <Label htmlFor="google-media">Imagem para o Google</Label>
          <p className="text-xs text-slate-500">
            O vídeo vai aos outros canais. No Google, publique uma imagem do
            mesmo cadastro.
          </p>
          <Select
            name="googleMediaId"
            value={googleMedia}
            onValueChange={setGoogleMedia}
            required
            disabled={busy}
          >
            <SelectTrigger id="google-media">
              <SelectValue placeholder="Escolha uma imagem" />
            </SelectTrigger>
            <SelectContent>
              {images.map((item) => (
                <SelectItem key={item.id} value={item.id}>
                  {item.title}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </section>
      ) : null}
      {selectedTiktok && creator ? (
        <section className="space-y-3 rounded-2xl border bg-white p-4">
          <h3 className="text-sm font-semibold">
            Opções do TikTok ·{" "}
            {connection.tiktokEnvironment === "sandbox"
              ? "Sandbox"
              : "Produção"}
          </h3>
          <Label htmlFor="social-privacy" className="text-xs text-slate-600">
            Quem pode ver
          </Label>
          <Select
            name="privacy"
            value={privacy}
            onValueChange={setPrivacy}
            required
            disabled={busy}
          >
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
          <fieldset
            disabled={busy}
            className="space-y-2 text-xs text-slate-600"
          >
            <legend className="sr-only">Interações do TikTok</legend>
            <label className="flex gap-2">
              <input
                type="checkbox"
                name="allowComment"
                checked={allowComment}
                onChange={(event) => setAllowComment(event.target.checked)}
                disabled={creator.comment_disabled}
              />
              Permitir comentários
            </label>
            {media?.kind === "video" ? (
              <>
                <label className="flex gap-2">
                  <input
                    type="checkbox"
                    name="allowDuet"
                    checked={allowDuet}
                    onChange={(event) => setAllowDuet(event.target.checked)}
                    disabled={creator.duet_disabled}
                  />
                  Permitir Dueto
                </label>
                <label className="flex gap-2">
                  <input
                    type="checkbox"
                    name="allowStitch"
                    checked={allowStitch}
                    onChange={(event) => setAllowStitch(event.target.checked)}
                    disabled={creator.stitch_disabled}
                  />
                  Permitir Costurar
                </label>
                <p>
                  Até {creator.max_video_post_duration_sec} segundos nesta
                  conta.
                </p>
              </>
            ) : null}
            <label className="flex gap-2 border-t pt-3">
              <input
                type="checkbox"
                name="commercial"
                checked={commercial}
                onChange={(event) => {
                  setCommercial(event.target.checked);
                  setPaid(false);
                  setOwnBrand(false);
                }}
              />
              Promove uma empresa, marca ou produto
            </label>
            {commercial ? (
              <>
                <label className="flex gap-2">
                  <input
                    type="checkbox"
                    name="ownBrand"
                    checked={ownBrand}
                    onChange={(event) => setOwnBrand(event.target.checked)}
                  />
                  Minha empresa · conteúdo promocional
                </label>
                <label className="flex gap-2">
                  <input
                    type="checkbox"
                    name="paidPartnership"
                    checked={paid}
                    disabled={busy || privacy === "SELF_ONLY"}
                    onChange={(event) => {
                      setPaid(event.target.checked);
                      if (event.target.checked && privacy === "SELF_ONLY")
                        setPrivacy("");
                    }}
                  />
                  Outra marca · parceria paga
                </label>
              </>
            ) : null}
            {commercial && privacy === "SELF_ONLY" ? (
              <p>
                Parceria paga exige visibilidade pública ou para amigos. Altere
                quem pode ver para habilitar essa opção.
              </p>
            ) : null}
            {tikTokDisclosure(confirmationOptions, media?.kind || "image") ? (
              <p role="status" className="font-medium">
                {tikTokDisclosure(confirmationOptions, media?.kind || "image")}
              </p>
            ) : null}
          </fieldset>
        </section>
      ) : null}
      {selectedYoutube ? (
        <section className="space-y-3 rounded-2xl border bg-white p-4">
          <h3 className="text-sm font-semibold">Opções do YouTube</h3>
          <p className="text-xs text-slate-500">
            Vídeo vertical ou quadrado, até 3 minutos e 100 MB.
          </p>
          <Label htmlFor="youtube-privacy" className="text-xs text-slate-600">
            Visibilidade
          </Label>
          <Select name="youtubePrivacy" defaultValue="private" disabled={busy}>
            <SelectTrigger id="youtube-privacy">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="private">Privado</SelectItem>
              <SelectItem value="unlisted">Não listado</SelectItem>
              <SelectItem value="public">Público</SelectItem>
            </SelectContent>
          </Select>
          <label className="flex gap-2 text-xs text-slate-600">
            <input type="checkbox" name="madeForKids" disabled={busy} />
            Conteúdo feito para crianças
          </label>
        </section>
      ) : null}
      <section className="space-y-3 rounded-2xl border border-slate-200 bg-slate-50 p-4 sm:p-5">
        {needsReview ? (
          <label className="flex gap-2 text-xs text-amber-900">
            <input
              type="checkbox"
              name="retryReviewed"
              checked={reviewed}
              onChange={(event) => setReviewed(event.target.checked)}
              disabled={busy}
            />
            Conferi as contas e confirmo uma nova tentativa nos canais que
            falharam.
          </label>
        ) : null}
        <div className="flex items-center gap-2 text-sm font-medium">
          <Send className="size-4" aria-hidden="true" />
          {selected.length
            ? `${selected.length} ${
                selected.length === 1
                  ? "canal selecionado"
                  : "canais selecionados"
              }`
            : "Escolha os canais acima"}
        </div>
        {issue ? (
          <p id="publish-hint" className="text-xs text-slate-500">
            {issue}
          </p>
        ) : (
          <p id="publish-hint" className="text-xs text-slate-500">
            Cada canal terá seu próprio resultado. Envios já realizados não
            serão repetidos.
          </p>
        )}
        {selectedTiktok && creator && media ? (
          <TikTokPublicationConfirmation
            creator={creator}
            media={media}
            title={title}
            caption={caption}
            options={confirmationOptions}
            checked={consent}
            onChange={(checked) =>
              setConfirmedTikTokContext(checked ? tikTokContext : "")
            }
            disabled={busy}
            name="consent"
          />
        ) : null}
        {post.status === "draft" ? (
          <input type="hidden" name="activateDraft" value="on" />
        ) : null}
        {post.status === "archived" ? (
          <Link to="../conteudo" className="inline-flex text-sm underline">
            Reativar publicação
          </Link>
        ) : (
          <Button
            type="submit"
            name="_intent"
            value="publish"
            disabled={busy || Boolean(issue)}
            aria-describedby="publish-hint"
          >
            <Send className="mr-2 size-4" aria-hidden="true" />
            {busy
              ? "Enviando..."
              : post.status === "draft"
              ? "Ativar e publicar"
              : "Publicar agora"}
          </Button>
        )}
        {stale ? (
          <details className="border-t pt-3 text-xs text-slate-500">
            <summary className="cursor-pointer font-medium">
              Um envio ficou parado?
            </summary>
            <p className="my-2">
              Confira a conta antes de liberar uma nova tentativa. A publicação
              pode já ter sido recebida.
            </p>
            <label className="flex gap-2">
              <input type="checkbox" name="releaseReviewed" />
              Já conferi a conta
            </label>
            <Button
              type="submit"
              name="_intent"
              value="release"
              variant="outline"
              size="sm"
              className="mt-2"
              formNoValidate
              disabled={busy}
            >
              Liberar nova tentativa
            </Button>
          </details>
        ) : null}
      </section>
      <details className="rounded-xl border border-slate-100 bg-white px-4 py-3 text-xs text-slate-500">
        <summary className="flex cursor-pointer items-center gap-2 font-medium">
          <Settings2 className="size-3.5" aria-hidden="true" />
          Gerenciar conexões
        </summary>
        <div className="mt-3 grid gap-3">
          <a
            href={
              connection.setup.tiktok
                ? `/auth/social/tiktok?returnTo=${returnTo}`
                : "/admin/administracao/settings?context=marketing-social"
            }
            className="underline"
          >
            {connection.tiktok ? "Reconectar TikTok" : "Configurar TikTok"}
          </a>
          <a
            href={
              connection.setup.google
                ? `/auth/social/google?returnTo=${returnTo}`
                : "/admin/administracao/settings?context=marketing-social"
            }
            className="underline"
          >
            {connection.google
              ? "Reconectar Google / YouTube"
              : "Configurar Google / YouTube"}
          </a>
          <Link to="/admin/marketing/integracoes/instagram" className="underline">
            Gerenciar Instagram
          </Link>
          <Link to="/admin/whatsapp" className="underline">
            Gerenciar WhatsApp
          </Link>
          <Link
            to="/admin/administracao/settings?context=marketing-social"
            className="underline"
          >
            Configurações de integração
          </Link>
          <p>
            Arquivar este cadastro não apaga publicações permanentes das redes.
          </p>
        </div>
      </details>
    </aside>
  );
}
