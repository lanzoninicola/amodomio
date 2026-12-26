# Inventário da separação Public / Zeus

Etapa 2: classificação estática das rotas e imports imediatos. Nenhum arquivo de runtime foi movido.

## Cobertura

- 604 arquivos de rota fonte, excluindo testes e specs.
- `ambos`: 2 arquivos.
- `public`: 49 arquivos.
- `separar`: 3 arquivos.
- `zeus`: 550 arquivos.

A lista completa, com cada arquivo e seus imports literais diretos, está em [inventário JSON](migracao-public-zeus-inventario.json). Não representa o manifest gerado do Remix nem uma auditoria transitiva; contagens incluem layouts, índices e rotas resource.

## Rotas administrativas

Todos os arquivos `admin.tsx`, `admin.*` e `admin_.*` vão para Zeus. O sufixo `admin_` também produz URLs `/admin/...`, embora dispense o layout pai. Preservar isso nas telas de receitas TV.

## Rotas fora da família admin

Destino `separar` indica um contrato com responsabilidades públicas e administrativas; não copiar a rota inteira indiscriminadamente. `ambos` indica comportamento local necessário em cada aplicação.

| Arquivo em `app/routes/` | Destino |
|---|---|
| `$.tsx` | ambos |
| `_index.tsx` | public |
| `api.admin-nav-click.tsx` | zeus |
| `api.admin-nav-pin.tsx` | zeus |
| `api.admin-stock-import-batch-import-step.tsx` | zeus |
| `api.admin-wpp-alerts.tsx` | zeus |
| `api.ai.knowledge.tsx` | zeus |
| `api.auth.refresh-session.ts` | zeus |
| `api.cardapio-interaction.tsx` | public |
| `api.contacts.tsx` | zeus |
| `api.content-publication-targets.$id.publish.tsx` | zeus |
| `api.crm.customers.new.tsx` | zeus |
| `api.crm.customers.tsx` | zeus |
| `api.instagram-stories.$id.publish.tsx` | zeus |
| `api.instagram-stories.groups.$sourceType.$sourceId.publish.tsx` | zeus |
| `api.item-cost-sheets.recalculate.tsx` | zeus |
| `api.jobs.weekly-cost-review.ts` | zeus |
| `api.kds.day.open.tsx` | zeus |
| `api.kds.delivery-zones.tsx` | zeus |
| `api.kds.dough-stock.ts` | zeus |
| `api.kds.messages.ts` | zeus |
| `api.kds.mobile-auth.tsx` | zeus |
| `api.kds.orders.check.tsx` | zeus |
| `api.kds.orders.status.tsx` | zeus |
| `api.kds.orders.tsx` | zeus |
| `api.kds.whatsapp.tsx` | zeus |
| `api.measurement-units.tsx` | zeus |
| `api.media.folder-assets.tsx` | separar |
| `api.media.health.ts` | zeus |
| `api.media.library.tsx` | zeus |
| `api.media.register-asset.tsx` | zeus |
| `api.media.upload-config.tsx` | zeus |
| `api.media.upload.tsx` | zeus |
| `api.menu-item-interest.tsx` | public |
| `api.menu-item-like.tsx` | public |
| `api.menu-item-share.tsx` | public |
| `api.messages.status.$trackingId.ts` | zeus |
| `api.messages.text.tsx` | zeus |
| `api.messages.video.tsx` | zeus |
| `api.mobile.daily-programming.ts` | zeus |
| `api.mobile.labels.ts` | zeus |
| `api.mobile.production-orders.ts` | zeus |
| `api.mobile.purchase-lists.ts` | zeus |
| `api.mobile.recipes.ts` | zeus |
| `api.mobile.servers.tsx` | zeus |
| `api.nfe.conciliacao.tsx` | zeus |
| `api.orcamento.tsx` | zeus |
| `api.ping.ts` | ambos |
| `api.push.event.tsx` | public |
| `api.push.subscribe.tsx` | public |
| `api.push.unsubscribe.tsx` | public |
| `api.reports.weekly-cost-review.ts` | zeus |
| `api.settings.tsx` | separar |
| `api.social-publications.process-pending.ts` | zeus |
| `api.stock.suitable.tsx` | zeus |
| `api.store-opening-status.tsx` | separar |
| `api.suitable.inbox.ts` | zeus |
| `api.whatsapp-status.$id.publish.tsx` | zeus |
| `api.whatsapp-status.groups.$sourceType.$sourceId.publish.tsx` | zeus |
| `api.whatsapp-status.publish.tsx` | zeus |
| `api.whatsapp.connection.ts` | zeus |
| `api.wpp.tsx` | zeus |
| `api.wpp.webhook.ts` | zeus |
| `api.zapi.connection.ts` | zeus |
| `auth.facebook-business.tsx` | zeus |
| `auth.facebook-business_.callback.tsx` | zeus |
| `auth.google.callback.tsx` | zeus |
| `auth.google.tsx` | zeus |
| `auth.social.$provider.tsx` | zeus |
| `auth.social.$provider_.callback.tsx` | zeus |
| `bio.tsx` | public |
| `cardapio-digital.tsx` | public |
| `cardapio-pdf.finalizar.tsx` | public |
| `cardapio-pdf.tsx` | public |
| `cardapio-pizza-al-taglio._index.tsx` | public |
| `cardapio-pizza-al-taglio.tsx` | public |
| `cardapio-web._index.tsx` | public |
| `cardapio-web.tsx` | public |
| `cardapio.$slug.tsx` | public |
| `cardapio._index.tsx` | public |
| `cardapio.buscar.tsx` | public |
| `cardapio.dicas.tsx` | public |
| `cardapio.notificacoes.tsx` | public |
| `cardapio.onboarding.tsx` | public |
| `cardapio.tamanhos.tsx` | public |
| `cardapio.tsx` | public |
| `dia-dos-namorados.regulamento.tsx` | public |
| `dia-dos-pais.tsx` | public |
| `embed.stock-batch.$batchId.tsx` | zeus |
| `games._index.tsx` | public |
| `games.jogo-da-velha.tsx` | public |
| `games.tsx` | public |
| `hr.jobs.$id.apply.tsx` | public |
| `hr.jobs.index.tsx` | public |
| `hr.jobs.success.tsx` | public |
| `login.tsx` | zeus |
| `logout.tsx` | zeus |
| `migracao-suitable.download.ts` | zeus |
| `migracao-suitable.excel.ts` | zeus |
| `migracao-suitable.tsx` | zeus |
| `pix.tsx` | public |
| `pizza-promo.$id.tsx` | public |
| `pizza-promo._index.tsx` | public |
| `pizza-promo.obrigado.tsx` | public |
| `pizza-promo.regulamento.tsx` | public |
| `pizza-promo.tsx` | public |
| `privacy._index.tsx` | public |
| `privacy.publicacoes.tsx` | public |
| `privacy.tsx` | public |
| `promos.aniversario-amodomio.regulamento.tsx` | public |
| `promos.tsx` | public |
| `terms._index.tsx` | public |
| `terms.publicacoes.tsx` | public |
| `terms.tsx` | public |
| `vagas.$id.tsx` | public |
| `vagas._index.tsx` | public |
| `vagas.tsx` | public |
| `webhooks.suitable.ts` | zeus |
| `webhooks.wuzapi.ts` | zeus |
| `webhooks.zapi.delivery.ts` | zeus |
| `webhooks.zapi.disconnected.tsx` | zeus |
| `webhooks.zapi.message-status.ts` | zeus |
| `webhooks.zapi.received.tsx` | zeus |
| `webhooks.zapi.traffic.tsx` | zeus |

## Exceções e contratos a preservar

- `api.media.folder-assets.tsx`: o loader do cardápio chama `/api/media/folder-assets?folder=reels&kind=video` (`app/domain/cardapio/cardapio-index.server.ts`). Manter a leitura necessária ao público; biblioteca, configuração e upload administrativos ficam no Zeus. Extrair o serviço de mídia compartilhado sem expor credenciais.
- `api.store-opening-status.tsx`: separar leitura pública (GET) da alteração do override pela gestão (action). O hook `app/hooks/use-store-opening-status.ts` lê o status; o cabeçalho administrativo também escreve nesse endpoint.
- `api.settings.tsx`: GET consulta `cardapio-pizza-taglio`; POST atualiza o mesmo contexto com segredo. Preservar o contrato de leitura dos consumidores existentes e colocar escrita no Zeus. Confirmar consumidores externos da extensão na implantação.
- `api.push.{subscribe,unsubscribe,event}` e `public/push-sw.js`: pertencem ao fluxo de notificações dos clientes; envio e campanhas administrativas ficam no Zeus. Preservar origem, registro do service worker e endpoints relativos.
- `api.orcamento`, `api.ai.knowledge`, `api.measurement-units`, contatos e mensagens são contratos de integração propostos para Zeus, mesmo quando aceitam chamadas externas com API key. Inventário de consumidores externos e atualização das URLs pendentes.
- `api.ping`: disponibilizar em cada aplicação para verificar a própria instância.
- `$.tsx`: fallback público contém uma compatibilidade para `/admin/cardapio`; ao dividir, preservar o redirecionamento para Zeus e evitar que URLs administrativas caiam silenciosamente no cardápio.
- `migracao-suitable*`: ferramenta de exportação de catálogo proposta para Zeus; hoje usa dados públicos e não exige login no loader inspecionado. Revisar links e acesso ao mover, sem tratar o nome da rota como guard de autenticação.
- `privacy.publicacoes` e `terms.publicacoes` permanecem públicas, apesar de documentarem integrações operadas pelo Zeus.
- `hr.jobs*` e `vagas*` permanecem públicas: candidatura de clientes e divulgação de vagas. Gestão de RH em `/admin` vai para Zeus.

## Dependências imediatas compartilhadas

52 módulos locais aparecem diretamente em rotas dos dois destinos (incluindo contratos a separar). São candidatos à extração, não autorização para mover diretórios inteiros:

- `app/components/layout/container/container.tsx`
- `app/components/loading/loading.tsx`
- `app/components/primitives/copy-button/copy-button.tsx`
- `app/components/primitives/form/input-item/input-item.tsx`
- `app/components/primitives/submit-button/submit-button.tsx`
- `app/components/primitives/whatsapp/whatsapp-icon.tsx`
- `app/components/route-progress-bar/route-progress-bar.tsx`
- `app/components/ui/button.tsx`
- `app/components/ui/card.tsx`
- `app/components/ui/checkbox.tsx`
- `app/components/ui/dialog.tsx`
- `app/components/ui/fieldset.tsx`
- `app/components/ui/input.tsx`
- `app/components/ui/label.tsx`
- `app/components/ui/separator.tsx`
- `app/components/ui/textarea.tsx`
- `app/components/ui/use-toast.ts`
- `app/config/env.ts`
- `app/domain/bio/bio-settings.server.ts`
- `app/domain/cardapio-pizza-al-taglio/cardapio-pizza-al-taglio.entity.server.ts`
- `app/domain/cardapio-pizza-al-taglio/cardapio-pizza-al-taglio.model.server.ts`
- `app/domain/cardapio/cardapio-contingency-settings.ts`
- `app/domain/cardapio/cardapio-index.server.ts`
- `app/domain/cardapio/cardapio-index.shared.ts`
- `app/domain/cardapio/cardapio-items-source.server.ts`
- `app/domain/cardapio/engagement-settings.server.ts`
- `app/domain/cardapio/facebook-pixel.server.ts`
- `app/domain/cardapio/menu-item.prisma.entity.server.ts`
- `app/domain/category/category.model.server.ts`
- `app/domain/crm/normalize-phone.server.ts`
- `app/domain/kds/index.ts`
- `app/domain/media/media.service.server.ts`
- `app/domain/media/media.shared.ts`
- `app/domain/pizza-al-taglio/pizza-al-taglio.model.server.ts`
- `app/domain/promo-pizza-photos/promo-pizza-photos.entity.server.ts`
- `app/domain/promo-pizza-photos/promo-pizza-photos.model.server.ts`
- `app/domain/push/web-push.server.ts`
- `app/domain/security/origin.server.ts`
- `app/domain/setting/setting.entity.server.ts`
- `app/domain/setting/setting.prisma.entity.server.ts`
- `app/domain/store-opening/store-opening-status.server.ts`
- `app/domain/tags/components/badge-tag.tsx`
- `app/domain/tags/tag.prisma.entity.server.ts`
- `app/lib/errors/connectivity.ts`
- `app/lib/prisma/client.server.ts`
- `app/lib/prisma/prisma-it.server.ts`
- `app/lib/utils.ts`
- `app/utils/get-search-param.ts`
- `app/utils/http-response.server.ts`
- `app/utils/to-lower-case.ts`
- `app/utils/try-it.ts`
- `app/utils/url.ts`

## Entradas, autenticação e infraestrutura

| Fonte atual | Tratamento na próxima etapa |
|---|---|
| `app/root.tsx`, `app/entry.client.tsx`, `app/entry.server.tsx` | Entradas próprias para cada aplicação; separar layout público, analytics e tratamento de erros. |
| `vite.config.mjs`, `tsconfig.json`, `tailwind.config.ts`, `public/` | Revisar aliases `~`, `@`, `@config`, `@firestore-model`, CSS, fontes e PWA por aplicação. Confirmar nomes/configurações existentes antes da alteração. |
| `app/domain/auth/google.server.ts`, `constants.server.ts` | Autenticação efetivamente importada por `admin.tsx`; cookie httpOnly, path `/`, sameSite lax, secure fora de desenvolvimento, sem domain explícito. Zeus mantém sessão no próprio host. Configurar segredo e `GOOGLE_CALLBACK_URL` no servidor. |
| `app/domain/auth/user-session.server.ts` | Sessões bearer usadas pelas APIs mobile/KDS: preservar contratos e revisar base URL dos clientes. |
| `app/domain/auth/embed-session.server.ts`, `embed.stock-batch.$batchId.tsx` | Token e cookie restritos ao lote da extensão Suitable; revisar domínio, iframe e redirect para `/admin/import-stock-movements/...`. |
| `auth.facebook-business*`, `auth.social.*` | Callbacks da gestão em Zeus; revisar URLs registradas nos provedores antes de trocar. |
| `app/lib/prisma/client.server.ts`, `prisma/` | Cliente/adapter e schema compartilhados somente no servidor; migrações por fluxo único. |
| `app/lib/cache/redis.server.ts` e módulos com cache em memória | Definir invalidação entre instâncias; banco compartilhado não sincroniza automaticamente caches dos dois processos. |
| `scripts/social-publication-worker.mjs` | Processo no Dokploy; `SOCIAL_WORKER_BASE_URL` deve apontar para Zeus. Revisar configuração do segredo atual sem expô-lo ao cliente. |
| `package.json`, lockfile e configuração de deploy | Configurar workspaces/instalação/build por aplicação na etapa 3; não modificar mobile/desktop por consequência. |

## Limites e pendências

- Dois imports locais não foram resolvidos: `~/lib/prisma.server` em `admin.delivery-zone-distance.tsx` é um comentário; `./admin.gerenciamento.cardapio._index333` em `cardapio-pizza-al-taglio.tsx` é um import ativo para arquivo inexistente. Este último precisa ser resolvido na movimentação; não foi corrigido nesta etapa de inventário.
- Imports foram extraídos de texto (incluindo `import()` literal); podem incluir imports de tipos ou trechos comentados. Imports calculados, dependências transitivas e URLs construídas dinamicamente exigem verificação durante a movimentação.
- Não foram executados build, manifest Remix, testes de navegador, OAuth, entrega de mensagens ou validação dos ambientes remotos.
- Próxima etapa: criar entradas/builds independentes e mover código com base neste inventário. Resolver os três contratos `separar` antes de retirar endpoints da Vercel.
- Domínio real, DNS, credenciais e migração dos consumidores externos permanecem pendentes.
