# Amodomio Public

Destino do site público e do cardápio, hospedados na Vercel.

Rotas e entradas estão em `app/` nesta pasta. Os módulos de domínio e UI existentes ainda são compartilhados a partir de `app/` na raiz do repositório.

Na raiz, após ativar nvm:

- `npm run dev:public`: desenvolvimento na porta 3000.
- `npm run build:public`: gera `apps/public/build`.
- `PORT=3000 npm run start:public`: executa o build.

Settings e status da loja são apenas leitura neste destino; escrita administrativa pertence ao Zeus. A configuração final do domínio e da Vercel será feita na etapa de publicação.

Veja as [decisões e etapas da migração](../../docs/migracao-public-zeus.md).
