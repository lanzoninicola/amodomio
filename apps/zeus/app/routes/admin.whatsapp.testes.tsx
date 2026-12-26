import { json, redirect, type ActionFunctionArgs, type LoaderFunctionArgs } from "@remix-run/node";
import { Form, useActionData, useLoaderData, useNavigation } from "@remix-run/react";
import { useState } from "react";
import { Button } from "~/components/ui/button";
import { Input } from "~/components/ui/input";
import { Label } from "~/components/ui/label";
import { Textarea } from "~/components/ui/textarea";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "~/components/ui/select";
import { authenticator } from "~/domain/auth/google.server";
import { isAllowedRequestOrigin } from "~/domain/security/origin.server";
import { getWhatsappProvider, parseWhatsappProvider } from "~/domain/whatsapp/whatsapp-settings.server";
import { getWhatsappConnection } from "~/domain/whatsapp/whatsapp-provider.server";
import { WHATSAPP_PROVIDER_LABELS, type WhatsappProvider } from "~/domain/whatsapp/whatsapp-provider";
import { sendTextMessage, sendVideoMessage, sendImageMessage } from "~/domain/z-api/zapi.service.server";
import { enforceRateLimit } from "~/domain/z-api/route-helpers.server";

function canTest(user: { roles?: string[] }) {
  return user.roles?.some(role => role === "admin" || role === "superAdmin");
}
export async function loader({ request }: LoaderFunctionArgs) {
  const user = await authenticator.isAuthenticated(request);
  if (!user) throw redirect("/login");
  if (!canTest(user)) throw new Response("Somente administradores podem testar providers.", { status: 403 });
  return json({ activeProvider: await getWhatsappProvider() }, { headers: { "Cache-Control": "no-store" } });
}
export async function action({ request }: ActionFunctionArgs) {
  const respond = (data: { ok: boolean; provider?: WhatsappProvider; intent?: string; result?: unknown; error?: string }, status = 200) =>
    json(data, { status, headers: { "Cache-Control": "no-store" } });
  if (request.method !== "POST") return respond({ ok: false, error: "Método não permitido." }, 405);
  if (!isAllowedRequestOrigin(request)) return respond({ ok: false, error: "Origem inválida." }, 403);
  const user = await authenticator.isAuthenticated(request);
  if (!user) return respond({ ok: false, error: "Entre novamente para testar." }, 401);
  if (!canTest(user)) return respond({ ok: false, error: "Somente administradores podem testar providers." }, 403);
  const limited = enforceRateLimit(request, 10, "whatsapp-provider-tests");
  if (limited) {
    const response = respond({ ok: false, error: "Muitos testes em sequência. Aguarde antes de tentar novamente." }, 429);
    response.headers.set("Retry-After", limited.headers.get("Retry-After") || "60");
    return response;
  }
  const form = await request.formData();
  const intent = String(form.get("_intent") || "");
  let provider: WhatsappProvider | undefined;
  try {
    provider = parseWhatsappProvider(String(form.get("provider") || ""));
    const options = { provider, timeoutMs: 15_000 };
    if (intent === "connection") return respond({ ok: true, provider, intent, result: await getWhatsappConnection(options) });
    const phone = String(form.get("phone") || "");
    let result;
    if (intent === "send-text") {
      result = await sendTextMessage({ phone, message: String(form.get("message") || "") }, { ...options, crmSource: "whatsapp-provider-test" });
    } else if (intent === "send-video" || intent === "send-image") {
      const media = String(form.get("media") || "");
      const caption = String(form.get("caption") || "");
      const rawDelay = String(form.get("delayMessage") || "");
      const payload = { phone, caption, viewOnce: form.get("viewOnce") === "on", delayMessage: rawDelay ? Number(rawDelay) : undefined };
      result = intent === "send-video" ? await sendVideoMessage({ ...payload, video: media }, options) : await sendImageMessage({ ...payload, image: media }, options);
    } else return respond({ ok: false, provider, intent, error: "Operação inválida." }, 400);
    return respond({ ok: true, provider, intent, result });
  } catch (error) {
    // Provider errors can contain token-bearing URLs and payloads. Return only safe diagnostics.
    const known = error as { status?: number; path?: string; message?: string; body?: { code?: string; trackingId?: string; status?: string } };
    const safeMessage = known.path?.startsWith("/instances/") ? "Falha na Z-API. Verifique as credenciais e a conexão." : known.status ? known.message : "Não foi possível concluir o teste.";
    return respond({ ok: false, provider, intent, error: safeMessage, result: known.body ? { code: known.body.code, trackingId: known.body.trackingId, status: known.body.status } : undefined }, known.status && known.status >= 400 && known.status < 600 ? known.status : 502);
  }
}

export default function WhatsappProviderTests() {
  const { activeProvider } = useLoaderData<typeof loader>();
  const result = useActionData<typeof action>();
  const navigation = useNavigation();
  const [provider, setProvider] = useState<WhatsappProvider>(activeProvider);
  const [operation, setOperation] = useState("send-text");
  const pending = navigation.state !== "idle";
  const media = operation === "send-image" || operation === "send-video";
  return (
    <div className="flex max-w-3xl flex-col gap-5 py-4">
      <header className="space-y-1">
        <h2 className="text-xl font-semibold">Testar WhatsApp</h2>
        <p className="text-sm text-muted-foreground">Provider ativo no sistema: <strong>{WHATSAPP_PROVIDER_LABELS[activeProvider]}</strong>.</p>
        <p className="text-sm text-muted-foreground">Escolha um provider para este teste. A configuração geral permanece a mesma.</p>
      </header>
      <Form method="post" className="space-y-4 rounded-2xl border bg-white p-5">
        <div className="flex flex-wrap gap-4">
          <div className="w-48 space-y-2">
            <Label htmlFor="test-provider">Provider do teste</Label>
            <Select name="provider" value={provider} onValueChange={value => setProvider(value as WhatsappProvider)} disabled={pending}>
              <SelectTrigger id="test-provider"><SelectValue /></SelectTrigger>
              <SelectContent><SelectItem value="zapi">Z-API</SelectItem><SelectItem value="wuzapi">WuzAPI</SelectItem></SelectContent>
            </Select>
          </div>
          <div className="w-48 space-y-2">
            <Label htmlFor="test-operation">Operação</Label>
            <Select value={operation} onValueChange={setOperation} disabled={pending}>
              <SelectTrigger id="test-operation"><SelectValue /></SelectTrigger>
              <SelectContent><SelectItem value="send-text">Enviar texto</SelectItem><SelectItem value="send-image">Enviar imagem</SelectItem><SelectItem value="send-video">Enviar vídeo</SelectItem></SelectContent>
            </Select>
          </div>
        </div>
        <Button type="submit" name="_intent" value="connection" variant="outline" disabled={pending} formNoValidate>Verificar conexão de {WHATSAPP_PROVIDER_LABELS[provider]}</Button>
        <div className="max-w-sm space-y-2">
          <Label htmlFor="test-phone">Telefone com DDI e DDD</Label>
          <Input id="test-phone" name="phone" required placeholder="5546999999999" autoComplete="tel" />
        </div>
        {media ? <>
          <div className="space-y-2"><Label htmlFor="test-media">URL {operation === "send-image" ? "da imagem" : "do vídeo"}</Label><Input id="test-media" name="media" type="url" required placeholder="https://…" /></div>
          <div className="space-y-2"><Label htmlFor="test-caption">Legenda (opcional)</Label><Input id="test-caption" name="caption" /></div>
          <div className="w-48 space-y-2"><Label htmlFor="test-delay">Atraso em segundos</Label><Input id="test-delay" name="delayMessage" type="number" min={0} max={provider === "wuzapi" ? 30 : undefined} step={1} placeholder="0" /></div>
          <label className="flex items-center gap-2 text-sm"><input name="viewOnce" type="checkbox" />Visualização única</label>
        </> : <div className="space-y-2"><Label htmlFor="test-message">Mensagem</Label><Textarea id="test-message" name="message" required placeholder="Olá! Teste de integração." /></div>}
        <p className="text-xs text-muted-foreground">O teste envia uma mensagem real para o telefone informado.</p>
        <Button type="submit" name="_intent" value={operation} disabled={pending}>{pending ? "Aguarde…" : `Enviar por ${WHATSAPP_PROVIDER_LABELS[provider]}`}</Button>
      </Form>
      {result && "ok" in result ? <section className="space-y-2 rounded-2xl border p-5" aria-live="polite">
        <h3 className="font-medium">Resultado{result.provider ? ` · ${WHATSAPP_PROVIDER_LABELS[result.provider]}` : ""}</h3>
        {result.error ? <p role="alert" className="text-sm text-red-700">{result.error}</p> : <p className="text-sm text-muted-foreground">{result.intent === "connection" ? "Consulta concluída." : "Solicitação processada. Consulte a confirmação abaixo."}</p>}
        {result.result ? <pre className="overflow-auto whitespace-pre-wrap break-all rounded bg-muted p-3 text-xs">{JSON.stringify(result.result, null, 2)}</pre> : null}
      </section> : null}
    </div>
  );
}
