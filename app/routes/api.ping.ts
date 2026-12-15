import { json } from "@remix-run/node";

export async function loader() {
  return json(
    { ok: true, now: new Date().toISOString() },
    { headers: { "Cache-Control": "no-store" } }
  );
}

export async function action() {
  return json(
    { ok: true, now: new Date().toISOString() },
    { headers: { "Cache-Control": "no-store" } }
  );
}
