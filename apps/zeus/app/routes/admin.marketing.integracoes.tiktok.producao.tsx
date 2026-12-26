import { TikTokEnvironmentSettings } from "~/domain/social-publication/components/tiktok-environment-settings";
import {
  createTikTokEnvironmentAction,
  createTikTokEnvironmentLoader,
} from "~/domain/social-publication/tiktok-integration.server";
export const meta = () => [{ title: "TikTok · Produção | Integrações" }];
export const loader = createTikTokEnvironmentLoader("production");
export const action = createTikTokEnvironmentAction("production");
export default function TikTokEnvironmentPage() {
  return <TikTokEnvironmentSettings />;
}
