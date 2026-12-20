import type { CreatorInfo } from "../social-adapters.server";
import type { SocialOptions } from "../social-publication.shared";
import {
  TIKTOK_PRIVACY_LABELS,
  TIKTOK_PROCESSING_NOTICE,
  tikTokDisclosure,
} from "../tiktok-publication.shared";

export function TikTokPublicationConfirmation({
  creator,
  media,
  title,
  caption,
  options,
  checked,
  onChange,
  disabled,
  name,
}: {
  creator: CreatorInfo;
  media: { kind: string; mediaUrl: string };
  title: string;
  caption: string;
  options: SocialOptions;
  checked: boolean;
  onChange: (checked: boolean) => void;
  disabled: boolean;
  name?: string;
}) {
  const disclosure = tikTokDisclosure(options, media.kind);
  return (
    <section
      aria-label="Confirmação do TikTok"
      className="space-y-3 rounded-xl border border-slate-200 bg-white p-4 text-sm"
    >
      <h3 className="font-semibold">Conferir publicação no TikTok</h3>
      <dl className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-2">
        <dt className="text-slate-500">Conta</dt>
        <dd className="min-w-0 break-words font-medium">
          {creator.creator_nickname}
          {creator.creator_username ? ` (@${creator.creator_username})` : ""}
        </dd>
        <dt className="text-slate-500">Quem pode ver</dt>
        <dd>
          {TIKTOK_PRIVACY_LABELS[options.privacy] || "Escolha a visibilidade"}
        </dd>
      </dl>
      {media.kind === "video" ? (
        <video
          src={media.mediaUrl}
          controls
          playsInline
          preload="metadata"
          className="max-h-40 w-full rounded-lg bg-black object-contain"
          aria-label="Prévia do vídeo para o TikTok"
        />
      ) : (
        <img
          src={media.mediaUrl}
          alt="Prévia da foto para o TikTok"
          className="max-h-40 w-full rounded-lg bg-black object-contain"
        />
      )}
      {media.kind !== "video" && title ? (
        <p className="break-words font-medium">{title}</p>
      ) : null}
      {caption ? (
        <p className="max-h-24 overflow-y-auto whitespace-pre-wrap break-words text-slate-600">
          {caption}
        </p>
      ) : null}
      {disclosure ? (
        <p role="status" className="text-sm font-medium">
          {disclosure}
        </p>
      ) : null}
      <p className="text-xs text-slate-500">{TIKTOK_PROCESSING_NOTICE}</p>
      <label className="flex min-h-[44px] items-start gap-3 border-t pt-3">
        <input
          type="checkbox"
          name={name}
          checked={checked}
          onChange={(event) => onChange(event.target.checked)}
          disabled={disabled}
          required
          className="mt-1 h-4 w-4 shrink-0"
        />
        <span>
          Ao publicar, concordo com a{" "}
          <a
            href="https://www.tiktok.com/legal/page/global/music-usage-confirmation/en"
            target="_blank"
            rel="noreferrer"
            className="underline"
          >
            confirmação de uso de música
          </a>
          {options.commercial && options.paidPartnership ? (
            <>
              {" "}
              e com a{" "}
              <a
                href="https://www.tiktok.com/legal/page/global/bc-policy/en"
                target="_blank"
                rel="noreferrer"
                className="underline"
              >
                política de conteúdo de marca
              </a>
            </>
          ) : null}{" "}
          do TikTok.
        </span>
      </label>
    </section>
  );
}
