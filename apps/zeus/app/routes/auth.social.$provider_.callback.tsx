import type { LoaderFunctionArgs } from "@remix-run/node";
import {
  finishSocialOAuth,
  parseProvider,
} from "~/domain/social-publication/social-auth.server";
export async function loader({ request, params }: LoaderFunctionArgs) {
  return finishSocialOAuth(request, parseProvider(params.provider));
}
