# Revisão semanal de custos e envio pelo WhatsApp

O Scheduler permanece independente em `../amodomio-scheduler`. Toda consulta e escrita de negócio ocorre no Amodomio, via HTTP autenticado.

## Configuração

1. No servidor do Amodomio, configure `WEEKLY_COST_REVIEW_SECRET` com um segredo exclusivo e mantenha as credenciais WuzAPI existentes (`WUZAPI_TOKEN`, `WUZAPI_BASE_URL`).
2. Abra `/admin/administracao/settings`. Os registros do contexto `weekly-cost-review` são criados automaticamente com contexto, nome, tipo e valor padrão:
   - `whatsapp.provider`: string, `wuzapi`. Nesta versão somente WuzAPI é suportada. Outro valor interrompe o envio com erro.
   - `whatsapp.phone`: string, vazio. Preencha com DDI + DDD + número do destinatário.
   - `whatsapp.enabled`: boolean, `false`. Altere para `true` para habilitar o envio. Desativado, o worker ainda recalcula as fichas e registra `delivery.status = disabled` no acompanhamento.
3. No Scheduler, crie uma tarefa HTTP:
   - Nome: `Amodomio — revisão semanal de custos`
   - Método: `POST`
   - URL: `https://<dominio-do-amodomio>/api/jobs/weekly-cost-review`
   - Header protegido: `Authorization: Bearer <WEEKLY_COST_REVIEW_SECRET>`
   - Body: vazio
   - Cron: `0 8 * * 1`
   - Timezone: `America/Sao_Paulo`
   - Timeout suficiente apenas para registrar a execução na fila (por exemplo, 30 segundos). O cálculo não mantém a requisição HTTP aberta. Uma chamada durante execução ativa retorna essa execução; após o término, inicia novo recálculo e relatório.

O Scheduler não recebe acesso ao banco do Amodomio. Seus detalhes de execução exibem o botão “Acompanhar processamento” quando a resposta inclui `trackingUrl`. Configure a tarefa depois de publicar os endpoints. Não exponha o segredo em query string.

## Ordem de execução

`POST /api/jobs/weekly-cost-review` autentica, persiste a execução e retorna **HTTP 202** com `jobId`, `status`, `trackingUrl`, `statusUrl` e `reportUrl`. O header `Location` também contém `trackingUrl`. Não executa cálculos dentro da requisição. Se já houver execução na fila ou em andamento, retorna os links dela.

- `trackingUrl`: página HTML `/admin/weekly-cost-review/jobs/{jobId}`, protegida pelo login do admin, sem token na URL. Atualiza a cada cinco segundos enquanto a execução estiver na fila ou em processamento.
- `statusUrl`: `GET /api/jobs/weekly-cost-review/{jobId}`, protegido pelo mesmo Bearer do Scheduler; retorna progresso persistido e links.
- `reportUrl`: relatório da execução específica quando disponível, com `?reportId=...`; não muda para o relatório de um job posterior.

O worker separado executa:

1. Validação de método e Bearer token. Falta de configuração retorna 503; token inválido retorna 401.
2. Seleção dos grupos de fichas com pelo menos uma variação ativa. Ordenação das preparações antes das fichas que as referenciam como `recipeSheet` ou `item`. Dependência circular, ausente ou inativa interrompe o processamento antes das escritas.
3. Recálculo de cada grupo pelo mecanismo existente, incluindo suas variações, em uma transação por grupo. A opção estrita propaga falhas de dependência em vez de manter silenciosamente valores antigos. Publicação dos snapshots ativos pelo fluxo existente.
4. Sincronização dos custos de produtos no cardápio, preservando preços de venda. Quantidades e versões de receitas não são editadas.
5. Análise de compras, persistência do relatório completo e envio de texto pela WuzAPI, com top 5 insumos por maior alta percentual. Havendo mais de uma variação do mesmo insumo, o resumo usa a maior alta. Sem alta comparável, informa isso explicitamente.
6. Anexo `.html` responsivo em UTF-8 em cada execução habilitada, mesmo sem variação relevante, com os itens do escopo comercial, amostras, unidades, fichas potencialmente afetadas e preços/margens atuais e sugeridos por variação e canal, usando o cálculo nativo da revisão de preços. O envio aceito pelo provedor não garante entrega no aparelho.

O job usa custos correntes conforme as regras já existentes de recálculo; não substitui os custos das fichas pelo custo de referência do relatório. A análise usa o último custo de compra válido antes do fechamento da última semana completa (segunda 00h, São Paulo), comparado ao último custo conhecido antes do fechamento da semana anterior e da mesma data do mês anterior (limitada ao último dia quando necessário). Sem compras por várias semanas, mantém o último custo válido e informa a data da compra; não estima custos nem transforma ausência em zero. Sem histórico anterior, não calcula percentual. O histórico anterior completo é consultado para não perder referências de insumos com compras esporádicas. Usa entradas importadas de insumos ativos, exclui movimentos e variações removidos, custos não positivos, registros excluídos das métricas e unidades sem conversão. Usa a data da compra, com fallback para aplicação quando ausente. Variações são comparadas separadamente. O limiar de 5% em qualquer horizonte é um critério de triagem; o indicador geral e a ordenação usam a maior variação absoluta entre semana e mês. Em direções opostas, ambas são exibidas; o resumo classifica pela maior magnitude (semana em caso de empate). O top 5 do WhatsApp considera a maior alta entre os dois horizontes e explicita semana e mês. Os campos legados `recentAverage` e `baselineAverage` agora carregam os custos conhecidos atual e da semana anterior, respectivamente, para compatibilidade do contrato; não representam médias.

O resultado completo é salvo como um novo registro `WppEvent` de tipo `weekly-cost-report` após a análise e antes do envio. Inclui os valores analisados, preços sugeridos, resultado do recálculo e eventuais falhas. O estado do envio é registrado como `pending`, `disabled`, `accepted` ou `failed`; `accepted` não confirma entrega no aparelho. Falhas de envio não removem o relatório. Resultados anteriores são preservados.

A tela lê apenas o último relatório salvo pelo job, com data e hora, aviso de semana anterior e de recálculo parcial. Abrir ou atualizar a página não consulta compras nem recalcula a análise ou fichas. Sem resultado salvo, mostra um estado vazio e aguarda a próxima execução do job. Jobs executados antes desta persistência não têm um relatório completo recuperável apenas dos claims das etapas.

A tela fica em `/admin/weekly-cost-review`, acessível no menu Custos > Monitoramento e na consulta de custo. Use os links para conferir fichas e depois revisar margens/preços por tamanho e canal. Os vínculos indicam impacto potencial, sem estimar causalidade ou recomendar automaticamente um aumento de venda.

`POST /api/reports/weekly-cost-review` usa o mesmo segredo e retorna um resumo do último resultado salvo pelo job, sem análise, recálculo ou envio; retorna 404 se ainda não houver relatório salvo. A resposta pequena é adequada ao limite de 16 KiB do histórico do Scheduler.

## Histórico, falhas e repetições

Cada etapa é registrada em `WppEvent`, tipo `weekly-cost-job`, com chave legível no payload e ID determinístico por execução + etapa (e destinatário nas mensagens). As etapas completas são reutilizadas somente ao retomar a mesma execução. O claim persistido antes do envio evita concorrência e reenvio após timeout incerto. Texto e anexo têm claims independentes.

Estados de envio `running` ou `needs-review` bloqueiam o reenvio automático da etapa. Uma falha posterior pode ocorrer após etapas anteriores já terem sido concluídas; HTTP 202 confirma apenas a aceitação da solicitação. O resultado final deve ser conferido em `trackingUrl` ou `statusUrl`. Não há transação global nem garantia de entrega exatamente uma vez.

Para recuperar uma execução interrompida, um operador deve verificar os eventos e o status da mensagem na WuzAPI antes de liberar o claim afetado. Não remova claims de mensagens sem confirmar o resultado externo. Os IDs são `weekly-cost:` + SHA-256 da chave descrita no código; o histórico completo de requisição/envio da WuzAPI permanece no acompanhamento existente.

## Worker persistente

`docker-compose.zeus.yml` inclui o serviço `weekly-cost-worker` na mesma imagem do Zeus. O build do admin também gera `apps/zeus/build/worker/weekly-cost-worker.mjs`. O serviço se conecta diretamente ao banco configurado no Amodomio; não depende do timeout HTTP do Scheduler. É necessário publicar e manter esse serviço ativo para consumir a fila. A configuração não fornece execução em segundo plano em plataformas serverless sem esse worker dedicado.

Localmente: ative o Node do projeto, execute `npm run build:weekly-cost-worker` e, em outro terminal, `NODE_ENV=development npm run start:weekly-cost-worker`. O processo local deve ser iniciado apenas no ambiente/banco em que se deseja executar os jobs pendentes. Não é iniciado automaticamente pelo Vite.

Cada execução usa um registro `WppEvent` de tipo `weekly-cost-run`. Estados: `queued`, `running`, `completed`, `completed_with_warnings`, `failed` e `needs_review`. O progresso inclui fichas processadas/total, ficha atual, falhas, etapa, início, conclusão e heartbeat. Só há uma execução ativa por vez. O worker usa um advisory lock PostgreSQL mantido numa conexão dedicada para impedir cálculos paralelos entre réplicas, além de uma atualização condicional para obter a execução. A perda dessa conexão encerra o worker.

Após um encerramento inesperado, o worker retoma execuções `running` com heartbeat parado há pelo menos 15 minutos, respeitando a janela de segurança das etapas de recálculo. Etapas concluídas da mesma execução são reutilizadas. O snapshot tem ID estável por execução e é reutilizado após uma queda, inclusive se o processo morrer entre salvá-lo e registrar seu ID. Envios de resultado incerto exigem conferência manual e não são repetidos automaticamente. Execuções `failed`/`needs_review` permanecem visíveis; um novo POST cria outra execução.

## Validação operacional

Após publicar, configurar destinatário/provedor e conectar a WuzAPI: executar manualmente a tarefa uma vez, confirmar recálculo e custos, conferir preços preservados e receber texto/anexo no aparelho. Repetir a chamada após o término deve gerar outro relatório. Não executar diretamente no banco de produção durante validação local.

## Reexecutar após corrigir compras

Depois de corrigir movimentações, chame o mesmo `POST /api/jobs/weekly-cost-review`. Se a execução anterior terminou, um novo job usa as compras válidas atuais, recalcula as fichas, sincroniza custos (preços de venda preservados), salva outro relatório e, com o envio habilitado, envia texto/anexo novamente. Chamadas durante um job ativo retornam esse job.

A análise considera compras até o fechamento da última semana completa. `/admin/weekly-cost-review` mostra o relatório mais recente; os 30 últimos ficam em "Histórico de relatórios".

## Escopo comercial da análise

Novos relatórios incluem somente altas ou quedas de pelo menos 5% que afetem fichas ativas de produtos ativos, vendáveis, não arquivados e fora do estado "em breve". O produto e sua linha ativa precisam estar visíveis no mesmo canal de venda. Dependências por fichas inativas não entram no caminho de impacto, mas fichas base com variações ativas continuam válidas.

Os links de fichas, contadores, top 5 e revisão de margens usam esse mesmo escopo. A revisão de preços limita-se às variações com ficha ativa afetada e aos canais em que o produto está publicado. O estado de publicação considerado é o cadastrado no Amodomio; não há consulta em tempo real ao marketplace. O recálculo existente permanece independente desse filtro de análise. Relatórios salvos preservam o escopo que tinham na geração; execute novamente o job para gerar a análise filtrada.

## Leitura do relatório no WhatsApp

O texto acompanha um arquivo `.html` independente e responsivo, com resumo, preços por tamanho/canal e cartões de insumos. Abra o anexo no navegador do celular. Não exige login nem carrega scripts ou recursos externos; dados dinâmicos são escapados. A abertura de anexos HTML depende dos aplicativos disponíveis no aparelho. O documento contém dados internos de custos e segue como anexo para o destinatário configurado, sem criar página pública.

Uma execução nova tem etapas independentes de texto/anexo, evitando reutilizar os envios de uma semana anterior. Retomar a mesma execução continua reutilizando suas etapas concluídas e bloqueando reenvio incerto. `accepted` confirma aceitação pelo provedor, sem garantir entrega no aparelho.

## Leitura por insumo e produto vendido

A página e o anexo HTML mostram os produtos vendidos afetados dentro de cada card de insumo, substituindo a lista de fichas. Cada produto mostra tamanho/canal, venda atual, preço sugerido, margem e meta. O mesmo produto pode aparecer em mais de um insumo que o afeta; essa associação não atribui causalidade exclusiva ao insumo.

Os filtros iniciam em **Revisar alta**, **Cardápio** e **Médio** e podem ser alterados para consultar outros canais, tamanhos ou quedas. São comuns a todos os cards. O HTML usa controles por rádio e CSS, sem scripts ou rede. A lista completa permanece no documento e pode ser explorada com os filtros. Se não existir um tamanho médio no relatório, o padrão permanece Médio e mostra ausência de produtos para essa seleção.

Novos snapshots persistem a associação exata entre insumo, variação de produto e preços dos canais publicados. Nos relatórios antigos, a associação usa os itens vinculados às fichas já salvas; dados ausentes não são inventados.

A área "Itens vendidos afetados" inclui um resumo do filtro atual: produtos únicos, produtos com pelo menos uma combinação abaixo da meta e produtos com preço sugerido diferente do atual (comparação em centavos). Combinações de tamanho/canal não duplicam a contagem de produtos. O preço sugerido recebe destaque e as margens abaixo da meta são sinalizadas. A lista usa rolagem vertical com altura de no máximo dois cartões, mantendo o resumo visível fora da rolagem. O HTML atualiza esse resumo com os controles CSS já existentes, sem scripts.
