Revise e integre o código existente em apps/scheduler. Não reescreva do zero. Leia AGENTS.md e convenções da raiz. Preserve a independência do app e não altere outros diretórios sem justificar. Gere package-lock.json com npm install e confira compatibilidade/segurança das dependências. Execute npm run typecheck, npm test, npm run build; corrija problemas encontrados. Valide Dockerfile/Compose e faça smoke test com SQLite, login, CRUD, requisição HTTP agendada a endpoint de teste, retry, reinício, histórico, pausa e proteção SSRF. Teste UI e acessibilidade. Confirme resolução de paths, env e migrations, permissões do volume, sessão/CSRF, redirecionamentos e concorrência. Revise vazamento de credenciais na API administrativa e respostas; preserve mascaramento. Verifique a correção das próximas execuções e da data única. Adicione testes de integração onde faltar. Não faça push/deploy. Relate mudanças, resultados reais e riscos restantes.

O pacote é MVP: componentes locais no estilo shadcn, não instalação completa do registry; faltam importação/exportação, teste HTTP pré-cadastro, agenda de múltiplos horários, edição visual reversível de cron, filtros avançados do histórico, headers de resposta, ajustes de retenção via UI, descrição/preview mais completa, testes e lint integrados. Não inclua funcionalidades grandes sem necessidade; priorize corrigir e validar o que existe. Retry pendente não sobrevive à reinicialização. A data única usa ISO 8601. Revisar se deve pausar automaticamente após execução única. Não declarar produção pronta sem testes.

## Revisão realizada

- Preservados schema/migration, formato AES-GCM, chave de criptografia e isolamento do app.
- Gerado lockfile; atualizados Express, Vite, PostCSS, Zod e Prisma dentro da estratégia descrita no README. Prisma 6 mantém alertas transitivos conhecidos; atualização principal pendente.
- Build com esbuild substitui `tsc`; typecheck não foi repetido após o pedido do usuário para pular essa etapa.
- Corrigidos criação inicial do arquivo SQLite, retorno de credenciais, edição/duplicação de valores mascarados, erros sensíveis, metadados Azure, timeout de DNS, data única expirada, paths estáticos, sessão expirada na UI e dependências de polling.
- Adicionados testes de integração com SQLite e HTTP local, incluindo reinicializações e encerramento gracioso.
- Dockerfile usa lockfile obrigatório e copia o inicializador de migrations; Compose tem init e período de encerramento. Build Docker real depende de daemon disponível.

### Resultados finais

- `npm ci`: instalação pelo lockfile confirmada; geração inicial explícita com `npm run db:generate`.
- `npm test`: 24 testes aprovados, sem falhas.
- `npm run build`: frontend e backend compilados, sem `tsc`.
- Smoke test do build em Chromium headless: login, criação visual/preview, execução manual real contra endpoint local, histórico, resumo, configurações, temas e viewport mobile de 390 px; sem erros JS ou overflow da página.
- Axe WCAG A/AA: nenhuma violação nas seis telas verificadas após corrigir contraste de status/cabeçalhos. Isso não substitui uma auditoria manual completa de acessibilidade.
- Servidor compilado iniciado também a partir de outro diretório, com `/` e `/ready` respondendo 200.
- Compose validado com `.env.example`. Build Docker tentado e bloqueado por daemon indisponível; permissões do volume e HTTPS no Dokploy ainda exigem smoke test no ambiente de destino.
- `npm audit`: quatro classificações altas remanescentes da cadeia do Prisma CLI; veja README.
- Nenhum push ou deploy executado.
