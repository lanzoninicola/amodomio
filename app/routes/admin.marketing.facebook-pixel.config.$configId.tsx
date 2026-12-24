import type { ActionFunctionArgs, LoaderFunctionArgs } from "@remix-run/node";
import { redirectLegacyIntegration } from "~/domain/social-publication/integration-routes.server";
export function loader({ request }: LoaderFunctionArgs) { return redirectLegacyIntegration(request); }
export function action({ request }: ActionFunctionArgs) { return redirectLegacyIntegration(request); }
