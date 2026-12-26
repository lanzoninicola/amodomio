import { ChannelIntegrationPage } from "~/domain/social-publication/components/channel-integration-page";
import { createChannelLoader } from "~/domain/social-publication/channel-integrations.server";

export const meta = () => [{ title: "YouTube | Marketing" }];
export const loader = createChannelLoader("youtube");
export default function ChannelPage() {
  return <ChannelIntegrationPage channel="youtube" />;
}
