import { Fragment, Suspense } from "react";
import { defer } from "@remix-run/node";
import { Await, Link, useLoaderData } from "@remix-run/react";
import {
  Archive,
  CheckCircle2,
  FilePenLine,
  Instagram,
  MapPin,
  MessageCircle,
  Music2,
  Plus,
  UtensilsCrossed,
  Youtube,
  type LucideIcon,
} from "lucide-react";
import { Separator } from "~/components/ui/separator";
import { listContentPosts } from "~/domain/content-post/content-post.server";

const statuses: Record<
  string,
  { label: string; icon: LucideIcon; tone: string }
> = {
  draft: { label: "Rascunho", icon: FilePenLine, tone: "text-amber-600" },
  active: { label: "Ativa", icon: CheckCircle2, tone: "text-emerald-600" },
  archived: { label: "Arquivada", icon: Archive, tone: "text-slate-400" },
};
const channels: Record<string, { label: string; icon: LucideIcon }> = {
  "cardapio-featured": { label: "Cardápio", icon: UtensilsCrossed },
  "whatsapp-status": { label: "WhatsApp Status", icon: MessageCircle },
  "instagram-story": { label: "Instagram Stories", icon: Instagram },
  "instagram-feed": { label: "Instagram feed / Reels", icon: Instagram },
  tiktok: { label: "TikTok", icon: Music2 },
  "google-business": { label: "Google Meu Negócio", icon: MapPin },
  "youtube-shorts": { label: "YouTube Shorts", icon: Youtube },
};

export function loader() {
  return defer({ posts: listContentPosts() });
}

export default function MobilePublications() {
  const { posts } = useLoaderData<typeof loader>();
  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <h2 className="text-lg font-semibold">Criar publicações</h2>
        <Link
          to="nova"
          className="inline-flex h-12 min-h-12 items-center justify-center gap-2 rounded-full bg-slate-900 px-5 text-sm font-semibold text-white"
        >
          <Plus size={18} />
          Nova
        </Link>
      </div>
      <Suspense fallback={<p role="status">Carregando publicações…</p>}>
        <Await
          resolve={posts}
          errorElement={
            <p role="alert">Não foi possível carregar as publicações.</p>
          }
        >
          {(items) => {
            const publications = items.map((post) => ({
              post,
              activeChannels: post.Targets.filter(
                (target) =>
                  target.status === "active" &&
                  target.lastPublishedAt &&
                  channels[target.channel]
              ),
            }));
            const active = publications.filter(
              (item) => item.activeChannels.length > 0
            );
            const others = publications.filter(
              (item) => item.activeChannels.length === 0
            );
            const ordered = [...active, ...others];
            return (
              <div className="space-y-2">
                {items.length ? (
                  ordered.map(({ post, activeChannels }, index) => {
                    const status = statuses[post.status] || statuses.draft;
                    const StatusIcon = status.icon;
                    return (
                      <Fragment key={post.id}>
                        {index === active.length &&
                        active.length > 0 &&
                        others.length > 0 ? (
                          <Separator
                            className="!my-5 bg-slate-300"
                            aria-label="Outras publicações"
                          />
                        ) : null}
                        <Link
                          to={`/admin/mobile/publicacoes/${post.id}`}
                          className="block rounded-xl border bg-white p-4"
                        >
                          <div className="flex items-start justify-between gap-3">
                            <span className="min-w-0 font-medium">
                              {post.title}
                            </span>
                            <span
                              title={status.label}
                              className={`shrink-0 ${status.tone}`}
                            >
                              <StatusIcon size={20} aria-hidden="true" />
                              <span className="sr-only">{status.label}</span>
                            </span>
                          </div>
                          {activeChannels.length ? (
                            <div
                              className="mt-3 flex flex-wrap items-center gap-2"
                              aria-label="Canais ativos"
                            >
                              {activeChannels.map((target) => {
                                const channel = channels[target.channel];
                                const ChannelIcon = channel.icon;
                                return (
                                  <span
                                    key={target.id}
                                    title={`${channel.label}: ativo`}
                                    className="inline-flex min-h-7 items-center gap-1.5 rounded-full bg-emerald-50 px-2.5 py-1 text-xs font-medium text-emerald-700"
                                  >
                                    <ChannelIcon size={16} aria-hidden="true" />
                                    <span>{channel.label}</span>
                                  </span>
                                );
                              })}
                            </div>
                          ) : null}
                        </Link>
                      </Fragment>
                    );
                  })
                ) : (
                  <p className="py-12 text-center text-sm text-slate-500">
                    Toque em Nova para começar com uma foto ou vídeo.
                  </p>
                )}
              </div>
            );
          }}
        </Await>
      </Suspense>
    </div>
  );
}
