import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
const mocks = vi.hoisted(() => ({ auth: vi.fn(), account: vi.fn(), settings: vi.fn(), find: vi.fn(), create: vi.fn(), update: vi.fn(), remove: vi.fn() }));
vi.mock('~/domain/auth/google.server', () => ({ authenticator: { isAuthenticated: mocks.auth } }));
vi.mock('./gmail-settings.server', () => ({ GMAIL_CONTEXT: 'stock-gmail', getGmailSettings: mocks.settings }));
vi.mock('~/lib/prisma/client.server', () => ({ default: { setting: { findFirst: mocks.find, create: mocks.create, update: mocks.update, deleteMany: mocks.remove }, userAccess: { findFirst: mocks.account } } }));
import { beginGmailOAuth, completeGmailOAuth, disconnectGmail, downloadGmailInvoice, GMAIL_SCOPE, gmailConnectionStatus, requireGmailAdmin, searchGmailInvoices, xmlAttachments } from './gmail.server';

const origin = 'http://localhost:3000';
const request = () => new Request(`${origin}/admin/import-stock-movements/gmail`, { method: 'POST', headers: { Origin: origin } });
let fetchMock: ReturnType<typeof vi.fn>;
const response = (value: unknown) => new Response(JSON.stringify(value), { headers: { 'Content-Type': 'application/json' } });

beforeEach(() => {
  vi.resetAllMocks();
  vi.stubEnv('GMAIL_TOKEN_ENCRYPTION_SECRET', 'test-encryption-secret-not-production');
  vi.stubEnv('GMAIL_CLIENT_SECRET', 'test-client-secret');
  mocks.auth.mockResolvedValue({ email: 'admin@example.com', roles: ['admin'] });
  mocks.account.mockResolvedValue({ id: 'user-admin', email: 'admin@example.com', name: 'Admin', roles: ['admin'], isActive: true });
  mocks.settings.mockResolvedValue({ clientId: 'client-id', callbackUrl: `${origin}/auth/gmail/callback`, accountEmail: 'invoices@example.com' });
  mocks.find.mockResolvedValue(null);
  fetchMock = vi.fn();
  vi.stubGlobal('fetch', fetchMock);
});
afterEach(() => { vi.unstubAllGlobals(); vi.unstubAllEnvs(); });

async function callback(email = 'invoices@example.com', scope = GMAIL_SCOPE) {
  const start = await beginGmailOAuth(request());
  const url = new URL(start.headers.get('Location')!);
  const cookie = start.headers.get('Set-Cookie')!.split(';')[0];
  fetchMock.mockResolvedValueOnce(response({ access_token: 'access-secret', refresh_token: 'refresh-secret', expires_in: 3600, scope }))
    .mockResolvedValueOnce(response({ emailAddress: email }));
  const result = await completeGmailOAuth(new Request(`${origin}/auth/gmail/callback?code=code&state=${url.searchParams.get('state')}`, { headers: { Cookie: cookie } }));
  return { result, start };
}
async function connected() {
  await callback();
  const saved = mocks.create.mock.calls[0][0].data;
  mocks.find.mockResolvedValue({ id: 'token', value: saved.value });
  fetchMock.mockReset();
}

describe('Gmail OAuth and API boundary', () => {
  it('requires an administrator and same-origin POST for mutations', async () => {
    mocks.auth.mockResolvedValueOnce(null);
    await expect(requireGmailAdmin(request())).rejects.toMatchObject({ status: 302 });
    mocks.auth.mockResolvedValueOnce({ email: 'operator@example.com', roles: [] });
    mocks.account.mockResolvedValueOnce({ id: 'operator', email: 'operator@example.com', roles: ['user'], isActive: true });
    await expect(requireGmailAdmin(request())).rejects.toMatchObject({ status: 403 });
    await expect(requireGmailAdmin(new Request(`${origin}/x`, { headers: { Origin: 'https://other.example' } }), true)).rejects.toMatchObject({ status: 403 });
  });
  it('accepts current database administration even when the login cookie has no roles', async () => {
    mocks.auth.mockResolvedValue({ email: ' ADMIN@example.com ', roles: [] });
    mocks.account.mockResolvedValue({ id: 'current-admin', email: 'admin@example.com', name: 'Admin', roles: ['superAdmin'], isActive: true });
    expect(await requireGmailAdmin(request())).toMatchObject({ id: 'current-admin', email: 'admin@example.com', roles: ['superAdmin'] });
    expect(mocks.account).toHaveBeenCalledWith(expect.objectContaining({ where: { email: { equals: 'admin@example.com', mode: 'insensitive' } } }));
  });
  it('uses the authenticated account ID rather than another account with the same claimed email', async () => {
    mocks.auth.mockResolvedValue({ id: 'user-id', email: 'admin@example.com', roles: ['admin'] });
    await requireGmailAdmin(request());
    expect(mocks.account).toHaveBeenCalledWith(expect.objectContaining({ where: { id: 'user-id' } }));
  });
  it.each([
    null,
    { id: 'old-admin', roles: ['superAdmin'], isActive: false },
    { id: 'old-admin', roles: ['user'], isActive: true },
    { id: 'operator', roles: ['kdsAdmin'], isActive: true },
  ])('rejects revoked or missing database administration despite an old admin cookie: %j', async account => {
    mocks.account.mockResolvedValue(account);
    await expect(requireGmailAdmin(request())).rejects.toMatchObject({ status: 403 });
    expect(fetchMock).not.toHaveBeenCalled();
  });
  it('requests only Gmail read access with offline tokens, state and PKCE', async () => {
    const result = await beginGmailOAuth(request());
    const url = new URL(result.headers.get('Location')!);
    expect(url.searchParams.get('scope')).toBe(GMAIL_SCOPE);
    expect(url.searchParams.get('access_type')).toBe('offline');
    expect(url.searchParams.get('login_hint')).toBe('invoices@example.com');
    expect(url.searchParams.get('code_challenge_method')).toBe('S256');
    expect(result.headers.get('Set-Cookie')).toContain('HttpOnly');
    expect(mocks.settings.mock.calls[0][0].url).toBe(request().url);
  });
  it('rejects invalid OAuth state without exchanging tokens', async () => {
    const result = await completeGmailOAuth(new Request(`${origin}/auth/gmail/callback?code=bad&state=bad`));
    expect(result.headers.get('Location')).toContain('error=state');
    expect(fetchMock).not.toHaveBeenCalled();
  });
  it('binds the OAuth callback to the initiating administrator', async () => {
    const start = await beginGmailOAuth(request());
    mocks.auth.mockResolvedValue({ email: 'another@example.com', roles: ['admin'] });
    mocks.account.mockResolvedValue({ id: 'another', email: 'another@example.com', roles: ['admin'], isActive: true });
    const state = new URL(start.headers.get('Location')!).searchParams.get('state');
    const result = await completeGmailOAuth(new Request(`${origin}/auth/gmail/callback?code=code&state=${state}`, { headers: { Cookie: start.headers.get('Set-Cookie')!.split(';')[0] } }));
    expect(result.headers.get('Location')).toContain('error=state');
    expect(fetchMock).not.toHaveBeenCalled();
  });
  it('encrypts stored tokens and returns no credentials through the status payload', async () => {
    const { result } = await callback();
    expect(result.headers.get('Location')).toContain('connected=1');
    expect(mocks.settings.mock.calls[1][0].url).toContain('/auth/gmail/callback?');
    const saved = mocks.create.mock.calls[0][0].data;
    expect(saved.value).not.toContain('secret');
    mocks.find.mockResolvedValue({ id: 'token', value: saved.value });
    const status = await gmailConnectionStatus(request());
    expect(status).toMatchObject({ connected: true, email: 'invoices@example.com' });
    expect(JSON.stringify(status)).not.toContain('access-secret');
    expect(JSON.stringify(status)).not.toContain('refresh-secret');
  });
  it('does not replace the saved connection when the wrong mailbox is selected', async () => {
    const { result } = await callback('wrong@example.com');
    expect(result.headers.get('Location')).toContain('error=account');
    expect(mocks.create).not.toHaveBeenCalled();
    expect(mocks.update).not.toHaveBeenCalled();
  });
  it('does not persist tokens without the read scope', async () => {
    const { result } = await callback('invoices@example.com', 'openid');
    expect(result.headers.get('Location')).toContain('error=oauth');
    expect(mocks.create).not.toHaveBeenCalled();
  });
  it('renews expired access tokens on the server', async () => {
    await connected();
    const now = Date.now();
    vi.spyOn(Date, 'now').mockReturnValue(now + 4000000);
    fetchMock.mockResolvedValueOnce(response({ access_token: 'renewed', expires_in: 3600 }))
      .mockResolvedValueOnce(response({ messages: [] }));
    try {
      await searchGmailInvoices('newer_than:30d');
      expect(fetchMock.mock.calls[0][0]).toContain('oauth2.googleapis.com/token');
      expect(mocks.update).toHaveBeenCalled();
      expect(fetchMock.mock.calls[1][1].headers.Authorization).toBe('Bearer renewed');
    } finally { vi.restoreAllMocks(); }
  });
  it('paginates a bounded search and extracts XML files from nested MIME parts', async () => {
    await connected();
    fetchMock.mockResolvedValueOnce(response({ messages: [{ id: 'abc' }], nextPageToken: 'next' }))
      .mockResolvedValueOnce(response({ id: 'abc', payload: { headers: [{ name: 'Subject', value: 'NF-e 42' }], parts: [{ parts: [{ partId: '1.0', filename: 'nota.XML', body: { size: 100 } }] }, { partId: '2', filename: 'danfe.pdf' }] } }));
    const result = await searchGmailInvoices('from:vendor@example.com', 'page');
    expect(result.nextPageToken).toBe('next');
    expect(result.invoices).toEqual([expect.objectContaining({ messageId: 'abc', partId: '1.0', fileName: 'nota.XML', subject: 'NF-e 42' })]);
    const url = new URL(fetchMock.mock.calls[0][0]);
    expect(url.searchParams.get('maxResults')).toBe('10');
    expect(url.searchParams.get('pageToken')).toBe('page');
    expect(url.searchParams.get('q')).toContain('filename:xml');
  });
  it('retrieves inline and separately stored attachments using server-fetched metadata', async () => {
    await connected();
    fetchMock.mockResolvedValueOnce(response({ id: 'abc', payload: { parts: [{ partId: '1', filename: 'nota.xml', body: { size: 5, data: Buffer.from('hello').toString('base64url') } }] } }));
    expect((await downloadGmailInvoice('abc', '1')).buffer.toString()).toBe('hello');
    fetchMock.mockResolvedValueOnce(response({ id: 'abc', payload: { parts: [{ partId: '1', filename: 'nota.xml', body: { size: 5, attachmentId: 'attachment' } }] } }))
      .mockResolvedValueOnce(response({ data: Buffer.from('world').toString('base64url') }));
    expect((await downloadGmailInvoice('abc', '1')).buffer.toString()).toBe('world');
    expect(fetchMock.mock.calls[2][0]).toContain('/messages/abc/attachments/attachment');
  });
  it('rejects forged identifiers, missing parts, and oversized attachments', async () => {
    await expect(downloadGmailInvoice('../profile', '1')).rejects.toThrow('Anexo inválido');
    expect(fetchMock).not.toHaveBeenCalled();
    await connected();
    fetchMock.mockResolvedValueOnce(response({ payload: { parts: [{ partId: '1', filename: 'nota.xml', body: { size: 6000000, attachmentId: 'large' } }] } }));
    await expect(downloadGmailInvoice('abc', '1')).rejects.toThrow('5 MB');
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });
  it('surfaces permission failures and never returns provider response bodies', async () => {
    await connected();
    fetchMock.mockResolvedValueOnce(new Response('provider-secret-error', { status: 403 }));
    await expect(searchGmailInvoices('')).rejects.toThrow('O Google recusou');
  });
  it('removes only the saved Gmail authorization on disconnect', async () => {
    await disconnectGmail();
    expect(mocks.remove).toHaveBeenCalledWith({ where: { context: 'stock-gmail', name: 'gmail.oauth.encrypted' } });
    expect(xmlAttachments({ parts: [{ filename: 'danfe.pdf' }] })).toEqual([]);
  });
});
