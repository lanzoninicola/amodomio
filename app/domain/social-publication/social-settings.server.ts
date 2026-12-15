import prisma from "~/lib/prisma/client.server";

export const SOCIAL_CONTEXT = "marketing-social";
const definitions = {
  "tiktok.client.key": "",
  "tiktok.callback.url":
    "https://www.amodomio.com.br/auth/social/tiktok/callback",
  "google.client.id": "",
  "google.callback.url":
    "https://www.amodomio.com.br/auth/social/google/callback",
  "google.business.location": "",
  "media.allowed.hosts": "",
};
export async function ensureSocialSettings() {
  return Promise.all(
    Object.entries(definitions).map(async ([name, value]) => {
      const current = await prisma.setting.findFirst({
        where: { context: SOCIAL_CONTEXT, name },
        orderBy: { createdAt: "desc" },
      });
      return (
        current ||
        prisma.setting.create({
          data: {
            context: SOCIAL_CONTEXT,
            name,
            type: "string",
            value,
            createdAt: new Date(),
          },
        })
      );
    })
  );
}
export async function getSocialSettings() {
  const rows = await ensureSocialSettings();
  const value = (name: keyof typeof definitions, env?: string) =>
    rows.find((row) => row.name === name)?.value.trim() ||
    (env ? process.env[env]?.trim() : "") ||
    "";
  return {
    tiktokKey: value("tiktok.client.key", "TIKTOK_CLIENT_KEY"),
    tiktokCallback: value("tiktok.callback.url", "TIKTOK_CALLBACK_URL"),
    googleClientId: value("google.client.id", "SOCIAL_GOOGLE_CLIENT_ID"),
    googleCallback: value("google.callback.url", "SOCIAL_GOOGLE_CALLBACK_URL"),
    googleLocation: value("google.business.location"),
    allowedHosts: value("media.allowed.hosts", "SOCIAL_MEDIA_ALLOWED_HOSTS")
      .split(",")
      .map((s) => s.trim())
      .filter(Boolean),
  };
}
