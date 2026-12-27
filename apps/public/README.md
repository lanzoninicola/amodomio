# Amodomio Public

Site público e cardápio, com destino ao Dokploy em serviço independente do Zeus.
Rotas e entradas estão em `app/` nesta pasta. Domínio e UI continuam compartilhados a partir de `app/` na raiz.

Na raiz, após ativar nvm:

- `npm run dev:public`: desenvolvimento na porta 3000.
- `npm run build:public`: gera `apps/public/build`.
- `PORT=3000 npm run start:public`: executa o servidor Express de produção com suporte ao proxy HTTPS do Traefik.

Settings e status da loja são apenas leitura neste destino; escrita administrativa pertence ao Zeus.

## Configurar no Dokploy

1. Criar um serviço **Docker Compose** separado para Public, usando o mesmo repositório e a branch `deploy/public`, com deploy automático por push. Ela será criada no remoto pelo primeiro comando de publicação.
2. Definir o caminho do Compose como `docker-compose.public.yml`, com contexto de build na raiz do repositório. O Dockerfile é `apps/public/Dockerfile`.
3. Preencher **Environment** com as variáveis de produção necessárias ao público. O Compose usa `env_file: .env` para injetá-las no container.
4. Em **Domains**, selecionar serviço `public`, porta interna **3000**, caminho `/`, sem remover o prefixo, e ativar HTTPS para o domínio definitivo. Não publicar a porta 3000 no host.
5. Primeiro validar com um subdomínio de teste apontado para o servidor. Executar o deploy somente quando autorizado.

Referências: [Compose](https://docs.dokploy.com/docs/core/docker-compose) e [domínios do Compose](https://docs.dokploy.com/docs/core/docker-compose/domains).

O Dockerfile usa Node 20.19.0, conforme `.nvmrc`, instala as dependências na raiz e compila somente Public. O runtime executa como usuário `node`, recebe SIGTERM diretamente e tem healthcheck em `/api/ping`. O cliente Prisma é gerado pelo postinstall da instalação na imagem com URLs fictícias; não há acesso ao banco nem aplicação de migrações no build/startup.

## Variáveis

Transferir do ambiente público atual os valores de produção, sem copiá-los para arquivos versionados:

- `PRISMA_DB_URL`: banco compartilhado com Zeus, acessível a partir do servidor Dokploy. `NODE_ENV=production` e `PORT=3000` já são definidos pelo Compose.
- Preservar variáveis usadas pelos módulos compartilhados, como sessão, mídia, Firebase e integrações habilitadas. Conferir também `VAPID_PUBLIC_KEY` para notificações, `PIX_KEY`/`PIX_ID` para a página Pix e `HR_VAGA_STATUS_AUXILIAR_COZINHA`/`HR_VAGA_STATUS_AUXILIAR_COZINHA_GFORM_LINK` para vagas, quando usados.
- Não transportar variáveis de plataforma `VERCEL*`, especialmente `VERCEL=1`: o pool do banco deve usar o modo de servidor persistente.
- `VITE_MODE` (padrão `production`) e `VITE_GOOGLE_TAG_MANAGER_ID` são configurações públicas incorporadas pelo Vite no build. O Compose as encaminha como build args; alterações exigem rebuild. Configurar o ID atual para preservar o Google Tag Manager.
- Credenciais não são argumentos de build. `.env*` é excluído do contexto Docker; o ambiente é fornecido em runtime.

Não executar workers do Zeus neste serviço. Não é necessário um banco novo nem um volume de banco no Public.

## Validar antes da troca

Com Docker disponível, na raiz e com `.env` de teste:

```bash
docker compose -f docker-compose.public.yml config --quiet
docker compose -f docker-compose.public.yml up --build -d
docker compose -f docker-compose.public.yml exec public node -e "fetch('http://127.0.0.1:3000/api/ping').then(r=>console.log(r.status))"
```

No endereço de teste, conferir página inicial, cardápio com dados e imagens, Pix, manifest/PWA e notificações quando habilitadas. Conferir HTTPS e acesso do público ao banco; `/api/ping` confirma somente que o servidor responde. As rotas administrativas continuam no Zeus.

## Troca do domínio

Após validar o serviço e autorizar a publicação, cadastrar o domínio atual no Public e alterar os registros DNS que hoje levam à Vercel para o servidor Dokploy, incluindo `www` se utilizado. Revisar registros A/AAAA/CNAME e aguardar a propagação, emissão do certificado e verificação dos caminhos públicos. Preservar os caminhos e os endereços de mídia; revisar também caches/PWA e redirecionamentos antigos de administração na etapa de domínios.

Manter o projeto da Vercel disponível durante a validação da troca para permitir retorno ao DNS anterior. Desativá-lo após confirmar o domínio definitivo. A configuração no repositório não altera DNS nem publica remotamente.

Veja as [decisões e etapas da migração](../../docs/migracao-public-zeus.md).
O fluxo de branches e os comandos `deploy:public`, `deploy:zeus` e `deploy:all` estão no [guia de publicação](../../docs/deploy-dokploy.md).
