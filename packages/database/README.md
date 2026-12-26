# Banco compartilhado

`src/client.server.ts` contém o cliente Prisma e pool usados pelas duas aplicações, somente no servidor.
`app/lib/prisma/client.server.ts` mantém um reexport para preservar os imports existentes.
O schema e a sequência única de migrações permanecem em `prisma/` na raiz.
