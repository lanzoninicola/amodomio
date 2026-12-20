import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "~/components/ui/select";
import type { ComposerConnections } from "./publication-composer";
import type {
  SocialChannel,
  SocialOptions,
} from "../social-publication.shared";

import {
  TIKTOK_PRIVACY_LABELS,
  tikTokDisclosure,
} from "../tiktok-publication.shared";

export function MobilePublicationOptions({
  channel,
  connection,
  kind,
  options,
  onChange,
  disabled,
}: {
  channel: SocialChannel;
  connection: ComposerConnections;
  kind: string;
  options: SocialOptions;
  onChange: (value: SocialOptions) => void;
  disabled: boolean;
}) {
  const update = (patch: Partial<SocialOptions>) =>
    onChange({ ...options, ...patch });
  const creator = connection.creator;
  if (channel === "tiktok" && creator)
    return (
      <fieldset disabled={disabled} className="space-y-4 text-sm">
        <legend className="mb-3 font-medium">
          Opções do TikTok · {creator.creator_nickname}
        </legend>
        <label className="grid gap-2" htmlFor="mobile-tiktok-privacy">
          Quem pode ver
          <Select
            value={options.privacy}
            onValueChange={(privacy) => update({ privacy })}
            disabled={disabled}
          >
            <SelectTrigger id="mobile-tiktok-privacy">
              <SelectValue placeholder="Escolha a visibilidade" />
            </SelectTrigger>
            <SelectContent>
              {creator.privacy_level_options.map((value) => (
                <SelectItem
                  key={value}
                  value={value}
                  disabled={
                    options.commercial &&
                    options.paidPartnership &&
                    value === "SELF_ONLY"
                  }
                >
                  {TIKTOK_PRIVACY_LABELS[value] || value}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </label>
        <label
          className={`flex min-h-[44px] items-center gap-3 ${
            creator.comment_disabled ? "text-slate-400" : ""
          }`}
        >
          <input
            type="checkbox"
            checked={options.allowComment}
            disabled={disabled || creator.comment_disabled}
            onChange={(event) => update({ allowComment: event.target.checked })}
          />
          Permitir comentários
        </label>
        {kind === "video" ? (
          <>
            <label
              className={`flex min-h-[44px] items-center gap-3 ${
                creator.duet_disabled ? "text-slate-400" : ""
              }`}
            >
              <input
                type="checkbox"
                checked={options.allowDuet}
                disabled={disabled || creator.duet_disabled}
                onChange={(event) =>
                  update({ allowDuet: event.target.checked })
                }
              />
              Permitir Dueto
            </label>
            <label
              className={`flex min-h-[44px] items-center gap-3 ${
                creator.stitch_disabled ? "text-slate-400" : ""
              }`}
            >
              <input
                type="checkbox"
                checked={options.allowStitch}
                disabled={disabled || creator.stitch_disabled}
                onChange={(event) =>
                  update({ allowStitch: event.target.checked })
                }
              />
              Permitir Costurar
            </label>
            <p className="text-xs text-slate-500">
              Até {creator.max_video_post_duration_sec} segundos nesta conta.
            </p>
          </>
        ) : null}
        <label className="flex min-h-[44px] items-center gap-3 border-t pt-3">
          <input
            type="checkbox"
            checked={options.commercial}
            onChange={(event) =>
              update({
                commercial: event.target.checked,
                ownBrand: false,
                paidPartnership: false,
                consent: false,
              })
            }
          />
          Promove uma empresa, marca ou produto
        </label>
        {options.commercial ? (
          <>
            <label className="flex min-h-[44px] items-center gap-3">
              <input
                type="checkbox"
                checked={options.ownBrand}
                onChange={(event) =>
                  update({ ownBrand: event.target.checked, consent: false })
                }
              />
              Minha empresa · conteúdo promocional
            </label>
            <label className="flex min-h-[44px] items-center gap-3">
              <input
                type="checkbox"
                checked={options.paidPartnership}
                disabled={disabled || options.privacy === "SELF_ONLY"}
                onChange={(event) =>
                  update({
                    paidPartnership: event.target.checked,
                    privacy:
                      event.target.checked && options.privacy === "SELF_ONLY"
                        ? ""
                        : options.privacy,
                    consent: false,
                  })
                }
              />
              Outra marca · parceria paga
            </label>
          </>
        ) : null}
        {options.privacy === "SELF_ONLY" && options.commercial ? (
          <p className="text-xs text-slate-500">
            Parceria paga exige visibilidade pública ou para amigos. Altere quem
            pode ver para habilitar essa opção.
          </p>
        ) : null}
        {tikTokDisclosure(options, kind) ? (
          <p role="status" className="text-sm font-medium">
            {tikTokDisclosure(options, kind)}
          </p>
        ) : null}
        <p className="text-xs text-slate-500">
          Você confere a conta, o conteúdo e os termos antes de publicar.
        </p>
      </fieldset>
    );
  if (channel === "youtube-shorts")
    return (
      <fieldset disabled={disabled} className="space-y-4 text-sm">
        <legend className="mb-3 font-medium">Opções do YouTube</legend>
        <label className="grid gap-2" htmlFor="mobile-youtube-privacy">
          Visibilidade
          <Select
            value={options.youtubePrivacy}
            onValueChange={(youtubePrivacy) => update({ youtubePrivacy })}
            disabled={disabled}
          >
            <SelectTrigger id="mobile-youtube-privacy">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="private">Privado</SelectItem>
              <SelectItem value="unlisted">Não listado</SelectItem>
              <SelectItem value="public">Público</SelectItem>
            </SelectContent>
          </Select>
        </label>
        <label className="flex min-h-[44px] items-center gap-3">
          <input
            type="checkbox"
            checked={options.madeForKids}
            onChange={(event) => update({ madeForKids: event.target.checked })}
          />
          Conteúdo feito para crianças
        </label>
      </fieldset>
    );
  return (
    <p className="text-sm text-slate-500">
      Este canal usa a mídia e a legenda compartilhadas. Nenhum campo adicional
      é necessário.
    </p>
  );
}
