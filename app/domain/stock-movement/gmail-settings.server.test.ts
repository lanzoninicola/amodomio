import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({ find: vi.fn(), create: vi.fn(), remove: vi.fn() }));
vi.mock('~/lib/prisma/client.server', () => ({ default: { setting: { findFirst: mocks.find, create: mocks.create, deleteMany: mocks.remove } } }));
import { getGmailSettings } from './gmail-settings.server';

beforeEach(() => {
  vi.resetAllMocks();
  mocks.find.mockImplementation(({ where }: { where: { name: string } }) => Promise.resolve({
    name: where.name,
    value: where.name === 'gmail.client.id' ? 'client-id' : 'invoices@example.com',
  }));
});

describe('automatic Gmail callback', () => {
  it.each([
    ['http://localhost:3001/admin/import-stock-movements/gmail', 'http://localhost:3001/auth/gmail/callback'],
    ['http://localhost:4000/admin/import-stock-movements/gmail?q=test', 'http://localhost:4000/auth/gmail/callback'],
    ['https://zeus.amodomio.com.br/admin/import-stock-movements/gmail', 'https://zeus.amodomio.com.br/auth/gmail/callback'],
    ['https://preview.example.com/auth/gmail/callback?code=code&state=state', 'https://preview.example.com/auth/gmail/callback'],
  ])('uses the current origin for %s', async (url, expected) => {
    const result = await getGmailSettings(new Request(url));
    expect(result.callbackUrl).toBe(expected);
    expect(result.clientId).toBe('client-id');
    expect(result.accountEmail).toBe('invoices@example.com');
  });

  it('never reads or creates the obsolete database callback setting', async () => {
    await getGmailSettings(new Request('http://localhost:3001/'));
    expect(mocks.remove).toHaveBeenCalledTimes(1);
    expect(mocks.remove).toHaveBeenCalledWith({ where: { context: 'stock-gmail', name: 'gmail.callback.url' } });
    expect(mocks.find.mock.calls.map(([input]) => input.where.name)).toEqual(['gmail.client.id', 'gmail.account.email']);
    expect(mocks.create).not.toHaveBeenCalled();
  });
});
