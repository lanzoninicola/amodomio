import { TikTokEnvironmentSettings } from "~/domain/social-publication/components/tiktok-environment-settings";
import {
  createTikTokEnvironmentAction,
  createTikTokEnvironmentLoader,
} from "~/domain/social-publication/tiktok-integration.server";
export const meta = () => [{ title: "TikTok · Sandbox | Integrações" }];
export const loader = createTikTokEnvironmentLoader("sandbox");
export const action = createTikTokEnvironmentAction("sandbox");
export default function TikTokEnvironmentPage() {
  return <TikTokEnvironmentSettings />;
}
