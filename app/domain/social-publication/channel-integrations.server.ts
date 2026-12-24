import { defer, type LoaderFunctionArgs } from "@remix-run/node";
import { requireSocialAdmin, socialConnection } from "./social-auth.server";
import { getSocialSettings } from "./social-settings.server";
import { getYoutubeChannel } from "./social-adapters.server";
import { getWhatsappProvider } from "~/domain/whatsapp/whatsapp-settings.server";
import { getWhatsappConnection } from "~/domain/whatsapp/whatsapp-provider.server";
import type { DedicatedChannel } from "./channel-integrations.shared";

export type ChannelInspection = {
  ready: boolean;
  status: string;
  details: { label: string; value: string }[];
  checks: { label: string; ready: boolean }[];
  notices: string[];
  actions: { label: string; href: string; document?: boolean }[];
};

export async function inspectChannel(
  channel: DedicatedChannel
): Promise<ChannelInspection> {
  if (channel === "cardapio")
    return {
      ready: true,
      status: "Canal interno",
      checks: [],
      details: [
        { label: "Destino", value: "Cardápio do próprio portal" },
        {
          label: "Autorização",
          value: "Usa o acesso administrativo da aplicação",
        },
      ],
      notices: [
        "Não exige OAuth ou credenciais de uma rede externa. A disponibilidade de cada publicação é definida no próprio conteúdo.",
      ],
      actions: [
        { label: "Abrir publicações", href: "/admin/marketing/publicacoes" },
        {
          label: "Abrir destaques do cardápio",
          href: "/admin/marketing/destaques-cardapio",
        },
      ],
    };
  if (channel === "whatsapp") {
    const provider = await getWhatsappProvider();
    let failed = false;
    const connection = await getWhatsappConnection({
      provider,
      timeoutMs: 5_000,
    }).catch(() => {
      failed = true;
      return null;
    });
    return {
      ready: connection?.connected === true,
      status: failed
        ? "Consulta indisponível"
        : connection?.connected
        ? "Conectado"
        : "Não conectado",
      details: [
        {
          label: "Provedor em uso",
          value: provider === "wuzapi" ? "WuzAPI" : "Z-API",
        },
        { label: "Destino das publicações", value: "WhatsApp Status" },
      ],
      checks: [
        {
          label: "Conexão do provedor ativo",
          ready: connection?.connected === true,
        },
      ],
      notices: [
        failed
          ? "Não foi possível consultar o provedor. Abra os testes de conexão para investigar."
          : "A conexão foi consultada no provedor selecionado em Settings.",
        "O provedor é compartilhado com as demais operações de WhatsApp do sistema.",
      ],
      actions: [
        { label: "Testar conexão / QR Code", href: "/admin/whatsapp/testes" },
        {
          label: "Gerenciar publicações de Status",
          href: "/admin/marketing/whatsapp-status",
        },
        {
          label: "Editar provedor em Settings",
          href: "/admin/administracao/settings?context=whatsapp",
        },
      ],
    };
  }
  // Google Business and YouTube share the existing Google authorization.
  const [settings, connected] = await Promise.all([
    getSocialSettings("production"),
    socialConnection("google"),
  ]);
  let youtubeChannel: string | undefined;
  let verificationFailed = false;
  if (channel === "youtube" && connected)
    youtubeChannel = await getYoutubeChannel().catch(() => {
      verificationFailed = true;
      return undefined;
    });
  const ready =
    connected &&
    (channel === "google"
      ? Boolean(settings.googleLocation)
      : Boolean(youtubeChannel));
  const setupReady = Boolean(
    settings.googleClientId &&
      settings.googleCallback &&
      process.env.SOCIAL_GOOGLE_CLIENT_SECRET?.trim() &&
      process.env.SOCIAL_TOKEN_ENCRYPTION_SECRET?.trim()
  );
  return {
    ready,
    status: ready ? "Disponível" : "Configuração pendente",
    details: [
      {
        label: "Client ID efetivo",
        value: settings.googleClientId || "Não configurado",
      },
      {
        label: "URL de retorno",
        value: settings.googleCallback || "Não configurada",
      },
      channel === "google"
        ? {
            label: "Local de publicação",
            value:
              settings.googleLocation ||
              "Configure google.business.location em Settings",
          }
        : {
            label: "Canal identificado",
            value: youtubeChannel || "Nenhum canal confirmado",
          },
    ],
    checks: [
      { label: "Autorização Google armazenada", ready: connected },
      {
        label: "Client secret (SOCIAL_GOOGLE_CLIENT_SECRET)",
        ready: Boolean(process.env.SOCIAL_GOOGLE_CLIENT_SECRET?.trim()),
      },
      {
        label: "Proteção dos tokens (SOCIAL_TOKEN_ENCRYPTION_SECRET)",
        ready: Boolean(process.env.SOCIAL_TOKEN_ENCRYPTION_SECRET?.trim()),
      },
    ],
    notices: [
      "Google Meu Negócio e YouTube compartilham a mesma autorização Google. Reconectar a conta altera a conexão usada pelos dois canais.",
      ...(channel === "google"
        ? [
            "O local configurado não é validado remotamente nesta tela; o resultado do envio deve ser acompanhado na publicação.",
          ]
        : verificationFailed
        ? [
            "A consulta do canal ao YouTube falhou. Atualize ou reconecte a conta.",
          ]
        : []),
    ],
    actions: [
      ...(setupReady
        ? [
            {
              label: connected ? "Reconectar Google" : "Conectar Google",
              href: `/auth/social/google?returnTo=${encodeURIComponent(
                `/admin/marketing/integracoes/${channel}`
              )}`,
              document: true,
            },
          ]
        : []),
      {
        label: "Editar configurações",
        href: "/admin/administracao/settings?context=marketing-social",
      },
    ],
  };
}
export function createChannelLoader(channel: DedicatedChannel) {
  return async ({ request }: LoaderFunctionArgs) => {
    await requireSocialAdmin(request);
    return defer(
      {
        inspection: inspectChannel(channel),
        connectionNotice: new URL(request.url).searchParams.get("connection"),
      },
      { headers: { "Cache-Control": "no-store" } }
    );
  };
}
