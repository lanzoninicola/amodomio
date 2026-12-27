# Amodomio Zeus

Destino da administração, hospedada no Dokploy. As rotas manterão `/admin` e `/admin/*`.
Também receberá os endpoints e processos usados pela gestão, incluindo os que ficam fora desse prefixo.

Rotas e entradas estão em `app/` nesta pasta. Os módulos de domínio e UI existentes ainda são compartilhados a partir de `app/` na raiz do repositório.

Na raiz, após ativar nvm:

- `npm run dev:zeus`: desenvolvimento na porta 3001.
- `npm run build:zeus`: gera `apps/zeus/build`.
- `PORT=3001 npm run start:zeus`: executa o build.

O login Google e as APIs administrativas pertencem a este destino. Credenciais são configuradas no servidor. 

## Docker e tarefas

`apps/zeus/Dockerfile` (contexto: raiz) gera a imagem. `docker-compose.zeus.yml` sobe dois serviços com ela:

- `zeus`: aplicação web na porta 3001, com healthcheck em `/api/ping`.
- `social-worker`: consulta publicações pendentes a cada 15 segundos, acessando o `zeus` por `127.0.0.1`. Mantenha uma única instância.

Validação local, com um `.env` na raiz apontando para banco que não seja o de produção (o worker processa publicações pendentes):

```bash
docker compose -f docker-compose.zeus.yml up --build
docker compose -f docker-compose.zeus.yml exec zeus node -e "fetch('http://127.0.0.1:3001/api/ping').then(r=>console.log(r.status))"
```

No Dokploy: serviço Compose com caminho `docker-compose.zeus.yml`, variáveis na aba Environment e domínio apontando para o serviço `zeus`, porta 3001.
Manter a branch `master` já configurada para deploy automático. Para publicar, usar `npm run deploy:zeus` conforme o [guia de publicação](../../docs/deploy-dokploy.md).

- A imagem não executa migrações.
- O cliente `pg_dump` é o 17 (`--build-arg PG_MAJOR=<versão>` se o servidor for mais novo).
- A revisão semanal de custos continua no Scheduler externo (`POST /api/jobs/weekly-cost-review`, ver [configuração](../../docs/scheduler/weekly-cost-review.md)). A URL passa a ser a do Zeus na publicação.

Veja as [decisões e etapas da migração](../../docs/migracao-public-zeus.md).
