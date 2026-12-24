import { ChannelIntegrationPage } from "~/domain/social-publication/components/channel-integration-page";
import { createChannelLoader } from "~/domain/social-publication/channel-integrations.server";

export const meta = () => [{ title: "WhatsApp Status | Marketing" }];
export const loader = createChannelLoader("whatsapp");
export default function ChannelPage() {
  return <ChannelIntegrationPage channel="whatsapp" />;
}
