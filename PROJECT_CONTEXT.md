# Projeto: amodomio (contexto compacto para LLM local)

Sistema interno + cardápio público de uma pizzaria (Amo di Mio). Admin web, cardápio, KDS (cozinha), estoque, custos, CRM, WhatsApp, marketing, RH.

## Stack
- Remix 2 (Vite), React 18, TypeScript, Tailwind 3, shadcn/ui
- Prisma 7 + PostgreSQL (`prisma/schema.prisma`, ~178 models)
- Testes: vitest (`npm test`)
- Deploy: Vercel (`build-vercel`), servidor `server.js`
- Node 20.19.0 (`.nvmrc`). Antes de qualquer comando node/npm/prisma/remix:
  `source ~/.nvm/nvm.sh >/dev/null 2>&1; nvm use >/dev/null 2>&1; <comando>`
- Idioma do produto e dos textos de UI: português (pt-BR).

## Estrutura
- `app/routes/` ~600 rotas (flat routes Remix). Prefixos: `admin.*` (~450), `api.*`, `cardapio.*`, `webhooks.*`, `auth.*`, `vagas.*`, `pizza-promo.*`
- `app/domain/<area>/` lógica de negócio por domínio. Sufixos: `*.server.ts` (só servidor), `*.shared.ts` (cliente+servidor), `*.prisma.entity.server.ts` (acesso a dados), `*.test.ts`
- `app/components/` UI (`ui/` = shadcn)
- `app/infra/` auth, email, session
- `app/lib/` prisma, cache, dayjs, errors, utils
- `app/modules/`, `app/hooks/`, `app/utils/`, `app/workers/`, `app/config/`, `app/types/`
- `apps/` mobile (Expo), desktop, scheduler (HTTP), suitable-extension
- `scripts/` utilitários e backfills; `docs/`; `graphify-out/` grafo do código

## Domínios principais (`app/domain/`)
- Catálogo/cardápio: `item`, `menu-item-assets`, `cardapio`, `cardapio-pizza-al-taglio`, `catalog`, `category`, `product`, `product-line`, `pizza*`, `size`, `topping`, `tags`, `sell-price`, `menu-engineering`, `engenheria-cardapio`
- Receitas/custos: `recipe`, `ingredient`, `item-cost-sheet`, `costs`, `purchase`, `purchase-price`, `unit-of-measurement`, `dough`, `supplier`, `grocery-list`
- Estoque: `stock-movement` (importação de notas/fotos, revisão de custo)
- Operação: `kds`, `order`, `daily-orders`, `delivery`, `production`, `store-opening`, `labeling`
- Pedidos externos: `mogo`, `mogo-orders-inbound`, `mogo-order-stats`, `suitable` (inbox/extensão)
- Mensageria: `z-api`, `wuzapi`, `whatsapp`, `whatsapp-agent`, `whatsapp-status`, `bot`, `ai`
- Marketing/CRM: `crm`, `campaigns`, `content-post`, `social-publication`, `instagram`, `push`, `bio`
- Admin/infra: `auth`, `user`, `session`, `security`, `setting`, `rate-limit`, `admin-notifications`, `website-navigation`, `dashboard`, `finance`, `hr`, `importer`

## Modelos Prisma centrais
`Item`, `MenuItem`, `MenuItemSize`, `Recipe`, `RecipeIngredient`, `Ingredient`, `ItemCostSheet*`, `ItemCostVariation*`, `Supplier*`, `MeasurementUnit`, `Category`, `CustomerOrder*`, `Customer`, `CrmCustomer`, `KdsDailyOrder*`, `ContentPost*`, `Bot*`, `Nlp*`, `Hr*`, `Finance*`, `BankTransaction`, `UserAccess`, `UserSession`.
Leia o trecho do model em `prisma/schema.prisma` (grep `^model Nome`) antes de usar campos.

## Convenções obrigatórias
- Select: usar shadcn (`Select, SelectTrigger, SelectValue, SelectContent, SelectItem` de `~/components/ui/select`). Nunca `<select>` nativo.
- Loaders Remix: `defer` + `Suspense`/`Await` para dados pesados (listas, relatórios, dashboards, consultas ao banco). Manter direto no loader: params, redirects, guards de permissão, dados críticos de layout.
- Loaders com `ok()`: dados ficam em `payload`. Preservar contrato local da rota.
- Exceções ao defer: loaders pequenos, rotas de API/resource, telas que precisam do dado para renderizar.
- Imports usam alias `~/` (= `app/`).
- Código `*.server.ts` nunca importado em componente cliente.
- Dev: HMR do Vite. Não rodar `npm run build` para mudança pequena. Rodar só testes/verificações localizadas.
- Migrations: `npm run migrate:dev -- <nome>`.

## Como achar coisas (não carregue tudo)
1. Ache o domínio: `ls app/domain`; leia `app/domain/<area>/README.md` se existir.
2. Ache a rota: `ls app/routes | grep <termo>`.
3. Ache símbolo: `grep -rn "<nome>" app/`.
4. Ache model: `grep -n -A40 "^model <Nome>" prisma/schema.prisma`.
5. Wiki do grafo: `graphify-out/wiki/index.md`. `GRAPH_REPORT.md` tem 334 KB e nomes minificados. Não leia inteiro.
6. Leia só os 2–3 arquivos da tarefa, em trechos.

## Regras para o assistente
- Responda em português.
- Mudança mínima. Siga o estilo do arquivo vizinho.
- Não invente campos Prisma ou funções. Verifique com grep.
- Não toque em `.env`, `build/`, `node_modules/`, `graphify-out/cache`.
- Depois de alterar código, rode teste localizado do arquivo (`npx vitest run <arquivo>`).
