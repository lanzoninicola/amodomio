import type { LoaderFunctionArgs, ActionFunctionArgs } from "@remix-run/node";
import { redirectLegacyWhatsapp } from "~/domain/whatsapp/legacy-route.server";
export function loader({ request }: LoaderFunctionArgs) { return redirectLegacyWhatsapp(request); }
export function action({ request }: ActionFunctionArgs) { return redirectLegacyWhatsapp(request); }
