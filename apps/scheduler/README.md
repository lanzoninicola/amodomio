# Scheduler — MVP

Aplicação independente em `apps/scheduler`: React/Vite, Tailwind, Select shadcn/ui/Radix, Express, Prisma 6 e SQLite. Usa um processo e uma réplica, sem dependências da aplicação principal. Identificadores e migrations existentes foram preservados.

## Desenvolvimento local

```bash
cd apps/scheduler
source ~/.nvm/nvm.sh >/dev/null 2>&1
nvm use
npm ci
cp .env.example .env
# Preencha ADMIN_PASSWORD e ENCRYPTION_KEY antes de iniciar.
npm run db:generate
npm run db:deploy
npm run dev
```

Use Node 22 (a versão validada está em `.nvmrc`). Frontend: http://localhost:5173; API: porta 7433. A chave deve conter 64 caracteres hexadecimais (`openssl rand -hex 32`). A senha inicial precisa ter pelo menos 12 caracteres e é aplicada somente ao criar o administrador. As alterações posteriores de senha devem ser feitas na interface.

`DATABASE_URL=file:./scheduler.db` é relativo a `prisma/`. O comando `db:deploy` cria o diretório/arquivo SQLite se necessário e aplica migrations versionadas de forma idempotente. O arquivo novo é criado com permissão 0600. Não use o banco ou as variáveis da aplicação principal.

```bash
npm test
npm run build
npm start
```

O build compila frontend e backend com Vite/esbuild, sem executar typecheck. O comando separado `npm run typecheck` permanece disponível, mas não foi concluído nem repetido nesta revisão, conforme orientação do usuário. Não há lint integrado neste MVP.

Para servir o build localmente, ajuste `PUBLIC_ORIGIN=http://localhost:7433` no `.env`. O frontend compilado é servido pelo Express. Não exponha o servidor Vite publicamente.

## Docker e Dokploy

```bash
docker compose up --build
```

O Compose usa `.env`, publica somente `127.0.0.1:7433` e mantém o banco em volume nomeado. O container roda como UID 1000, aplica migrations antes de iniciar o HTTP e atende em `0.0.0.0:7433`. `/ready` consulta o banco; `/health` verifica o HTTP. A imagem usa build multi-stage e `npm ci` com lockfile obrigatório.

| Campo | Valor |
|---|---|
| Provider | GitHub |
| Repository | Repositório principal existente |
| Branch | Branch de produção existente |
| Build Path | `/apps/scheduler` |
| Build Type | Dockerfile |
| Dockerfile Path | `Dockerfile` |
| Docker Context Path | `.` |
| Container Port | `7433` |
| Volume Mount | `/data`, gravável pelo UID 1000 |
| Domain | `cron.amodomio.com.br` |
| HTTPS | Let's Encrypt |
| Autodeploy | Desativado inicialmente |
| Watch Paths | `apps/scheduler/**` |

No Dokploy, defina `NODE_ENV=production`, `DATABASE_URL=file:/data/scheduler.db`, `PUBLIC_ORIGIN=https://cron.amodomio.com.br` e `TRUST_PROXY=1` quando houver exatamente um proxy confiável. Bloqueie acesso direto à porta do container. O padrão `TRUST_PROXY=0` evita confiar em headers enviados diretamente por clientes. Em produção, origens externas precisam usar HTTPS; HTTP é permitido para testes em localhost. Cookies são HttpOnly, SameSite=Strict e Secure quando a origem usa HTTPS.

Não reutilize o volume Cronbase. Preserve o banco e a chave de criptografia em backup seguro; perder ou trocar a chave torna as tarefas ilegíveis. Backups SQLite devem ser consistentes: pare a aplicação ou use ferramenta de backup SQLite. Não copie somente o arquivo de um banco ativo. Para bind mount, prepare a pasta com proprietário UID 1000; o processo não root não corrige permissões do host.

Depois da validação no ambiente de destino, habilite Autodeploy com Watch Paths `apps/scheduler/**`. Confira também os filtros da aplicação principal. Nenhum workflow ou deploy principal é alterado pelo Scheduler.

## Comportamento e segurança

- Intervalo, cron com cinco campos ou execução única; polling de 1 segundo e fuso por tarefa. A UI oferece presets de dia, semana e mês e preview das próximas cinco datas. Datas únicas usam ISO 8601 com offset explícito.
- Reinicialização descarta horários perdidos e marca tentativas em andamento como interrompidas. Tarefas únicas são pausadas quando disparadas ou quando a data foi perdida; não são executadas retroativamente. Ativar uma tarefa única exige uma data futura.
- Retry em memória, histórico por tentativa e bloqueio de sobreposição por tarefa. Execução manual funciona em tarefas pausadas. Pausar impede novos agendamentos, sem cancelar uma tentativa já iniciada. Retry pendente não é retomado após reinício. Não há garantia de execução exatamente uma vez em caso de crash: prefira endpoints idempotentes.
- Configuração HTTP e respostas são criptografadas com AES-256-GCM, preservando o formato e a chave existentes. Senhas usam scrypt e sessões persistentes armazenam somente o hash do token aleatório. Trocar senha revoga todas as sessões.
- Listagens e edições retornam valores protegidos como `••••••••`. Manter esse marcador preserva o valor; digitar outro substitui. Duplicação ocorre no servidor para preservar credenciais sem expô-las. Parâmetros protegidos de URL precisam ser informados novamente se o destino mudar.
- O histórico resumido não inclui body. A resposta é carregada sob demanda em `/api/history/:id`, com mascaramento de valores conhecidos da requisição e campos sensíveis comuns. Respostas novas são mascaradas antes da criptografia e limitadas a 16 KiB. Esse filtro não identifica todos os possíveis segredos em texto arbitrário; mantenha o acesso administrativo restrito.
- API administrativa exige sessão. Mutações exigem `Origin` exatamente igual a `PUBLIC_ORIGIN` (sem barra final). Login tem rate limiting; não há execução de shell ou scripts. Respostas e configurações não são registradas nos logs.
- SSRF: somente HTTP(S), sem credenciais na URL, endereços públicos por padrão, DNS validado e conexão fixada ao IP validado. `ALLOW_PRIVATE_HOSTS` aceita apenas hosts internos exatos separados por vírgula. Metadados cloud e endereços reservados permanecem bloqueados mesmo com allowlist. Redirecionamentos são revalidados e restritos à mesma origem.
- Retenção, fuso padrão e allowlist são configurados por ambiente; veja `.env.example`.

## Validação desta revisão

Testes automatizados usam SQLite temporário e HTTP local, sem serviços externos: autenticação/CSRF, validação HTTP, mascaramento/criptografia, CRUD/duplicação/pausa, execução manual/agendada, retry, timeout, concorrência, SSRF/redirecionamentos, tamanho de resposta, mudança de fuso/DST, recuperação após SIGKILL/SIGTERM e retenção.

A auditoria reduziu os alertas de dependências diretas. Permanecem quatro classificações altas relacionadas ao Prisma CLI 6 (`prisma`, `@prisma/config`, `deepmerge-ts` e `effect`). O npm sugere atualização principal do Prisma; ela não foi forçada nem substituída por overrides incompatíveis. Avalie essa atualização antes da produção. Não se trata de quatro vulnerabilidades independentes: o relatório também conta os pacotes que propagam as dependências afetadas.

O Docker Compose foi validado estaticamente com o arquivo de exemplo. O build/smoke test da imagem depende de Docker daemon disponível; não declare o container validado somente pelo build local.

## Escopo preservado

Continuam fora deste MVP: importação/exportação, teste HTTP pré-cadastro, múltiplos horários, edição visual reversível de cron, filtros avançados, headers de resposta e ajustes de retenção pela UI. Não foram implementados recursos adicionais nesta revisão.
