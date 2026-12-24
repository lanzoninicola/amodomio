import { ChannelIntegrationPage } from "~/domain/social-publication/components/channel-integration-page";
import { createChannelLoader } from "~/domain/social-publication/channel-integrations.server";

export const meta = () => [{ title: "Google Meu Negócio | Marketing" }];
export const loader = createChannelLoader("google");
export default function ChannelPage() {
  return <ChannelIntegrationPage channel="google" />;
}
