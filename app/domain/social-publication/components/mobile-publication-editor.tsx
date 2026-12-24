import { Suspense, useEffect, useRef, useState } from "react";
import {
  Await,
  Link,
  useFetcher,
  useLocation,
  useNavigate,
} from "@remix-run/react";
import {
  Camera,
  Check,
  Instagram,
  Type,
  X,
  Loader2,
  Images,
  RefreshCw,
} from "lucide-react";
import {
  Dialog,
  DialogContent,
  DialogTitle,
  DialogDescription,
} from "~/components/ui/dialog";
import { Input } from "~/components/ui/input";
import { Textarea } from "~/components/ui/textarea";
import {
  getUnsupportedMediaUploadMessage,
  MEDIA_UPLOAD_MAX_BYTES,
} from "~/domain/media/media.shared";
import {
  SOCIAL_CHANNELS,
  SOCIAL_LABELS,
  isSocialChannel,
  type SocialChannel,
  type SocialOptions,
} from "../social-publication.shared";
import {
  MOBILE_SOCIAL_OPTIONS,
  MOBILE_TARGET_LABELS,
  mobileTargetLocked,
  mobileConnectionIssue,
  mobileMediaIssue,
  mobileOptionsIssue,
  type MobileSetup,
} from "../mobile-publication.shared";
import { tikTokConsentContext } from "../tiktok-publication.shared";
import { TikTokPublicationConfirmation } from "./tiktok-publication-confirmation";
import { MobilePublicationOptions } from "./mobile-publication-options";
import type {
  ComposerPost,
  ComposerConnections,
  ComposerFeedback,
} from "./publication-composer";

const logoPaths: Partial<Record<SocialChannel, string>> = {
  "whatsapp-status":
    "M20.5 3.5A11.8 11.8 0 0 0 1.9 17.7L.3 23.7l6.1-1.6A11.8 11.8 0 0 0 20.5 3.5ZM12 21a9.8 9.8 0 0 1-5-1.4l-.4-.2-3.6 1 1-3.5-.3-.4A9.8 9.8 0 1 1 12 21Zm5.4-7.3c-.3-.1-1.7-.8-1.9-.9-.3-.1-.5-.1-.7.2-.2.3-.7.9-.9 1-.1.2-.3.2-.6.1-1.7-.8-2.8-1.5-3.9-3.4-.3-.5.3-.4.8-1.4.1-.2 0-.4 0-.5l-.9-2.1c-.2-.6-.5-.5-.7-.5h-.6c-.2 0-.5.1-.7.3-.2.3-1 1-1 2.4s1.1 2.7 1.2 2.9c.2.2 2.1 3.2 5.1 4.5 1.9.8 2.6.9 3.5.8.6-.1 1.7-.7 1.9-1.3.3-.7.3-1.2.2-1.3-.1-.2-.3-.2-.6-.3Z",
  tiktok:
    "M16 1h-4v15a3 3 0 1 1-3-3V9a7 7 0 1 0 7 7V8a10 10 0 0 0 6 2V6a6 6 0 0 1-6-5Z",
  "youtube-shorts":
    "M23 7s-.2-1.7-.9-2.4c-.9-.9-1.9-.9-2.4-1C16.3 3.3 12 3.3 12 3.3s-4.3 0-7.7.3c-.5.1-1.5.1-2.4 1C1.2 5.3 1 7 1 7s-.3 2-.3 4v2c0 2 .3 4 .3 4s.2 1.7.9 2.4c.9.9 2.1.9 2.6 1 1.9.2 7.5.3 7.5.3s4.3 0 7.7-.3c.5-.1 1.5-.1 2.4-1 .7-.7.9-2.4.9-2.4s.3-2 .3-4v-2c0-2-.3-4-.3-4ZM9.7 15.5v-7l6.7 3.5-6.7 3.5Z",
};
const marks: Record<SocialChannel, string> = {
  "whatsapp-status": "WhatsApp",
  "instagram-feed": "",
  tiktok: "♪",
  "google-business": "G",
  "youtube-shorts": "▶",
};
function ChannelLogo({ channel }: { channel: SocialChannel }) {
  return channel === "instagram-feed" ? (
    <Instagram size={23} aria-hidden="true" />
  ) : (
    <span aria-hidden="true">
      {logoPaths[channel] ? (
        <svg viewBox="0 0 24 24" width="23" height="23" fill="currentColor">
          <path d={logoPaths[channel]} />
        </svg>
      ) : (
        marks[channel]
      )}
    </span>
  );
}

export function MobilePublicationScreen({
  post,
  connections,
  connectionNotice,
}: {
  post?: ComposerPost;
  connections: Promise<ComposerConnections>;
  connectionNotice?: string | null;
}) {
  return (
    <Suspense
      fallback={
        <div className="fixed inset-0 z-40 flex h-[100dvh] items-center justify-center bg-black text-white">
          <p role="status" className="flex items-center gap-3">
            <Loader2 className="animate-spin" size={20} />
            Verificando os canais…
          </p>
        </div>
      }
    >
      <Await
        resolve={connections}
        errorElement={
          <div className="fixed inset-0 z-40 flex h-[100dvh] flex-col items-center justify-center gap-5 bg-black p-6 text-white">
            <p role="alert">Não foi possível verificar os canais.</p>
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="min-h-[48px] rounded-full border px-5 py-3"
            >
              Tentar novamente
            </button>
            <Link to="/admin/mobile/publicacoes">Voltar às publicações</Link>
          </div>
        }
      >
        {(connection) => (
          <MobilePublicationEditor
            post={post}
            connection={connection}
            connectionNotice={connectionNotice}
          />
        )}
      </Await>
    </Suspense>
  );
}

type EditorFeedback = Partial<ComposerFeedback> & { postId?: string };
type EditorDialog = SocialChannel | "text" | "publish" | "media" | null;
const buttonClass =
  "min-h-[48px] rounded-full px-5 py-3 text-sm font-semibold disabled:opacity-40";

export function MobilePublicationEditor({
  post,
  connection,
  connectionNotice,
}: {
  post?: ComposerPost;
  connection: ComposerConnections;
  connectionNotice?: string | null;
}) {
  const fetcher = useFetcher<EditorFeedback>();
  const refresh = useFetcher<ComposerFeedback>();
  const navigate = useNavigate();
  const location = useLocation();
  const setup = (location.state as { mobileSetup?: MobileSetup } | null)
    ?.mobileSetup;
  const picker = useRef<HTMLInputElement>(null);
  const [file, setFile] = useState<File | null>(null);
  const [preview, setPreview] = useState("");
  const [mediaId, setMediaId] = useState(post?.Media[0]?.id || "");
  const media = post?.Media.find((item) => item.id === mediaId);
  const [title, setTitle] = useState(post?.title || "");
  const [caption, setCaption] = useState(post?.caption || "");
  const [dialog, setDialog] = useState<EditorDialog>(null);
  const [selected, setSelected] = useState<SocialChannel[]>(
    setup?.channels?.filter(isSocialChannel) || []
  );
  const [options, setOptions] = useState<SocialOptions>({
    ...MOBILE_SOCIAL_OPTIONS,
    ...setup?.options,
  });
  const [confirmedTikTokContext, setConfirmedTikTokContext] = useState("");
  const [reviewed, setReviewed] = useState(false);
  const [releaseReviewed, setReleaseReviewed] = useState(false);
  const [metadata, setMetadata] = useState<{
    width: number;
    height: number;
    duration?: number;
  } | null>(null);
  const [mediaError, setMediaError] = useState("");
  const busy = fetcher.state !== "idle";
  const kind =
    media?.kind || (file?.type.startsWith("video/") ? "video" : "image");
  const source = media?.mediaUrl || preview;
  const target = (channel: SocialChannel) =>
    post?.Targets.find((item) => item.channel === channel);
  const selectedChannels = selected.filter(
    (channel) => !mobileTargetLocked(target(channel)?.status)
  );
  const selectedTikTok = selectedChannels.includes("tiktok");
  const tikTokContext = tikTokConsentContext({
    environment: connection.tiktokEnvironment,
    clientKey: connection.tiktokClientKey,
    account:
      connection.creator?.creator_username ||
      connection.creator?.creator_nickname ||
      "",
    media: source,
    title,
    caption,
    options,
  });
  const tikTokConfirmed = confirmedTikTokContext === tikTokContext;
  const processing = post?.Targets.some((item) => item.status === "processing");
  const stale = post?.Targets.some(
    (item) =>
      item.status === "publishing" &&
      Date.now() - new Date(item.updatedAt).getTime() > 600_000
  );
  const needsReview = selectedChannels.some((channel) =>
    ["unknown", "failed"].includes(target(channel)?.status || "")
  );
  const actionUrl = post
    ? `/admin/mobile/publicacoes/${post.id}`
    : "/admin/mobile/publicacoes/nova";

  useEffect(() => {
    if (!file) {
      setPreview("");
      return;
    }
    const url = URL.createObjectURL(file);
    setPreview(url);
    return () => URL.revokeObjectURL(url);
  }, [file]);
  useEffect(() => {
    if (fetcher.data?.postId)
      navigate(`/admin/mobile/publicacoes/${fetcher.data.postId}`, {
        replace: true,
        state: { mobileSetup: { channels: selected, options } },
      });
  }, [fetcher.data, navigate, selected, options]);
  useEffect(() => {
    if (!processing || busy || refresh.state !== "idle") return;
    const timer = setTimeout(
      () =>
        refresh.submit(
          { _intent: "refresh" },
          { method: "post", action: actionUrl }
        ),
      15_000
    );
    return () => clearTimeout(timer);
  }, [processing, busy, refresh, actionUrl]);

  function issue(channel: SocialChannel) {
    if (!source) return "Adicione uma foto ou vídeo.";
    if (mediaError) return mediaError;
    if (file) {
      if (file.size > MEDIA_UPLOAD_MAX_BYTES) return "O arquivo excede 100 MB.";
      const unsupported = getUnsupportedMediaUploadMessage(
        file,
        kind === "video" ? "video" : "image"
      );
      if (unsupported) return unsupported;
    }
    return (
      mobileMediaIssue(channel, kind, title, caption, metadata, connection) ||
      mobileConnectionIssue(channel, connection)
    );
  }
  function channelIssue(channel: SocialChannel) {
    return (
      issue(channel) ||
      mobileOptionsIssue(channel, options, connection, {
        requireConsent: false,
      })
    );
  }
  function setupComplete(channel: SocialChannel) {
    return (
      !channelIssue(channel) &&
      Boolean(metadata) &&
      !mobileTargetLocked(target(channel)?.status) &&
      post?.status !== "archived"
    );
  }
  function textForm() {
    const form = new FormData();
    form.set("title", title);
    form.set("caption", caption);
    return form;
  }
  function saveDraft() {
    if (!file || busy) return;
    if (!title.trim()) {
      setDialog("text");
      return;
    }
    const form = textForm();
    form.set("media", file);
    fetcher.submit(form, {
      method: "post",
      encType: "multipart/form-data",
      action: actionUrl,
    });
  }
  function saveText() {
    if (!title.trim()) return;
    if (post) {
      const form = textForm();
      form.set("_intent", "save");
      fetcher.submit(form, { method: "post", action: actionUrl });
    }
    setDialog(null);
  }
  function publish() {
    if (!post || busy || !selectedChannels.length || publishIssue) return;
    const form = textForm();
    form.set("_intent", "publish");
    form.set("tiktokEnvironment", connection.tiktokEnvironment || "production");
    form.set("tiktokClientKey", connection.tiktokClientKey || "");
    form.set("mediaId", mediaId);
    if (post.status === "draft") form.set("activateDraft", "on");
    selectedChannels.forEach((channel) => form.append("channel", channel));
    for (const [key, value] of Object.entries(options))
      form.set(key, typeof value === "boolean" ? (value ? "on" : "") : value);
    if (selectedTikTok) form.set("consent", tikTokConfirmed ? "on" : "");
    if (reviewed) form.set("retryReviewed", "on");
    fetcher.submit(form, { method: "post", action: actionUrl });
  }
  const selectedIssue = selectedChannels
    .map((channel) => {
      const message = channelIssue(channel);
      return message ? `${SOCIAL_LABELS[channel]}: ${message}` : null;
    })
    .find(Boolean);
  const publishIssue =
    post?.status === "archived"
      ? "Esta publicação está arquivada."
      : !metadata
      ? "Aguarde a leitura da mídia."
      : !title.trim()
      ? "Escreva um título no botão Aa."
      : !selectedChannels.length
      ? "Toque nos canais ao lado da mídia para escolher onde publicar."
      : selectedIssue ||
        (selectedTikTok && !tikTokConfirmed
          ? "Confira e aceite os termos do TikTok abaixo antes de publicar."
          : null) ||
        (needsReview && !reviewed
          ? "Confira a conta e confirme a nova tentativa."
          : null);
  const activeDialogChannel = dialog && isSocialChannel(dialog) ? dialog : null;
  const currentTarget = activeDialogChannel
    ? target(activeDialogChannel)
    : undefined;
  const locked = mobileTargetLocked(currentTarget?.status);
  const returnTo = encodeURIComponent(
    post
      ? `/admin/mobile/publicacoes/${post.id}`
      : "/admin/mobile/publicacoes/nova"
  );
  function connectionLink(channel: SocialChannel) {
    if (channel === "tiktok" && connection.setup.tiktok)
      return `/auth/social/tiktok?returnTo=${returnTo}`;
    if (
      (channel === "google-business" || channel === "youtube-shorts") &&
      connection.setup.google &&
      !(
        channel === "google-business" &&
        connection.google &&
        !connection.googleLocation
      )
    )
      return `/auth/social/google?returnTo=${returnTo}`;
    return null;
  }
  const feedback = fetcher.data?.message || refresh.data?.message;

  return (
    <div className="fixed inset-0 z-40 flex h-[100dvh] flex-col bg-black text-white">
      <header className="absolute inset-x-0 top-0 z-10 flex items-center justify-between bg-gradient-to-b from-black/80 to-transparent p-4 pt-[max(1rem,env(safe-area-inset-top))]">
        <Link
          to="/admin/mobile/publicacoes"
          aria-label="Fechar editor"
          className="flex h-12 w-12 shrink-0 items-center justify-center rounded-full bg-black/50 p-3"
        >
          <X />
        </Link>
        <h1 className="text-sm font-semibold">
          {post ? "Publicação" : "Nova publicação"}
        </h1>
        <button
          type="button"
          disabled={busy}
          onClick={() => (post ? setDialog("media") : picker.current?.click())}
          className={`${buttonClass} bg-black/50`}
        >
          {post ? "Mídias" : "Trocar"}
        </button>
      </header>
      {!post ? (
        <input
          ref={picker}
          type="file"
          accept="image/*,video/*"
          className="sr-only"
          aria-label="Selecionar foto ou vídeo"
          disabled={busy}
          onChange={(event) => {
            const next = event.target.files?.[0];
            if (next) {
              setMetadata(null);
              setMediaError("");
              setFile(next);
            }
            event.target.value = "";
          }}
        />
      ) : null}
      <div className="flex min-h-0 flex-1 items-center justify-center">
        {!source ? (
          <button
            type="button"
            disabled={Boolean(post)}
            onClick={() => picker.current?.click()}
            className="flex flex-col items-center gap-4 rounded-3xl border border-dashed border-white/40 px-12 py-16"
          >
            <Camera size={36} />
            <span>
              {post ? "Esta publicação não tem mídia" : "Adicionar mídia"}
            </span>
            <span className="text-xs text-white/60">
              Foto ou vídeo · até 100 MB
            </span>
          </button>
        ) : kind === "video" ? (
          <video
            key={source}
            src={source}
            controls
            playsInline
            className="h-full w-full object-contain"
            onLoadedMetadata={(event) => {
              const video = event.currentTarget;
              setMetadata({
                width: video.videoWidth,
                height: video.videoHeight,
                duration: video.duration,
              });
            }}
            onError={() =>
              setMediaError(
                "Não foi possível ler este vídeo. Tente outro arquivo."
              )
            }
          />
        ) : (
          <img
            key={source}
            src={source}
            alt="Prévia da publicação"
            className="h-full w-full object-contain"
            onLoad={(event) =>
              setMetadata({
                width: event.currentTarget.naturalWidth,
                height: event.currentTarget.naturalHeight,
              })
            }
            onError={() =>
              setMediaError(
                "Não foi possível ler esta imagem. Tente outro arquivo."
              )
            }
          />
        )}
      </div>
      {source ? (
        <aside
          className="absolute right-3 top-24 flex max-h-[calc(100dvh-270px)] flex-col gap-3 overflow-y-auto pb-2 pl-1 pr-2"
          aria-label="Ferramentas e canais"
        >
          <button
            type="button"
            disabled={busy}
            onClick={() => setDialog("text")}
            aria-label="Editar título e legenda"
            className="flex h-12 w-12 shrink-0 items-center justify-center rounded-full border border-white/50 bg-black/70 p-3"
          >
            <Type />
          </button>
          {SOCIAL_CHANNELS.map((channel) => {
            const error = issue(channel),
              optionIssue = mobileOptionsIssue(channel, options, connection, {
                requireConsent: false,
              });
            const status = target(channel)?.status;
            const done = status === "active",
              sending = status === "processing" || status === "publishing";
            const checked =
              selected.includes(channel) && !mobileTargetLocked(status);
            const checking = !metadata && !mediaError;
            const label = done
              ? "Publicado"
              : sending
              ? "Processando"
              : status === "unknown"
              ? "Conferir envio"
              : status === "failed"
              ? "Falhou"
              : error
              ? error
              : optionIssue
              ? "Preencher opções"
              : checked
              ? "Selecionado"
              : "Disponível";
            return (
              <button
                key={channel}
                type="button"
                disabled={busy}
                onClick={() => setDialog(channel)}
                aria-label={`${SOCIAL_LABELS[channel]}: ${label}`}
                aria-pressed={checked}
                className={`relative flex h-12 w-12 shrink-0 items-center justify-center rounded-full border-2 bg-black/75 p-3 text-xl font-bold ${
                  checking || sending
                    ? "motion-safe:animate-pulse border-amber-300"
                    : done || checked
                    ? "border-emerald-400"
                    : status === "failed" || status === "unknown" || error
                    ? "border-red-500"
                    : optionIssue
                    ? "border-amber-300"
                    : "border-emerald-400"
                }`}
              >
                <ChannelLogo channel={channel} />
                {done || checked ? (
                  <Check
                    size={15}
                    className="absolute -bottom-1 -right-1 rounded-full bg-emerald-500 text-black"
                  />
                ) : sending ? (
                  <Loader2
                    size={15}
                    className="absolute -bottom-1 -right-1 animate-spin rounded-full bg-black"
                  />
                ) : null}
              </button>
            );
          })}
        </aside>
      ) : null}
      <footer className="min-h-[144px] shrink-0 space-y-4 bg-black px-5 pb-[max(1.5rem,env(safe-area-inset-bottom))] pt-6">
        <p className="text-xs text-white/70" aria-live="polite">
          {mediaError ||
            (busy
              ? "Aguarde…"
              : source
              ? `${
                  selectedChannels.length
                    ? `${selectedChannels.length} ${
                        selectedChannels.length === 1
                          ? "canal selecionado"
                          : "canais selecionados"
                      }. `
                    : ""
                }Toque nos canais para preparar a publicação.`
              : "Comece escolhendo uma mídia da galeria.")}
        </p>
        {feedback ? (
          <p
            role="status"
            className={`text-sm ${
              fetcher.data?.ok === false ? "text-red-300" : "text-white/80"
            }`}
          >
            {feedback}
          </p>
        ) : null}
        {connectionNotice === "connected" ? (
          <p role="status" className="text-xs text-emerald-300">
            Conta conectada.
          </p>
        ) : connectionNotice === "denied" ? (
          <p role="status" className="text-xs text-amber-300">
            Conexão cancelada.
          </p>
        ) : null}
        <div className="flex items-center justify-between gap-3">
          <button
            type="button"
            disabled={busy}
            onClick={() => setDialog("text")}
            className="min-h-[48px] max-w-[55%] truncate rounded-full px-4 py-3 text-sm"
          >
            {title || "Aa · Título e legenda"}
          </button>
          <button
            type="button"
            onClick={() => (post ? setDialog("publish") : saveDraft())}
            disabled={
              !source ||
              !metadata ||
              Boolean(mediaError) ||
              busy ||
              Boolean(
                file &&
                  (file.size > MEDIA_UPLOAD_MAX_BYTES ||
                    getUnsupportedMediaUploadMessage(
                      file,
                      kind === "video" ? "video" : "image"
                    ))
              )
            }
            className={`${buttonClass} bg-white text-black`}
          >
            {busy
              ? post
                ? "Enviando…"
                : "Salvando…"
              : post
              ? "Publicar"
              : "Continuar"}
          </button>
        </div>
      </footer>
      <Dialog
        open={dialog !== null}
        onOpenChange={(open) => {
          if (!open && !busy) setDialog(null);
        }}
      >
        <DialogContent
          className="max-h-[85dvh] w-[calc(100%-2rem)] overflow-y-auto rounded-2xl text-slate-900"
          onEscapeKeyDown={(event) => {
            if (busy) event.preventDefault();
          }}
          onPointerDownOutside={(event) => {
            if (busy) event.preventDefault();
          }}
        >
          <DialogTitle>
            {dialog === "text"
              ? "Título e legenda"
              : dialog === "publish"
              ? "Publicar nos canais"
              : dialog === "media"
              ? "Mídias da publicação"
              : activeDialogChannel
              ? SOCIAL_LABELS[activeDialogChannel]
              : "Canal"}
          </DialogTitle>
          {(activeDialogChannel === "tiktok" ||
            (dialog === "publish" && selectedTikTok)) && (
            <p className="text-sm font-semibold">
              TikTok ·{" "}
              {connection.tiktokEnvironment === "sandbox"
                ? "Sandbox"
                : "Produção"}
            </p>
          )}
          <DialogDescription>
            {dialog === "text"
              ? "Escreva uma vez. Este texto será a base para todos os canais."
              : dialog === "publish"
              ? "Confira os canais escolhidos. Cada canal terá seu próprio resultado."
              : dialog === "media"
              ? "Escolha a mídia que será enviada."
              : "Prepare este canal sem sair do editor. O envio acontece ao tocar em Publicar."}
          </DialogDescription>
          {dialog === "text" ? (
            <div className="space-y-4">
              <label className="grid gap-2 text-sm" htmlFor="mobile-title">
                Título
                <Input
                  id="mobile-title"
                  value={title}
                  disabled={busy}
                  onChange={(event) => setTitle(event.target.value)}
                  placeholder="Dê um nome à publicação"
                />
              </label>
              <label className="grid gap-2 text-sm" htmlFor="mobile-caption">
                Legenda
                <Textarea
                  id="mobile-caption"
                  rows={6}
                  value={caption}
                  disabled={busy}
                  onChange={(event) => setCaption(event.target.value)}
                  placeholder="Conte a novidade…"
                />
              </label>
              <p className="text-xs text-slate-500">
                {title.length} caracteres no título · {caption.length} na
                legenda
              </p>
              <button
                type="button"
                disabled={busy || !title.trim()}
                onClick={saveText}
                className={`${buttonClass} bg-slate-900 text-white`}
              >
                Pronto
              </button>
            </div>
          ) : null}
          {dialog === "media" ? (
            <div className="grid gap-3">
              {post?.Media.map((item) => (
                <button
                  type="button"
                  key={item.id}
                  disabled={busy}
                  onClick={() => {
                    setMediaId(item.id);
                    setMetadata(null);
                    setMediaError("");
                    setDialog(null);
                  }}
                  className="flex min-h-[48px] items-center gap-3 rounded-xl border px-4 py-3 text-left text-sm"
                >
                  <Images size={20} />
                  <span className="flex-1">{item.title}</span>
                  {item.id === mediaId ? <Check size={18} /> : null}
                </button>
              ))}
            </div>
          ) : null}
          {activeDialogChannel ? (
            <div className="space-y-4">
              {currentTarget && MOBILE_TARGET_LABELS[currentTarget.status] ? (
                <p role="status" className="font-medium">
                  {currentTarget.status === "active" &&
                  activeDialogChannel === "whatsapp-status"
                    ? "Enviado ao WhatsApp"
                    : MOBILE_TARGET_LABELS[currentTarget.status]}
                </p>
              ) : null}
              {currentTarget?.lastError ? (
                <p className="text-sm text-red-700">
                  {currentTarget.lastError}
                </p>
              ) : null}
              {issue(activeDialogChannel) ? (
                <p role="status" className="text-sm text-red-700">
                  {issue(activeDialogChannel)}
                </p>
              ) : null}
              {!locked &&
              !mobileConnectionIssue(activeDialogChannel, connection) ? (
                <MobilePublicationOptions
                  channel={activeDialogChannel}
                  connection={connection}
                  kind={kind}
                  options={options}
                  onChange={setOptions}
                  disabled={busy}
                />
              ) : null}
              {mobileConnectionIssue(activeDialogChannel, connection) ? (
                activeDialogChannel === "tiktok" &&
                connection.tiktok &&
                connection.tiktokError ? null : connectionLink(
                    activeDialogChannel
                  ) ? (
                  !post ? (
                    <button
                      type="button"
                      disabled={
                        busy || !file || !metadata || Boolean(mediaError)
                      }
                      onClick={saveDraft}
                      className="min-h-[48px] text-sm underline"
                    >
                      Salvar mídia para conectar a conta
                    </button>
                  ) : (
                    <a
                      className="inline-flex min-h-[48px] items-center text-sm underline"
                      href={connectionLink(activeDialogChannel)!}
                    >
                      Conectar conta
                    </a>
                  )
                ) : (
                  <p className="text-sm text-slate-500">
                    A conexão deste canal precisa ser configurada na área de
                    integrações pela administração.
                  </p>
                )
              ) : null}
              {metadata ? (
                <p className="text-xs text-slate-500">
                  {metadata.width} × {metadata.height}
                  {metadata.duration
                    ? ` · ${Math.round(metadata.duration)} segundos`
                    : ""}
                </p>
              ) : null}
              {!locked &&
              mobileOptionsIssue(activeDialogChannel, options, connection, {
                requireConsent: false,
              }) ? (
                <p role="status" className="text-sm text-amber-800">
                  {mobileOptionsIssue(
                    activeDialogChannel,
                    options,
                    connection,
                    { requireConsent: false }
                  )}
                </p>
              ) : null}
              {!locked ? (
                <button
                  type="button"
                  disabled={
                    busy ||
                    (!selected.includes(activeDialogChannel) &&
                      !setupComplete(activeDialogChannel))
                  }
                  onClick={() => {
                    setSelected((current) =>
                      current.includes(activeDialogChannel)
                        ? current.filter((item) => item !== activeDialogChannel)
                        : [...current, activeDialogChannel]
                    );
                    setDialog(null);
                  }}
                  className={`${buttonClass} bg-slate-900 text-white`}
                >
                  {selected.includes(activeDialogChannel)
                    ? "Remover dos selecionados"
                    : "Usar este canal"}
                </button>
              ) : null}
              <button
                type="button"
                disabled={busy}
                onClick={() => setDialog("text")}
                className="block min-h-[48px] text-sm underline"
              >
                Editar título e legenda
              </button>
              {currentTarget?.url ? (
                <a
                  className="block min-h-[48px] py-3 text-sm underline"
                  href={currentTarget.url}
                  target="_blank"
                  rel="noreferrer"
                >
                  Abrir publicação
                </a>
              ) : null}
            </div>
          ) : null}
          {dialog === "publish" ? (
            <div className="space-y-4">
              <div className="space-y-2">
                {SOCIAL_CHANNELS.map((channel) => {
                  const result = target(channel);
                  const chosen = selectedChannels.includes(channel);
                  if (!chosen && !MOBILE_TARGET_LABELS[result?.status || ""])
                    return null;
                  return (
                    <button
                      type="button"
                      key={channel}
                      disabled={busy}
                      onClick={() => setDialog(channel)}
                      className="flex min-h-[48px] w-full items-center gap-3 rounded-xl border px-3 py-3 text-left"
                    >
                      <ChannelLogo channel={channel} />
                      <span className="min-w-0 flex-1 text-sm">
                        <span className="block font-medium">
                          {SOCIAL_LABELS[channel]}
                        </span>
                        <span className="block text-xs text-slate-500">
                          {MOBILE_TARGET_LABELS[result?.status || ""] ||
                            "Selecionado"}
                        </span>
                        {result?.lastError ? (
                          <span className="block text-xs text-red-700">
                            {result.lastError}
                          </span>
                        ) : null}
                      </span>
                      {chosen ? <Check size={18} /> : null}
                    </button>
                  );
                })}
              </div>
              {needsReview ? (
                <label className="flex items-start gap-3 text-sm">
                  <input
                    type="checkbox"
                    checked={reviewed}
                    onChange={(event) => setReviewed(event.target.checked)}
                    disabled={busy}
                  />
                  Conferi a conta e confirmo uma nova tentativa nos canais que
                  falharam.
                </label>
              ) : null}
              {fetcher.data?.results?.map((result) => (
                <p key={result.channel} role="status" className="text-sm">
                  <strong>{SOCIAL_LABELS[result.channel]}:</strong>{" "}
                  {result.message}
                </p>
              ))}
              {feedback ? (
                <p
                  role="status"
                  className={`text-sm ${
                    fetcher.data?.ok === false
                      ? "text-red-700"
                      : "text-slate-600"
                  }`}
                >
                  {feedback}
                </p>
              ) : null}
              {publishIssue ? (
                <p id="mobile-publish-hint" className="text-sm text-slate-500">
                  {publishIssue}
                </p>
              ) : null}
              {selectedTikTok && connection.creator && source ? (
                <TikTokPublicationConfirmation
                  creator={connection.creator}
                  media={{ kind, mediaUrl: source }}
                  title={title}
                  caption={caption}
                  options={options}
                  checked={tikTokConfirmed}
                  onChange={(checked) =>
                    setConfirmedTikTokContext(checked ? tikTokContext : "")
                  }
                  disabled={busy}
                />
              ) : null}
              <button
                type="button"
                onClick={publish}
                disabled={busy || Boolean(publishIssue)}
                aria-describedby={
                  publishIssue ? "mobile-publish-hint" : undefined
                }
                className={`${buttonClass} bg-slate-900 text-white`}
              >
                {busy
                  ? "Enviando…"
                  : `Publicar em ${selectedChannels.length} ${
                      selectedChannels.length === 1 ? "canal" : "canais"
                    }`}
              </button>
              <button
                type="button"
                disabled={busy || refresh.state !== "idle"}
                onClick={() =>
                  refresh.submit(
                    { _intent: "refresh" },
                    { method: "post", action: actionUrl }
                  )
                }
                className="flex min-h-[48px] items-center gap-2 text-sm underline"
              >
                <RefreshCw
                  size={16}
                  className={refresh.state !== "idle" ? "animate-spin" : ""}
                />
                Atualizar resultados
              </button>
              {stale ? (
                <div className="space-y-3 border-t pt-3">
                  <p className="text-xs text-slate-500">
                    Um envio está parado há mais de dez minutos. Confira a conta
                    antes de liberar uma nova tentativa.
                  </p>
                  <label className="flex gap-3 text-sm">
                    <input
                      type="checkbox"
                      checked={releaseReviewed}
                      onChange={(event) =>
                        setReleaseReviewed(event.target.checked)
                      }
                    />
                    Já conferi a conta
                  </label>
                  <button
                    type="button"
                    disabled={busy || !releaseReviewed}
                    onClick={() =>
                      fetcher.submit(
                        { _intent: "release", releaseReviewed: "on" },
                        { method: "post", action: actionUrl }
                      )
                    }
                    className="min-h-[48px] text-sm underline"
                  >
                    Liberar nova tentativa
                  </button>
                </div>
              ) : null}
              <Link
                to="/admin/mobile/publicacoes"
                className="inline-flex min-h-[48px] items-center text-sm underline"
              >
                Voltar às publicações
              </Link>
            </div>
          ) : null}
          <nav
            className="flex flex-wrap gap-x-4 gap-y-2 border-t pt-3 text-xs text-slate-500"
            aria-label="Termos e privacidade"
          >
            <Link
              to="/terms/publicacoes"
              target="_blank"
              rel="noreferrer"
              className="underline"
            >
              Termos de uso
            </Link>
            <Link
              to="/privacy/publicacoes"
              target="_blank"
              rel="noreferrer"
              className="underline"
            >
              Privacidade
            </Link>
          </nav>
        </DialogContent>
      </Dialog>
    </div>
  );
}
