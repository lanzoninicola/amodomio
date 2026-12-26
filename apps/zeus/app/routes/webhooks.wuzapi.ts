import type { ActionFunctionArgs } from "@remix-run/node";
import { handleWuzapiWebhook } from "~/domain/wuzapi/webhook.server";
export function action({ request }: ActionFunctionArgs) { return handleWuzapiWebhook(request); }
