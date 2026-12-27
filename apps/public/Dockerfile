# Contexto de build: raiz do repositório.
# docker build -f apps/public/Dockerfile -t amodomio-public .
ARG NODE_VERSION=20.19.0

FROM node:${NODE_VERSION}-bookworm-slim AS base
WORKDIR /app
RUN apt-get update \
  && apt-get install -y --no-install-recommends ca-certificates openssl \
  && rm -rf /var/lib/apt/lists/*

FROM base AS build
COPY package.json package-lock.json prisma.config.ts ./
COPY apps/public/package.json apps/public/
COPY apps/zeus/package.json apps/zeus/
COPY packages/server/package.json packages/server/
COPY packages/database/package.json packages/database/
COPY prisma prisma
# URLs fictícias: o postinstall (prisma generate) exige as variáveis, mas não conecta.
RUN PRISMA_DB_URL=postgresql://build:build@localhost:5432/build \
  SHADOW_DATABASE_URL=postgresql://build:build@localhost:5432/shadow \
  npm ci
COPY . .
# Configuração pública incorporada pelo Vite; nunca passar segredos aqui.
ARG VITE_MODE=production
ARG VITE_GOOGLE_TAG_MANAGER_ID=
RUN npm run build:public && npm prune --omit=dev

FROM base AS runtime
ENV NODE_ENV=production PORT=3000
COPY --from=build --chown=node:node /app/package.json ./
COPY --from=build --chown=node:node /app/node_modules node_modules
COPY --from=build --chown=node:node /app/apps/public/build apps/public/build
COPY --from=build --chown=node:node /app/apps/public/server.mjs apps/public/
COPY --from=build --chown=node:node /app/data data
USER node
EXPOSE 3000
HEALTHCHECK --interval=30s --timeout=5s --start-period=30s --retries=3 \
  CMD ["node", "-e", "fetch('http://127.0.0.1:'+process.env.PORT+'/api/ping').then(r=>process.exit(r.ok?0:1),()=>process.exit(1))"]
# Sem migrações no startup. node direto, para receber SIGTERM.
CMD ["node", "apps/public/server.mjs"]
