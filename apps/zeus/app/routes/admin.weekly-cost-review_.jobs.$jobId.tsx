import { json, redirect, type LoaderFunctionArgs } from "@remix-run/node";
import { Link, useFetcher, useLoaderData, useLocation } from "@remix-run/react";
import { useEffect } from "react";
import { ArrowLeft, ArrowUpRight, RefreshCw } from "lucide-react";
import { Button } from "~/components/ui/button";
import { authenticator } from "~/domain/auth/google.server";
import {
  getWeeklyCostJob,
  weeklyCostJobLinks,
} from "~/domain/costs/weekly-cost-run.server";

export async function loader({ request, params }: LoaderFunctionArgs) {
  if (!(await authenticator.isAuthenticated(request))) throw redirect("/login");
  const job = await getWeeklyCostJob(params.jobId ?? "");
  if (!job) throw new Response("Execução não encontrada", { status: 404 });
  const age = Date.now() - +new Date(job.heartbeatAt ?? job.requestedAt);
  return json(
    {
      job,
      links: weeklyCostJobLinks(request.url, job.id, job.reportId),
      delayed:
        (job.status === "queued" && age > 60_000) ||
        (job.status === "running" && age > 90_000),
    },
    { headers: { "Cache-Control": "no-store" } }
  );
}
const statuses = {
  queued: "Na fila",
  running: "Em execução",
  completed: "Concluído",
  completed_with_warnings: "Concluído com avisos",
  failed: "Falhou",
  needs_review: "Requer conferência do envio",
};
const stages = {
  queued: "Aguardando worker",
  recalculation: "Recalculando fichas",
  sync: "Sincronizando custos do cardápio",
  report: "Gerando análise",
  "save-report": "Salvando relatório",
  delivery: "Enviando análise por WhatsApp",
  "save-delivery": "Registrando resultado do envio",
  finished: "Processamento concluído",
};
const deliveries = {
  pending: "Sem resultado de envio registrado",
  disabled: "Envio desativado em Settings",
  accepted: "Aceito pelo provedor; entrega no aparelho não confirmada",
  failed: "Envio não concluído; confira a execução antes de reenviar",
};
const time = (value: string | null) =>
  value
    ? new Date(value).toLocaleString("pt-BR", { timeZone: "America/Sao_Paulo" })
    : "—";

export default function WeeklyCostJobTracking() {
  const initial = useLoaderData<typeof loader>();
  const fetcher = useFetcher<typeof loader>();
  const location = useLocation();
  const { job, links, delayed } = fetcher.data ?? initial;
  const pending = job.status === "queued" || job.status === "running";
  const loadStatus = fetcher.load;
  const fetching = fetcher.state !== "idle";
  useEffect(() => {
    if (!pending) return;
    const timer = setInterval(() => {
      if (document.visibilityState === "visible" && !fetching)
        loadStatus(location.pathname);
    }, 5_000);
    return () => clearInterval(timer);
  }, [pending, fetching, loadStatus, location.pathname]);
  const progress = job.progress;
  const percent = progress?.total
    ? Math.round((progress.completed / progress.total) * 100)
    : 0;
  return (
    <div className="mx-auto w-full max-w-4xl space-y-6 px-4 py-8 sm:px-6">
      <Link
        to="/admin/weekly-cost-review"
        className="inline-flex items-center gap-2 text-sm text-slate-500 hover:text-slate-900"
      >
        <ArrowLeft className="h-4 w-4" aria-hidden="true" /> Revisão semanal de
        custos
      </Link>
      <header className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <p className="text-xs font-semibold uppercase tracking-widest text-slate-500">
            Acompanhamento do job
          </p>
          <h1 className="mt-2 text-2xl font-semibold text-slate-900">
            Cálculo e análise semanal de custos
          </h1>
          <p className="mt-2 text-sm text-slate-500">
            {pending
              ? "Atualização automática a cada 5 segundos. Você pode fechar esta página sem interromper o processamento."
              : "Resultado desta execução. Abrir a página não executa o job novamente."}
          </p>
        </div>
        <Button
          variant="outline"
          size="sm"
          disabled={fetcher.state !== "idle"}
          onClick={() => fetcher.load(location.pathname)}
        >
          <RefreshCw className="mr-2 h-4 w-4" aria-hidden="true" />
          Atualizar status
        </Button>
      </header>
      <section className="space-y-5 rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 className="font-semibold text-slate-900">{stages[job.stage]}</h2>
          <span
            role="status"
            className={`rounded-full px-3 py-1 text-xs font-medium ${
              job.status === "failed" || job.status === "needs_review"
                ? "bg-red-50 text-red-700"
                : job.status === "completed"
                ? "bg-emerald-50 text-emerald-700"
                : "bg-amber-50 text-amber-800"
            }`}
          >
            {statuses[job.status]}
          </span>
        </div>
        {progress && (
          <div>
            <div className="mb-2 flex justify-between gap-3 text-sm text-slate-600">
              <span>
                Fichas processadas: {progress.completed} de {progress.total}
              </span>
              <span>{progress.failed} falha(s)</span>
            </div>
            <div
              role="progressbar"
              aria-label="Fichas processadas"
              aria-valuemin={0}
              aria-valuemax={progress.total || 1}
              aria-valuenow={progress.completed}
              className="h-2 overflow-hidden rounded-full bg-slate-100"
            >
              <div
                className="h-full rounded-full bg-slate-900 transition-all"
                style={{ width: `${percent}%` }}
              />
            </div>
            {progress.currentSheet && pending && (
              <p className="mt-2 break-words text-xs text-slate-500">
                Ficha atual: {progress.currentSheet}
              </p>
            )}
          </div>
        )}
        <dl className="grid gap-4 text-sm sm:grid-cols-2">
          <div>
            <dt className="text-xs text-slate-500">Solicitado em</dt>
            <dd className="mt-1">{time(job.requestedAt)}</dd>
          </div>
          <div>
            <dt className="text-xs text-slate-500">Início do processamento</dt>
            <dd className="mt-1">{time(job.startedAt)}</dd>
          </div>
          <div>
            <dt className="text-xs text-slate-500">Última atualização</dt>
            <dd className="mt-1">{time(job.heartbeatAt)}</dd>
          </div>
          <div>
            <dt className="text-xs text-slate-500">Conclusão</dt>
            <dd className="mt-1">{time(job.finishedAt)}</dd>
          </div>
        </dl>
      </section>
      {delayed && (
        <p
          role="alert"
          className="rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900"
        >
          Sem progresso recente. Confira se o worker está ativo. Após uma
          interrupção, a retomada respeita uma janela de segurança de até 15
          minutos.
        </p>
      )}
      {job.error && (
        <p
          role="alert"
          className="rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-800"
        >
          {job.error}
        </p>
      )}
      {job.failures.length > 0 && (
        <section className="rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900">
          <h2 className="font-semibold">Falhas no recálculo</h2>
          <ul className="mt-2 list-inside list-disc">
            {job.failures.map((failure, index) => (
              <li key={index}>{failure.step}</li>
            ))}
          </ul>
        </section>
      )}
      <section className="rounded-xl border border-slate-200 bg-white p-5">
        <h2 className="font-semibold text-slate-900">Análise por WhatsApp</h2>
        <p className="mt-2 text-sm text-slate-600">
          {deliveries[job.delivery.status]}
        </p>
        {job.delivery.status === "disabled" && (
          <Link
            to="/admin/administracao/settings"
            className="mt-2 inline-block text-sm underline"
          >
            Configurar envio em Settings
          </Link>
        )}
      </section>
      {job.reportId && (
        <Button asChild>
          <Link
            to={
              new URL(links.reportUrl).pathname +
              new URL(links.reportUrl).search
            }
          >
            Abrir relatório desta execução{" "}
            <ArrowUpRight className="ml-2 h-4 w-4" aria-hidden="true" />
          </Link>
        </Button>
      )}
      <p className="break-all text-xs text-slate-400">Execução: {job.id}</p>
    </div>
  );
}
