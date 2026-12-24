import { redirect, type LoaderFunctionArgs } from "@remix-run/node";
import { requireSocialAdmin } from "~/domain/social-publication/social-auth.server";
import { getSocialSettings } from "~/domain/social-publication/social-settings.server";
import { TIKTOK_ENVIRONMENT_PATHS } from "~/domain/social-publication/tiktok-integration.server";
export async function loader({ request }: LoaderFunctionArgs) {
  await requireSocialAdmin(request);
  const settings = await getSocialSettings();
  return redirect(
    `${TIKTOK_ENVIRONMENT_PATHS[settings.tiktokEnvironment]}${
      new URL(request.url).search
    }`
  );
}
