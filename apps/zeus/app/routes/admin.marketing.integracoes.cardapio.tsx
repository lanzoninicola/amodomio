import { ChannelIntegrationPage } from "~/domain/social-publication/components/channel-integration-page";
import { createChannelLoader } from "~/domain/social-publication/channel-integrations.server";

export const meta = () => [{ title: "Cardápio | Marketing" }];
export const loader = createChannelLoader("cardapio");
export default function ChannelPage() {
  return <ChannelIntegrationPage channel="cardapio" />;
}
