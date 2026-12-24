import {
  createCipheriv,
  createDecipheriv,
  createHash,
  randomBytes,
} from "node:crypto";
import { createCookieSessionStorage, redirect } from "@remix-run/node";
import prisma from "~/lib/prisma/client.server";
import { authenticator } from "~/domain/auth/google.server";
import {
  getSocialSettings,
  SOCIAL_CONTEXT,
  type TikTokEnvironment,
  parseTikTokEnvironment,
} from "./social-settings.server";

export type SocialProvider = "tiktok" | "google";
export function parseProvider(value?: string): SocialProvider {
  if (value !== "tiktok" && value !== "google")
    throw new Response("Provedor inválido", { status: 404 });
  return value;
}
export async function requireSocialAdmin(request: Request) {
  const user = await authenticator.isAuthenticated(request);
  if (!user) throw redirect("/login");
  if (!user.roles?.some((role) => role === "admin" || role === "superAdmin"))
    throw new Response("Acesso restrito a administradores", { status: 403 });
  return user;
}
function required(name: string) {
  const value = process.env[name]?.trim();
  if (!value) throw new Error(`Configure ${name} no servidor.`);
  return value;
}
function encryptionKey() {
  return createHash("sha256")
    .update(required("SOCIAL_TOKEN_ENCRYPTION_SECRET"))
    .digest();
}
function encrypt(value: unknown) {
  const iv = randomBytes(12),
    cipher = createCipheriv("aes-256-gcm", encryptionKey(), iv);
  const body = Buffer.concat([
    cipher.update(JSON.stringify(value)),
    cipher.final(),
  ]);
  return [iv, cipher.getAuthTag(), body]
    .map((p) => p.toString("base64url"))
    .join(".");
}
function decrypt(value: string): Token {
  const [iv, tag, body] = value
    .split(".")
    .map((p) => Buffer.from(p, "base64url"));
  const decipher = createDecipheriv("aes-256-gcm", encryptionKey(), iv);
  decipher.setAuthTag(tag);
  return JSON.parse(
    Buffer.concat([decipher.update(body), decipher.final()]).toString()
  );
}
type Token = {
  access_token: string;
  refresh_token: string;
  expiresAt: number;
  scope: string;
  clientId?: string;
};
export type TikTokAuthContext = {
  environment: TikTokEnvironment;
  clientId: string;
};
function tokenName(provider: SocialProvider, environment?: TikTokEnvironment) {
  return `${provider}${
    provider === "tiktok" && environment === "sandbox" ? ".sandbox" : ""
  }.oauth.encrypted`;
}
async function tokenRow(
  provider: SocialProvider,
  environment?: TikTokEnvironment
) {
  return prisma.setting.findFirst({
    where: { context: SOCIAL_CONTEXT, name: tokenName(provider, environment) },
    orderBy: { createdAt: "desc" },
  });
}
async function saveToken(
  provider: SocialProvider,
  token: Token,
  environment?: TikTokEnvironment
) {
  const row = await tokenRow(provider, environment),
    value = encrypt(token);
  if (row)
    await prisma.setting.update({ where: { id: row.id }, data: { value } });
  else
    await prisma.setting.create({
      data: {
        context: SOCIAL_CONTEXT,
        name: tokenName(provider, environment),
        type: "string",
        value,
        createdAt: new Date(),
      },
    });
}
async function config(
  provider: SocialProvider,
  environment?: TikTokEnvironment
) {
  const settings = await getSocialSettings(
    provider === "google" ? "production" : environment
  );
  const id =
    provider === "tiktok" ? settings.tiktokKey : settings.googleClientId;
  const callback =
    provider === "tiktok" ? settings.tiktokCallback : settings.googleCallback;
  if (!id || !callback)
    throw new Error(
      "Configure o identificador do app e a URL de retorno em Administração → Settings (marketing-social)."
    );
  encryptionKey();
  return {
    id,
    callback,
    environment:
      provider === "tiktok"
        ? settings.tiktokEnvironment || "production"
        : undefined,
    secret: required(
      provider === "tiktok"
        ? settings.tiktokSecretName || "TIKTOK_CLIENT_SECRET"
        : "SOCIAL_GOOGLE_CLIENT_SECRET"
    ),
  };
}
const scopes = {
  tiktok: ["video.publish"],
  google: [
    "https://www.googleapis.com/auth/business.manage",
    "https://www.googleapis.com/auth/youtube.upload",
    "https://www.googleapis.com/auth/youtube.readonly",
  ],
};
function sessionStorage() {
  return createCookieSessionStorage({
    cookie: {
      name: "social_oauth",
      path: "/auth/social",
      httpOnly: true,
      sameSite: "lax",
      secure: process.env.NODE_ENV === "production",
      maxAge: 600,
      secrets: [required("SOCIAL_TOKEN_ENCRYPTION_SECRET")],
    },
  });
}
export async function beginSocialOAuth(
  request: Request,
  provider: SocialProvider
) {
  const user = await requireSocialAdmin(request);
  const requestedEnvironment =
    provider === "tiktok"
      ? new URL(request.url).searchParams.get("environment")
      : null;
  let explicitEnvironment: TikTokEnvironment | undefined;
  if (requestedEnvironment) {
    try {
      explicitEnvironment = parseTikTokEnvironment(requestedEnvironment);
    } catch {
      throw new Response("Ambiente TikTok inválido.", { status: 400 });
    }
  }
  const app = await config(provider, explicitEnvironment),
    storage = sessionStorage();
  const session = await storage.getSession(),
    state = randomBytes(32).toString("hex");
  const requestedReturn =
    new URL(request.url).searchParams.get("returnTo") || "";
  if (explicitEnvironment)
    session.set(
      "returnTo",
      `/admin/marketing/integracoes/tiktok/${
        explicitEnvironment === "sandbox" ? "sandbox" : "producao"
      }`
    );
  else if (
    /^\/admin\/(?:marketing\/(?:integracoes(?:\/(?:tiktok(?:\/(?:producao|sandbox))?|google|youtube))?|publicacoes\/(?:[a-zA-Z0-9-]+\/distribuir|integracoes)|tiktok|google|youtube)|mobile\/publicacoes\/[a-zA-Z0-9-]+)$/.test(
      requestedReturn
    )
  )
    session.set("returnTo", requestedReturn);
  if (explicitEnvironment)
    session.set("explicitEnvironment", explicitEnvironment);
  session.set("app", {
    id: app.id,
    callback: app.callback,
    environment: app.environment,
  });
  session.set("state", state);
  session.set("provider", provider);
  session.set("user", user.email);
  session.set("expires", Date.now() + 600_000);
  const url = new URL(
    provider === "tiktok"
      ? "https://www.tiktok.com/v2/auth/authorize/"
      : "https://accounts.google.com/o/oauth2/v2/auth"
  );
  url.search = new URLSearchParams({
    [provider === "tiktok" ? "client_key" : "client_id"]: app.id,
    redirect_uri: app.callback,
    response_type: "code",
    state,
    scope: scopes[provider].join(provider === "tiktok" ? "," : " "),
    ...(provider === "google"
      ? { access_type: "offline", prompt: "consent" }
      : {}),
  }).toString();
  return redirect(url.toString(), {
    headers: { "Set-Cookie": await storage.commitSession(session) },
  });
}
async function exchange(
  provider: SocialProvider,
  params: Record<string, string>,
  app: Awaited<ReturnType<typeof config>>
) {
  const response = await fetch(
    provider === "tiktok"
      ? "https://open.tiktokapis.com/v2/oauth/token/"
      : "https://oauth2.googleapis.com/token",
    {
      method: "POST",
      signal: AbortSignal.timeout(30_000),
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({
        [provider === "tiktok" ? "client_key" : "client_id"]: app.id,
        client_secret: app.secret,
        ...params,
      }),
    }
  );
  const payload = await response.json();
  if (!response.ok || payload.error || !payload.access_token)
    throw new Error(
      "Não foi possível autorizar a conta. Verifique as permissões e reconecte."
    );
  return payload;
}
export async function finishSocialOAuth(
  request: Request,
  provider: SocialProvider
) {
  const user = await requireSocialAdmin(request),
    url = new URL(request.url),
    storage = sessionStorage();
  const session = await storage.getSession(request.headers.get("Cookie"));
  const headers = {
    "Set-Cookie": await storage.destroySession(session),
    "Cache-Control": "no-store",
  };
  if (
    !url.searchParams.get("state") ||
    url.searchParams.get("state") !== session.get("state") ||
    session.get("provider") !== provider ||
    session.get("user") !== user.email ||
    Number(session.get("expires") || 0) < Date.now()
  )
    throw new Response("Autorização expirada ou inválida. Conecte novamente.", {
      status: 400,
      headers,
    });
  const returnTo = session.get("returnTo") || "/admin/marketing/publicacoes";
  if (url.searchParams.has("error"))
    return redirect(`${returnTo}?connection=denied`, {
      headers,
    });
  const code = url.searchParams.get("code");
  if (!code) throw new Response("Código ausente", { status: 400, headers });
  const explicitEnvironment =
    provider === "tiktok" && session.get("explicitEnvironment")
      ? parseTikTokEnvironment(session.get("explicitEnvironment"))
      : undefined;
  const app = await config(provider, explicitEnvironment);
  const original = session.get("app");
  if (
    !original ||
    original.id !== app.id ||
    original.callback !== app.callback ||
    original.environment !== app.environment
  )
    throw new Response(
      "A configuração mudou. Conecte novamente no ambiente desejado.",
      { status: 400, headers }
    );
  const payload = await exchange(
    provider,
    {
      grant_type: "authorization_code",
      code,
      redirect_uri: app.callback,
    },
    app
  );
  const granted = String(payload.scope || "").split(/[ ,]+/);
  if (scopes[provider].some((scope) => !granted.includes(scope)))
    throw new Response(
      "Autorize todas as permissões solicitadas e conecte novamente.",
      { status: 400, headers }
    );
  await saveToken(
    provider,
    {
      access_token: payload.access_token,
      refresh_token: payload.refresh_token || "",
      scope: payload.scope,
      clientId: app.id,
      expiresAt: Date.now() + Number(payload.expires_in) * 1000,
    },
    app.environment
  );
  return redirect(`${returnTo}?connection=connected`, {
    headers,
  });
}
export async function socialConnection(
  provider: SocialProvider,
  environment?: TikTokEnvironment
) {
  try {
    const app = await config(provider, environment);
    const row = await tokenRow(provider, app.environment);
    if (!row?.value) return false;
    const token = decrypt(row.value);
    if (token.clientId && token.clientId !== app.id) return false;
    return Boolean(token.refresh_token || token.expiresAt > Date.now());
  } catch {
    return false;
  }
}
export async function socialAccessToken(
  provider: SocialProvider,
  context?: TikTokAuthContext
) {
  const app = await config(provider, context?.environment);
  if (context && context.clientId !== app.id)
    throw new Error(
      "A configuração deste envio mudou. Restaure a chave original para consultar o resultado."
    );
  const row = await tokenRow(provider, app.environment);
  if (!row)
    throw new Error(
      `Conecte a conta ${
        provider === "google" ? "Google / YouTube" : "TikTok"
      } primeiro.`
    );
  const token = decrypt(row.value);
  if (token.clientId && token.clientId !== app.id)
    throw new Error("A chave do app mudou. Reconecte a conta.");
  if (token.expiresAt > Date.now() + 60_000) return token.access_token;
  if (!token.refresh_token)
    throw new Error("A autorização expirou. Reconecte a conta.");
  // Serialize refreshes through a DB transaction so rotated TikTok refresh tokens cannot race across workers.
  return prisma.$transaction(
    async (tx) => {
      await tx.$queryRaw`SELECT pg_advisory_xact_lock(hashtext(${`social-oauth:${provider}:${
        app.environment || "default"
      }`}))::text`;
      const latest = await tx.setting.findUnique({ where: { id: row.id } });
      if (!latest) throw new Error("Reconecte a conta.");
      const current = decrypt(latest.value);
      if (current.clientId && current.clientId !== app.id)
        throw new Error("Reconecte a conta.");
      if (current.expiresAt > Date.now() + 60_000) return current.access_token;
      const payload = await exchange(
        provider,
        {
          grant_type: "refresh_token",
          refresh_token: current.refresh_token,
        },
        app
      );
      await tx.setting.update({
        where: { id: row.id },
        data: {
          value: encrypt({
            access_token: payload.access_token,
            refresh_token: payload.refresh_token || current.refresh_token,
            scope: payload.scope || current.scope,
            clientId: app.id,
            expiresAt: Date.now() + Number(payload.expires_in) * 1000,
          }),
        },
      });
      return String(payload.access_token);
    },
    { timeout: 40_000 }
  );
}
