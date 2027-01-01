import prisma from '~/lib/prisma/client.server';

export const GMAIL_CONTEXT = 'stock-gmail';
const defaults = {
  'gmail.client.id': '',
  'gmail.account.email': '',
};

export async function ensureGmailSettings() {
  await prisma.setting.deleteMany({
    where: { context: GMAIL_CONTEXT, name: 'gmail.callback.url' },
  });
  return Promise.all(Object.entries(defaults).map(async ([name, value]) => {
    const current = await prisma.setting.findFirst({ where: { context: GMAIL_CONTEXT, name }, orderBy: { createdAt: 'desc' } });
    return current || prisma.setting.create({ data: { context: GMAIL_CONTEXT, name, type: 'string', value, createdAt: new Date() } });
  }));
}

export async function getGmailSettings(request?: Request) {
  const rows = await ensureGmailSettings();
  const value = (name: keyof typeof defaults) => rows.find(row => row.name === name)?.value.trim() || '';
  return {
    clientId: value('gmail.client.id') || process.env.GMAIL_CLIENT_ID?.trim() || '',
    // OAuth uses the same origin as the current Zeus session, including the local port.
    // Legacy gmail.callback.url rows are intentionally ignored.
    callbackUrl: new URL('/auth/gmail/callback', request?.url || 'https://zeus.amodomio.com.br').toString(),
    accountEmail: value('gmail.account.email').toLowerCase(),
  };
}
