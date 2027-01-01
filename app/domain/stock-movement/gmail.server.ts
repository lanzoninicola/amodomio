import { createCipheriv, createDecipheriv, createHash, randomBytes } from 'node:crypto';
import { createCookieSessionStorage, redirect } from '@remix-run/node';
import prisma from '~/lib/prisma/client.server';
import { authenticator } from '~/domain/auth/google.server';
import { GMAIL_CONTEXT, getGmailSettings } from './gmail-settings.server';
import { MAX_NFE_BYTES } from './nfe-xml.server';

export const GMAIL_SCOPE = 'https://www.googleapis.com/auth/gmail.readonly';
export const DEFAULT_GMAIL_QUERY = 'newer_than:90d has:attachment filename:xml';
const TOKEN_NAME = 'gmail.oauth.encrypted';
const RETURN_PATH = '/admin/import-stock-movements/gmail';
type Token = { accessToken: string; refreshToken: string; expiresAt: number; email: string; clientId: string };
type Part = { partId?: string; filename?: string; body?: { size?: number; attachmentId?: string; data?: string }; parts?: Part[]; headers?: Array<{ name: string; value: string }> };
type Message = { id: string; payload?: Part; internalDate?: string };

export async function requireGmailAdmin(request: Request, mutation = false) {
  const user = await authenticator.isAuthenticated(request);
  if (!user) throw redirect('/login');
  if (mutation && request.headers.get('Origin') !== new URL(request.url).origin) throw new Response('Origem inválida', { status: 403 });
  // Google sessions can outlive changes to the account's roles or active state.
  // The session proves identity; current database permissions authorize Gmail access.
  const email = String(user.email || '').trim().toLowerCase();
  if (!user.id && !email) throw new Response('Acesso restrito a administradores', { status: 403 });
  const account = await prisma.userAccess.findFirst({
    where: user.id ? { id: user.id } : { email: { equals: email, mode: 'insensitive' } },
    select: { id: true, email: true, name: true, roles: true, isActive: true },
  });
  if (!account?.isActive || !account.roles.some(role => role === 'admin' || role === 'superAdmin')) {
    throw new Response('Acesso restrito a administradores. Verifique o perfil da sua conta em Usuários.', { status: 403 });
  }
  return { ...user, id: account.id, email: account.email || user.email, name: account.name || user.name, roles: account.roles };
}

function required(name: string) {
  const value = process.env[name]?.trim();
  if (!value) throw new Error(`Configure ${name} no servidor.`);
  return value;
}
function key() { return createHash('sha256').update(required('GMAIL_TOKEN_ENCRYPTION_SECRET')).digest(); }
function encodeToken(token: Token) {
  const iv = randomBytes(12);
  const cipher = createCipheriv('aes-256-gcm', key(), iv);
  const body = Buffer.concat([cipher.update(JSON.stringify(token)), cipher.final()]);
  return [iv, cipher.getAuthTag(), body].map(value => value.toString('base64url')).join('.');
}
function decodeToken(value: string): Token {
  try {
    const [iv, tag, body] = value.split('.').map(part => Buffer.from(part, 'base64url'));
    const cipher = createDecipheriv('aes-256-gcm', key(), iv);
    cipher.setAuthTag(tag);
    return JSON.parse(Buffer.concat([cipher.update(body), cipher.final()]).toString());
  } catch { throw new Error('Não foi possível abrir a conexão salva. Verifique a chave do servidor ou reconecte o Gmail.'); }
}
function tokenRow() { return prisma.setting.findFirst({ where: { context: GMAIL_CONTEXT, name: TOKEN_NAME }, orderBy: { createdAt: 'desc' } }); }
async function saveToken(token: Token) {
  const row = await tokenRow();
  const value = encodeToken(token);
  if (row) await prisma.setting.update({ where: { id: row.id }, data: { value } });
  else await prisma.setting.create({ data: { context: GMAIL_CONTEXT, name: TOKEN_NAME, type: 'string', value, createdAt: new Date() } });
}
function oauthSession() {
  return createCookieSessionStorage({ cookie: {
    name: 'gmail_oauth', path: '/auth/gmail', httpOnly: true, sameSite: 'lax',
    secure: process.env.NODE_ENV === 'production', maxAge: 600,
    secrets: [required('GMAIL_TOKEN_ENCRYPTION_SECRET')],
  } });
}
async function config(request?: Request) {
  const settings = await getGmailSettings(request);
  if (!settings.clientId || !settings.accountEmail) throw new Error('Configure gmail.client.id e gmail.account.email em Administração → Settings (stock-gmail).');
  const callback = new URL(settings.callbackUrl);
  if (callback.protocol !== 'https:' && !(callback.protocol === 'http:' && callback.hostname === 'localhost')) throw new Error('A URL de retorno do Gmail deve usar HTTPS (ou localhost em desenvolvimento).');
  key();
  return { ...settings, clientSecret: required('GMAIL_CLIENT_SECRET') };
}
async function googleJson(url: string, init?: RequestInit) {
  let response: Response;
  try { response = await fetch(url, { ...init, signal: AbortSignal.timeout(20000) }); }
  catch { throw new Error('O Google não respondeu. Tente novamente.'); }
  if (!response.ok) {
    if ([400, 401].includes(response.status)) throw new Error('A autorização do Gmail expirou ou é inválida. Conecte a conta novamente.');
    if (response.status === 403) throw new Error('O Google recusou o acesso. Verifique a Gmail API, a tela de consentimento e a permissão de leitura.');
    if (response.status === 429) throw new Error('Limite de consultas do Gmail atingido. Aguarde e tente novamente.');
    throw new Error(`Falha ao consultar o Gmail (HTTP ${response.status}).`);
  }
  return response.json();
}
function exchange(values: Record<string, string>) {
  return googleJson('https://oauth2.googleapis.com/token', { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams(values) });
}

export async function gmailConnectionStatus(request: Request) {
  const settings = await getGmailSettings(request);
  const missing = [
    !settings.clientId && 'gmail.client.id (Settings)',
    !settings.accountEmail && 'gmail.account.email (Settings)',
    !process.env.GMAIL_CLIENT_SECRET && 'GMAIL_CLIENT_SECRET (servidor)',
    !process.env.GMAIL_TOKEN_ENCRYPTION_SECRET && 'GMAIL_TOKEN_ENCRYPTION_SECRET (servidor)',
  ].filter(Boolean) as string[];
  const row = await tokenRow();
  let email: string | null = null;
  let connectionError: string | null = null;
  if (row) {
    try {
      const token = decodeToken(row.value);
      if (token.clientId !== settings.clientId || token.email !== settings.accountEmail) connectionError = 'A configuração mudou. Conecte a conta Gmail novamente.';
      else email = token.email;
    } catch (error) { connectionError = (error as Error).message; }
  }
  return { email, connected: Boolean(email), missing, connectionError, callbackUrl: settings.callbackUrl, accountEmail: settings.accountEmail };
}

export async function beginGmailOAuth(request: Request) {
  const user = await requireGmailAdmin(request, true);
  const settings = await config(request);
  const storage = oauthSession();
  const session = await storage.getSession();
  const state = randomBytes(32).toString('base64url');
  const verifier = randomBytes(48).toString('base64url');
  session.set('state', state);
  session.set('verifier', verifier);
  session.set('actor', user.email);
  session.set('expiresAt', Date.now() + 600000);
  const url = new URL('https://accounts.google.com/o/oauth2/v2/auth');
  url.search = new URLSearchParams({
    client_id: settings.clientId, redirect_uri: settings.callbackUrl, response_type: 'code',
    scope: GMAIL_SCOPE, access_type: 'offline', prompt: 'consent', state,
    login_hint: settings.accountEmail, code_challenge_method: 'S256',
    code_challenge: createHash('sha256').update(verifier).digest('base64url'),
  }).toString();
  return redirect(url.toString(), { headers: { 'Set-Cookie': await storage.commitSession(session) } });
}

export async function completeGmailOAuth(request: Request) {
  const user = await requireGmailAdmin(request);
  const storage = oauthSession();
  const session = await storage.getSession(request.headers.get('Cookie'));
  const headers = { 'Set-Cookie': await storage.destroySession(session) };
  const params = new URL(request.url).searchParams;
  if (!params.get('state') || params.get('state') !== session.get('state') || session.get('actor') !== user.email || !(session.get('expiresAt') > Date.now())) {
    return redirect(`${RETURN_PATH}?error=state`, { headers });
  }
  if (params.has('error')) return redirect(`${RETURN_PATH}?error=denied`, { headers });
  try {
    const settings = await config(request);
    const code = params.get('code');
    if (!code) throw new Error('missing code');
    const result = await exchange({ client_id: settings.clientId, client_secret: settings.clientSecret, redirect_uri: settings.callbackUrl, code, code_verifier: session.get('verifier'), grant_type: 'authorization_code' });
    if (!result.access_token || !result.refresh_token || !String(result.scope || '').split(' ').includes(GMAIL_SCOPE)) throw new Error('missing scope');
    const profile = await googleJson('https://gmail.googleapis.com/gmail/v1/users/me/profile', { headers: { Authorization: `Bearer ${result.access_token}` } });
    const email = String(profile.emailAddress || '').toLowerCase();
    if (email !== settings.accountEmail) return redirect(`${RETURN_PATH}?error=account`, { headers });
    await saveToken({ accessToken: result.access_token, refreshToken: result.refresh_token, expiresAt: Date.now() + Number(result.expires_in || 3600) * 1000, email, clientId: settings.clientId });
    return redirect(`${RETURN_PATH}?connected=1`, { headers });
  } catch { return redirect(`${RETURN_PATH}?error=oauth`, { headers }); }
}

async function accessToken() {
  const settings = await config();
  const row = await tokenRow();
  if (!row) throw new Error('Conecte a conta Gmail do Amodomio.');
  const token = decodeToken(row.value);
  if (token.email !== settings.accountEmail || token.clientId !== settings.clientId) throw new Error('A configuração mudou. Conecte a conta Gmail novamente.');
  if (token.expiresAt > Date.now() + 60000) return token.accessToken;
  const result = await exchange({ client_id: settings.clientId, client_secret: settings.clientSecret, refresh_token: token.refreshToken, grant_type: 'refresh_token' });
  if (!result.access_token) throw new Error('Reconecte o Gmail para renovar a autorização.');
  await saveToken({ ...token, accessToken: result.access_token, refreshToken: result.refresh_token || token.refreshToken, expiresAt: Date.now() + Number(result.expires_in || 3600) * 1000 });
  return result.access_token as string;
}
function api(path: string, token: string) {
  return googleJson(`https://gmail.googleapis.com/gmail/v1/users/me/${path}`, { headers: { Authorization: `Bearer ${token}` } });
}
export function xmlAttachments(part?: Part): Part[] {
  if (!part) return [];
  return [ ...(/\.xml$/i.test(part.filename || '') ? [part] : []), ...(part.parts || []).flatMap(xmlAttachments) ];
}
export async function searchGmailInvoices(query: string, pageToken = '') {
  if (query.length > 500 || pageToken.length > 2000) throw new Error('Busca inválida.');
  const token = await accessToken();
  const params = new URLSearchParams({ q: `${query.trim() || DEFAULT_GMAIL_QUERY} has:attachment filename:xml`, maxResults: '10' });
  if (pageToken) params.set('pageToken', pageToken);
  const result = await api(`messages?${params}`, token);
  // A failed detail request fails the page, rather than hiding potentially relevant invoices.
  const messages: Message[] = await Promise.all((result.messages || []).map((message: { id: string }) => api(`messages/${encodeURIComponent(message.id)}?format=full`, token)));
  const invoices = messages.flatMap(message => {
    const header = (name: string) => message.payload?.headers?.find(item => item.name.toLowerCase() === name.toLowerCase())?.value || '';
    return xmlAttachments(message.payload).map(part => ({
      messageId: message.id, partId: part.partId || '', fileName: part.filename || 'nota.xml',
      size: part.body?.size || 0, subject: header('Subject'), from: header('From'),
      receivedAt: message.internalDate ? new Date(Number(message.internalDate)).toISOString() : null,
    }));
  });
  return { invoices, nextPageToken: String(result.nextPageToken || '') };
}
export async function downloadGmailInvoice(messageId: string, partId: string) {
  if (!/^[a-zA-Z0-9_-]{1,200}$/.test(messageId) || !/^[\d.]{0,100}$/.test(partId)) throw new Error('Anexo inválido.');
  const token = await accessToken();
  const message: Message = await api(`messages/${encodeURIComponent(messageId)}?format=full`, token);
  const part = xmlAttachments(message.payload).find(item => (item.partId || '') === partId);
  if (!part?.body || (part.body.size || 0) > MAX_NFE_BYTES) throw new Error('Anexo XML não encontrado ou maior que 5 MB.');
  const body = part.body.attachmentId
    ? await api(`messages/${encodeURIComponent(messageId)}/attachments/${encodeURIComponent(part.body.attachmentId)}`, token)
    : part.body;
  const buffer = Buffer.from(body.data || '', 'base64url');
  if (!buffer.length || buffer.length > MAX_NFE_BYTES) throw new Error('Anexo vazio ou maior que 5 MB.');
  return { fileName: part.filename || 'nota.xml', buffer };
}
export async function disconnectGmail() {
  await prisma.setting.deleteMany({ where: { context: GMAIL_CONTEXT, name: TOKEN_NAME } });
}
