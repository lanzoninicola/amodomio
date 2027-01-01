# Migração: Public e Zeus

## Decisões

- Manter um único repositório com duas aplicações web independentes.
- `apps/public`: site público, cardápio e endpoints necessários aos clientes, no Dokploy.
- `apps/zeus`: administração no Dokploy, preservando `/admin` e `/admin/*`.
- Login administrativo, APIs, uploads, callbacks, webhooks e tarefas da gestão pertencem ao Zeus, mesmo quando a URL não começa com `/admin`.
- Classificar os endpoints por uso antes de movê-los; nem toda rota fora de `/admin` é pública.
- Manter inicialmente o banco atual compartilhado, uma única sequência de migrações em `prisma/` e um fluxo controlado para aplicá-las.
- Extrair para `packages/` somente módulos realmente compartilhados, preservando código de servidor fora dos bundles do navegador.
- Preservar `apps/mobile` e `apps/desktop` e revisar seus endereços de API na etapa de integração.
- Manter o domínio público atual, transferindo sua hospedagem para o Dokploy. Usar `zeus.<dominio-atual>` diretamente no Dokploy. O domínio real ainda precisa ser definido.
- Redirecionar acessos antigos de `/admin/*`, preservando caminho e parâmetros, após validar o Zeus.
- Revisar cookies, callbacks OAuth, URLs de mídia e invalidação de cache antes da troca dos domínios.

## Estado atual

As aplicações têm rotas, root, entradas SSR/hidratação e configurações próprias em `apps/public` e `apps/zeus`.
Os módulos existentes de domínio, componentes e utilitários continuam em `app/`, acessíveis por aliases, como fonte comum durante a migração incremental. Não há mais rotas nem entradas nessa pasta.
O cliente Prisma está em `packages/database`; os handlers necessários aos dois destinos estão em `packages/server`. O schema e as migrações permanecem em `prisma/`.
Workspaces abrangem somente as duas aplicações web e esses dois pacotes; mobile e desktop mantêm sua instalação existente.
Banco, DNS, ambientes remotos e deploys não foram alterados. O inventário da etapa 2 preserva os caminhos anteriores como referência e base da verificação de URLs.

## Comandos locais

Ativar o Node do projeto com nvm antes dos comandos, conforme `AGENTS.md`. Executar na raiz:

| Aplicação | Desenvolvimento | Build | Servidor de produção local |
|---|---|---|---|
| Public | `npm run dev:public` (porta 3000) | `npm run build:public` | `PORT=3000 npm run start:public` |
| Zeus | `npm run dev:zeus` (porta 3001) | `npm run build:zeus` | `PORT=3001 npm run start:zeus` |

Saídas independentes: `apps/public/build` e `apps/zeus/build`. `dev` e `start` são atalhos para Public; `build` compila os dois, e `build-vercel` compila apenas Public.
Os comandos de build não geram Prisma nem executam migrações. Credenciais continuam somente no ambiente de servidor; no desenvolvimento os dois usam o ambiente da raiz.

## Separação dos contratos

- Public expõe somente o loader de `/api/settings` e `/api/store-opening-status`; ações de escrita ficam no Zeus. A alteração de abertura exige sessão administrativa no Zeus.
- `/api/media/folder-assets` preserva a leitura necessária ao cardápio nos dois destinos; os demais endpoints administrativos de mídia ficam no Zeus.
- Cada aplicação tem `/api/ping`. Zeus redireciona `/` para `/admin`; Public rejeita caminhos administrativos sem redirecioná-los ao cardápio.
- Zeus preserva a compatibilidade de `/admin/cardapio`, redirecionando para `/admin/gerenciamento/cardapio`.
- Os redirecionamentos entre domínios serão configurados somente na etapa 6, após definir o endereço final e validar o Zeus.
- CSS e arquivos estáticos ainda usam a fonte comum `app/tailwind.css`, `tailwind.config.ts` e `public/`; cada build gera seus próprios assets e PWA.
- A movimentação removeu um import não utilizado para um arquivo inexistente em `cardapio-pizza-al-taglio.tsx`.

## Etapas

- [x] 1. Registrar decisões e criar as pastas de destino.
- [x] 2. Inventariar rotas e dependências imediatas: público, Zeus e compartilhado, incluindo autenticação e endpoints fora de `/admin`. Ver [inventário e exceções](migracao-public-zeus-inventario.md).
- [x] 3. Configurar entradas e builds independentes e mover as rotas com suas dependências; extrair os módulos compartilhados necessários.
- [x] 4. Preparar Docker e processos de tarefas para o Zeus.
- [ ] 5. Validar site, cardápio, login, gestão e integrações nos dois ambientes.
- [ ] 6. Configurar domínios e redirecionamentos e realizar a publicação mediante autorização.

## Situação da etapa 4

- Criados `apps/zeus/Dockerfile`, `.dockerignore` e `docker-compose.zeus.yml` (web e worker de publicações). Uso no [README do Zeus](../apps/zeus/README.md).
- Revisão semanal de custos permanece no Scheduler externo.
- Verificado sem Docker, em cópia limpa: `npm ci`, build do Zeus, remoção das dependências de desenvolvimento, servidor (ping, raiz, login, manifest, asset) e início/encerramento do worker, com banco fictício.
- Validado no Dokploy em 2026-12-26: container em execução, login Google funcionando e worker iniciado sem erros. Backup por `pg_dump` e `ffprobe` não verificados.

## Próxima execução

Executar a etapa 5: validar site, cardápio, login, gestão e integrações nos dois ambientes. Não executar `deploy:vercel` antes de concluir a validação.
Validação completa de integrações e atualização das URLs de mobile/desktop/extensões ficam para a etapa 5; domínio real, DNS, retirada da Vercel e publicação ficam para a etapa 6.
Priorizar verificações localizadas, sem subagentes, `tsc` ou deploy.

## Validação da etapa 3

- Teste de manifests: 604 rotas originais preservadas em seus destinos com os mesmos paths e pais, sem rotas administrativas no Public (3 testes).
- Rotas movidas, cliente Prisma e contratos compartilhados: 338 testes passaram em 41 arquivos.
- Builds independentes de Public e Zeus concluídos, sem gerar Prisma ou executar migrações.
- Doze verificações HTTP locais sobre os builds: pings, página pública, login Zeus, redirecionamentos da raiz Zeus e do atalho antigo do cardápio, ausência de rotas do outro destino e rejeição de escrita pública; escrita de abertura sem sessão redireciona ao login.
- Os builds emitiram avisos de sourcemaps, CSS calc e divisão de chunks. Nenhum impediu a compilação; não foram tratados por estarem fora do escopo desta etapa.
- Browser, login Google real, banco de produção, mobile/desktop, callbacks e deploy permanecem sem validação nesta etapa.

## Public no Dokploy (2026-12-27)

O destino do Public também passa a ser o Dokploy, em serviço separado do Zeus.
Configuração: `apps/public/Dockerfile` e `docker-compose.public.yml`, porta interna 3000.
O servidor Express confia em um proxy (Traefik) para preservar HTTPS e serve os assets do build.
A integração de Analytics da Vercel foi removida do Public. Os comandos legados de Vercel permanecem disponíveis durante a transição; não fazem parte do novo deploy.
O banco continua compartilhado, sem migrações no build ou na inicialização.
Veja o [procedimento de configuração e troca de DNS](../apps/public/README.md).
A troca efetiva de DNS e a desativação do projeto Vercel dependem da validação e publicação da etapa 6.

## Branches de publicação

Zeus mantém o deploy automático existente pela `master`; Public acompanha `deploy/public` em serviço independente. Os comandos `deploy:zeus`, `deploy:public` e `deploy:all` publicam sem force push. Zeus e All criam automaticamente um commit com todas as alterações pendentes; Public exige árvore limpa e um commit já publicado em master. Regras e configuração estão no [guia de publicação](deploy-dokploy.md).
