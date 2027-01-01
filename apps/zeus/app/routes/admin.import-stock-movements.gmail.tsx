import { defer, json, redirect, type ActionFunctionArgs, type LoaderFunctionArgs } from '@remix-run/node';
import { randomUUID } from 'node:crypto';
import { Await, Form, Link, useActionData, useFetcher, useLoaderData, useNavigation, type ShouldRevalidateFunction } from '@remix-run/react';
import { Suspense } from 'react';
import { Mail, Search } from 'lucide-react';
import { Button } from '~/components/ui/button';
import { Input } from '~/components/ui/input';
import { Label } from '~/components/ui/label';
import { Badge } from '~/components/ui/badge';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '~/components/ui/table';
import { beginGmailOAuth, DEFAULT_GMAIL_QUERY, disconnectGmail, gmailConnectionStatus, requireGmailAdmin, searchGmailInvoices } from '~/domain/stock-movement/gmail.server';
import { annotateGmailInvoices, createBatchFromGmailInvoice, type GmailAttachment, type GmailBatch } from '~/domain/stock-movement/gmail-import.server';

type BatchAnnotation = GmailAttachment & { batch: GmailBatch | null };
type GmailActionData = { intent: 'gmail-import' | 'gmail-status' | 'connection'; batches?: BatchAnnotation[]; message?: string; error?: string };

export const shouldRevalidate: ShouldRevalidateFunction = ({ actionResult, currentUrl, nextUrl, defaultShouldRevalidate }) => {
  // These actions return fresh database statuses while retaining the Gmail search results.
  if (currentUrl.href === nextUrl.href && ['gmail-import', 'gmail-status'].includes(actionResult?.intent)) return false;
  return defaultShouldRevalidate;
};

function parseAttachments(value: FormDataEntryValue | null): GmailAttachment[] {
  const parsed: unknown = JSON.parse(String(value || '[]'));
  if (!Array.isArray(parsed) || parsed.length > 200) throw new Error('Lista de anexos inválida. Atualize a busca.');
  return parsed.map(item => {
    if (!item || typeof item.messageId !== 'string' || !/^[a-zA-Z0-9_-]{1,200}$/.test(item.messageId)
      || typeof item.partId !== 'string' || !/^[\d.]{0,100}$/.test(item.partId)
      || typeof item.fileName !== 'string' || item.fileName.length > 500) throw new Error('Anexo inválido. Atualize a busca.');
    return { messageId: item.messageId, partId: item.partId, fileName: item.fileName };
  });
}

export async function loader({ request }: LoaderFunctionArgs) {
  await requireGmailAdmin(request);
  const url = new URL(request.url);
  const connection = await gmailConnectionStatus(request);
  const query = url.searchParams.get('q') || DEFAULT_GMAIL_QUERY;
  const pageToken = url.searchParams.get('pageToken') || '';
  const results = connection.connected && url.searchParams.get('search') === '1'
    ? searchGmailInvoices(query, pageToken).then(async data => ({ ...data, invoices: await annotateGmailInvoices(data.invoices, connection.email || undefined), error: null as string | null })).catch(error => ({ invoices: [], nextPageToken: '', error: (error as Error).message }))
    : Promise.resolve(null);
  return defer({ connection, query, pageToken, searchId: randomUUID(), results, oauthError: url.searchParams.get('error'), justConnected: url.searchParams.get('connected') === '1' }, { headers: { 'Cache-Control': 'no-store' } });
}

export async function action({ request }: ActionFunctionArgs) {
  const user = await requireGmailAdmin(request, true);
  const form = await request.formData();
  const intent = form.get('_action') === 'import' ? 'gmail-import' : form.get('_action') === 'status' ? 'gmail-status' : 'connection';
  try {
    switch (form.get('_action')) {
      case 'connect': return await beginGmailOAuth(request);
      case 'disconnect':
        await disconnectGmail();
        return redirect('/admin/import-stock-movements/gmail');
      case 'import': {
        const attachments = parseAttachments(form.get('invoices'));
        const result = await createBatchFromGmailInvoice(String(form.get('messageId') || ''), String(form.get('partId') || ''), user.email);
        return json<GmailActionData>({ intent, batches: await annotateGmailInvoices(attachments), message: result.alreadyExists ? 'Este anexo já possui um lote. Nenhum lote duplicado foi criado.' : 'Lote criado em rascunho. Você pode continuar criando os próximos lotes nesta busca.' }, { headers: { 'Cache-Control': 'no-store' } });
      }
      case 'status': return json<GmailActionData>({ intent, batches: await annotateGmailInvoices(parseAttachments(form.get('invoices'))), message: 'Situação dos lotes atualizada sem consultar o Gmail.' }, { headers: { 'Cache-Control': 'no-store' } });
      default: return json<GmailActionData>({ intent, error: 'Ação inválida.' }, { status: 400 });
    }
  } catch (error) {
    if (error instanceof Response) throw error;
    // Provider and XML errors are safe, curated messages; never expose DB or token errors.
    const message = error instanceof Error && !('code' in error) ? error.message : 'Não foi possível criar o lote. Tente novamente.';
    let batches: BatchAnnotation[] | undefined;
    if (intent !== 'connection') {
      try { batches = await annotateGmailInvoices(parseAttachments(form.get('invoices'))); } catch { /* Keep the original error if database status is unavailable. */ }
    }
    return json<GmailActionData>({ intent, error: message, batches }, { status: 400, headers: { 'Cache-Control': 'no-store' } });
  }
}

const oauthErrors: Record<string, string> = {
  state: 'A conexão expirou ou foi iniciada em outra sessão. Tente conectar novamente.',
  denied: 'A autorização foi cancelada no Google.',
  account: 'A conta escolhida não corresponde a gmail.account.email. Conecte o Gmail configurado para o Amodomio.',
  oauth: 'Não foi possível concluir a conexão. Confira as credenciais, a URL de retorno, os usuários de teste e a permissão gmail.readonly no Google Cloud.',
};

export function gmailBatchLabel(batch: GmailBatch | null) {
  if (!batch) return 'Sem lote';
  if (batch.movementCount > 0) return batch.status === 'imported' ? 'Importado no estoque' : 'Parcialmente importado';
  if (batch.status === 'rolled_back') return 'Estornado';
  if (batch.status === 'archived') return 'Arquivado';
  if (batch.importStatus === 'importing') return 'Importação em andamento';
  if (batch.importStatus === 'failed') return 'Falha no lançamento';
  if (batch.status === 'draft') return 'Rascunho';
  return 'Lote criado · sem movimentos';
}

type InvoiceRow = BatchAnnotation & { subject: string; from: string; receivedAt: string | null; size: number };

function GmailInvoiceTable({ invoices }: { invoices: InvoiceRow[] }) {
  const fetcher = useFetcher<typeof action>();
  const busy = fetcher.state !== 'idle';
  const attachments = JSON.stringify(invoices.map(({ messageId, partId, fileName }) => ({ messageId, partId, fileName })));
  const annotations = fetcher.data?.batches;
  const error = fetcher.data?.error;
  if (!invoices.length) return <p className="text-sm text-slate-600">Nenhum anexo XML encontrado nesta página. Ajuste a busca ou avance para a próxima página, se disponível.</p>;
  return <div className="space-y-3">
    <div className="flex flex-wrap items-center justify-between gap-2">
      <p className="text-sm text-slate-600">Criar um lote salva um rascunho para revisão. O estoque só muda após a confirmação no lote.</p>
      <fetcher.Form method="post">
        <input type="hidden" name="invoices" value={attachments} />
        <Button name="_action" value="status" variant="outline" disabled={busy}>Atualizar situação dos lotes</Button>
      </fetcher.Form>
    </div>
    {error && <p role="alert" className="rounded-md bg-red-50 p-3 text-sm text-red-800">{error}</p>}
    {!error && fetcher.data?.message && <p role="status" className="rounded-md bg-emerald-50 p-3 text-sm text-emerald-800">{fetcher.data.message}</p>}
    <Table>
      <TableHeader><TableRow><TableHead>E-mail / remetente</TableHead><TableHead>Recebido em</TableHead><TableHead>Anexo</TableHead><TableHead>Situação</TableHead><TableHead><span className="sr-only">Ação</span></TableHead></TableRow></TableHeader>
      <TableBody>{invoices.map(invoice => {
        const annotation = annotations?.find(item => item.messageId === invoice.messageId && item.partId === invoice.partId);
        const batch = annotation ? annotation.batch : invoice.batch;
        const creating = busy && fetcher.formData?.get('_action') === 'import' && fetcher.formData?.get('messageId') === invoice.messageId && fetcher.formData?.get('partId') === invoice.partId;
        return <TableRow key={`${invoice.messageId}:${invoice.partId}`}>
          <TableCell className="max-w-xs break-words"><p className="font-medium">{invoice.subject || '(sem assunto)'}</p><p className="text-xs text-slate-500">{invoice.from}</p></TableCell>
          <TableCell>{invoice.receivedAt ? new Date(invoice.receivedAt).toLocaleDateString('pt-BR', { timeZone: 'America/Sao_Paulo' }) : '—'}</TableCell>
          <TableCell className="break-all">{invoice.fileName}<span className="block text-xs text-slate-500">{Math.ceil(invoice.size / 1024)} KB</span></TableCell>
          <TableCell><Badge variant="outline">{gmailBatchLabel(batch)}</Badge>{batch && <p className="mt-1 max-w-xs text-xs text-slate-500">{batch.name}</p>}</TableCell>
          <TableCell>{batch ? <Button variant="outline" asChild><Link to={`/admin/import-stock-movements/${batch.id}`} target="_blank" rel="noreferrer">Abrir lote<span className="sr-only"> em nova aba</span></Link></Button> : <fetcher.Form method="post">
            <input type="hidden" name="invoices" value={attachments} />
            <input type="hidden" name="messageId" value={invoice.messageId} />
            <input type="hidden" name="partId" value={invoice.partId} />
            <Button name="_action" value="import" variant="outline" disabled={busy || invoice.size > 5 * 1024 * 1024}>{creating ? 'Criando rascunho…' : 'Criar lote em rascunho'}</Button>
          </fetcher.Form>}</TableCell>
        </TableRow>;
      })}</TableBody>
    </Table>
  </div>;
}

export default function GmailInvoicesRoute() {
  const { connection, query, searchId, results, oauthError, justConnected } = useLoaderData<typeof loader>();
  const actionData = useActionData<typeof action>();
  const navigation = useNavigation();
  const busy = navigation.state !== 'idle';
  const error = actionData?.error || (oauthError ? oauthErrors[oauthError] : '') || connection.connectionError;
  return (
    <div className="space-y-6">
      <div className="space-y-2">
        <h2 className="flex items-center gap-2 text-lg font-semibold"><Mail className="h-5 w-5" /> Notas fiscais do Gmail</h2>
        <p className="text-sm text-slate-600">Busque anexos XML de NF-e e crie um lote para revisar antes de lançar no estoque. PDFs, imagens, arquivos ZIP e links de notas ainda precisam ser importados pelo fluxo manual.</p>
      </div>
      {error && <p role="alert" className="rounded-md border border-red-200 bg-red-50 p-3 text-sm text-red-800">{error}</p>}
      {justConnected && connection.connected && <p role="status" className="rounded-md bg-emerald-50 p-3 text-sm text-emerald-800">Gmail conectado. Busque as notas fiscais abaixo.</p>}
      <section className="space-y-3 rounded-lg border p-4">
        <p className="text-sm">{connection.connected ? `Conta conectada: ${connection.email}` : 'Conecte a conta Gmail que recebe as notas fiscais do Amodomio.'}</p>
        <p className="text-sm text-slate-600">A autorização permite ler e-mails e anexos. A integração não envia, altera ou exclui mensagens. Ao desconectar, a autorização salva no Amodomio é removida; o acesso também pode ser revogado na sua conta Google.</p>
        {connection.missing.length > 0 && (
          <div className="space-y-2 text-sm text-amber-900">
            <p>Configuração pendente: {connection.missing.join(', ')}.</p>
            <Link className="underline" to="/admin/administracao/settings">Abrir Administração → Settings</Link>
          </div>
        )}
        <p className="break-all text-xs text-slate-500">No Google Cloud, crie um cliente OAuth do tipo Aplicativo da Web e cadastre esta URI de redirecionamento: {connection.callbackUrl}. Autorize o escopo gmail.readonly e, se o app estiver em teste, adicione a conta {connection.accountEmail || 'do Amodomio'} como usuário de teste.</p>
        <Form method="post" className="flex flex-wrap gap-2">
          <Button name="_action" value="connect" disabled={busy || connection.missing.length > 0}>{connection.connected ? 'Reconectar Gmail' : 'Conectar Gmail'}</Button>
          {(connection.connected || connection.connectionError) && <Button name="_action" value="disconnect" variant="outline" disabled={busy}>Desconectar</Button>}
        </Form>
      </section>
      <Form method="get" className="space-y-2">
        <input type="hidden" name="search" value="1" />
        <Label htmlFor="gmail-query">Buscar no Gmail</Label>
        <div className="flex flex-col gap-2 sm:flex-row">
          <Input id="gmail-query" name="q" defaultValue={query} maxLength={500} className="flex-1" />
          <Button type="submit" disabled={!connection.connected || busy}><Search className="mr-2 h-4 w-4" />{busy ? 'Aguarde…' : 'Buscar notas'}</Button>
        </div>
        <p className="text-xs text-slate-500">Use filtros do Gmail, como from:fornecedor@email.com, after:2026/12/01 ou newer_than:30d. São consultados 10 e-mails por página, somente com anexos XML.</p>
      </Form>
      <Suspense key={searchId} fallback={<p role="status" className="text-sm">Buscando anexos no Gmail…</p>}>
        <Await resolve={results} errorElement={<p role="alert">Não foi possível buscar as notas. Tente novamente.</p>}>
          {result => result && (
            <div className="space-y-4">
              {result.error ? <p role="alert" className="text-sm text-red-700">{result.error}</p> : <>
                <GmailInvoiceTable key={searchId} invoices={result.invoices} />
                {result.nextPageToken && <Button variant="outline" asChild><Link to={`?${new URLSearchParams({ search: '1', q: query, pageToken: result.nextPageToken })}`}>Próxima página</Link></Button>}
              </>}
            </div>
          )}
        </Await>
      </Suspense>
    </div>
  );
}
