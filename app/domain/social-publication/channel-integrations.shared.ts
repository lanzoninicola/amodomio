export const PUBLICATION_CHANNEL_PAGES = [
  {
    id: "tiktok",
    title: "TikTok",
    path: "/admin/marketing/integracoes/tiktok",
    description: "Conta, permissões e ambientes sandbox e produção.",
  },
  {
    id: "instagram",
    title: "Instagram",
    path: "/admin/marketing/integracoes/instagram",
    description:
      "Aplicativo Meta e conta profissional para feed, Reels e Stories.",
  },
  {
    id: "whatsapp",
    title: "WhatsApp Status",
    path: "/admin/marketing/integracoes/whatsapp",
    description: "Provedor ativo, conexão e operação de Status.",
  },
  {
    id: "google",
    title: "Google Meu Negócio",
    path: "/admin/marketing/integracoes/google",
    description: "Autorização Google e local usado nas publicações.",
  },
  {
    id: "youtube",
    title: "YouTube",
    path: "/admin/marketing/integracoes/youtube",
    description: "Conta Google e canal usado para publicar Shorts.",
  },
  {
    id: "cardapio",
    title: "Cardápio",
    path: "/admin/marketing/integracoes/cardapio",
    description: "Publicação interna no cardápio do portal.",
  },
] as const;
export type DedicatedChannel = "whatsapp" | "google" | "youtube" | "cardapio";

export const INTEGRATION_PAGES = [
  ...PUBLICATION_CHANNEL_PAGES,
  {
    id: "facebook-pixel",
    title: "Pixel Facebook",
    path: "/admin/marketing/integracoes/facebook-pixel",
    description: "Pixels, eventos e acompanhamento do site.",
  },
] as const;
