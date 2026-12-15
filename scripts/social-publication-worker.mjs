import "dotenv/config";
import { setTimeout as delay } from "node:timers/promises";

const origin = process.env.SOCIAL_WORKER_BASE_URL || "http://127.0.0.1:3000";
const key = process.env.VITE_REST_API_SECRET_KEY;
const endpoint = new URL("/api/social-publications/process-pending", origin);
if (!key)
  throw new Error(
    "Configure VITE_REST_API_SECRET_KEY para executar o processador de publicações."
  );
if (
  endpoint.protocol !== "https:" &&
  !["localhost", "127.0.0.1", "[::1]"].includes(endpoint.hostname)
)
  throw new Error(
    "Use HTTPS para executar o processador em um servidor remoto."
  );
const stopping = new AbortController();
process.on("SIGINT", () => stopping.abort());
process.on("SIGTERM", () => stopping.abort());
console.log("Processador de publicações iniciado.");
while (!stopping.signal.aborted) {
  try {
    const response = await fetch(endpoint, {
      method: "POST",
      redirect: "error",
      headers: { "x-api-key": key },
      signal: AbortSignal.any([stopping.signal, AbortSignal.timeout(150_000)]),
    });
    if (!response.ok)
      console.error(
        `Consulta de pendências indisponível (HTTP ${response.status}).`
      );
  } catch {
    if (!stopping.signal.aborted)
      console.error(
        "Não foi possível consultar pendências. Nova consulta em 15 segundos."
      );
  }
  try {
    await delay(15_000, undefined, { signal: stopping.signal });
  } catch {
    break;
  }
}
console.log("Processador de publicações encerrado.");
