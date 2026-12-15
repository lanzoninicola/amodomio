import type { LoaderFunctionArgs } from "@remix-run/node";
import {
  beginSocialOAuth,
  parseProvider,
} from "~/domain/social-publication/social-auth.server";
export async function loader({ request, params }: LoaderFunctionArgs) {
  return beginSocialOAuth(request, parseProvider(params.provider));
}
