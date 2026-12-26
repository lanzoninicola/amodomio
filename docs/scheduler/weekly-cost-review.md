# Revisão semanal de custos e envio pelo WhatsApp

O Scheduler permanece independente em `../amodomio-scheduler`. Toda consulta e escrita de negócio ocorre no Amodomio, via HTTP autenticado.

## Configuração

1. No servidor do Amodomio, configure `WEEKLY_COST_REVIEW_SECRET` com um segredo exclusivo e mantenha as credenciais WuzAPI existentes (`WUZAPI_TOKEN`, `WUZAPI_BASE_URL`).
2. Abra `/admin/administracao/settings`. Os registros do contexto `weekly-cost-review` são criados automaticamente com contexto, nome, tipo e valor padrão:
   - `whatsapp.provider`: string, `wuzapi`. Nesta versão somente WuzAPI é suportada. Outro valor interrompe o envio com erro.
   - `whatsapp.phone`: string, vazio. Preencha com DDI + DDD + número do destinatário.
   - `whatsapp.enabled`: boolean, `false`. Altere para `true` para habilitar o envio. Desativado, o job ainda recalcula as fichas e retorna `delivery.status = disabled`.
3. No Scheduler, crie uma tarefa HTTP:
   - Nome: `Amodomio — revisão semanal de custos`
   - Método: `POST`
   - URL: `https://<dominio-do-amodomio>/api/jobs/weekly-cost-review`
   - Header protegido: `Authorization: Bearer <WEEKLY_COST_REVIEW_SECRET>`
   - Body: vazio
   - Cron: `0 8 * * 1`
   - Timezone: `America/Sao_Paulo`
   - Sem retries automáticos até validar o primeiro envio. O máximo aceito pelo Scheduler é 120 segundos. Ajuste o timeout ao tempo medido de recálculo e aos limites da hospedagem.

Não é necessário alterar o scheduler ou fornecer acesso direto ao banco do Amodomio. Configure a tarefa depois de publicar os endpoints. Não exponha o segredo em query string.

## Ordem de execução

`POST /api/jobs/weekly-cost-review` executa:

1. Validação de método e Bearer token. Falta de configuração retorna 503; token inválido retorna 401.
2. Seleção dos grupos de fichas com pelo menos uma variação ativa. Ordenação das preparações antes das fichas que as referenciam como `recipeSheet` ou `item`. Dependência circular, ausente ou inativa interrompe o processamento antes das escritas.
3. Recálculo de cada grupo pelo mecanismo existente, incluindo suas variações, em uma transação por grupo. A opção estrita propaga falhas de dependência em vez de manter silenciosamente valores antigos. Publicação dos snapshots ativos pelo fluxo existente.
4. Sincronização dos custos de produtos no cardápio, preservando preços de venda. Quantidades e versões de receitas não são editadas.
5. Análise de compras, persistência do relatório completo e envio de texto pela WuzAPI, com top 5 insumos por maior alta percentual. Havendo mais de uma variação do mesmo insumo, o resumo usa a maior alta. Sem alta comparável, informa isso explicitamente.
6. Anexo `.txt` em UTF-8 quando existir alta ou queda de pelo menos 5%, com todos os itens, amostras, unidades, fichas potencialmente afetadas e preços/margens atuais e sugeridos por variação e canal, usando o cálculo nativo da revisão de preços. O envio aceito pelo provedor não garante entrega no aparelho.

O job usa custos correntes conforme as regras já existentes de recálculo; não substitui os custos das fichas pelo custo de referência do relatório. A análise usa o último custo de compra válido antes do fechamento da última semana completa (segunda 00h, São Paulo), comparado ao último custo conhecido antes do fechamento da semana anterior e da mesma data do mês anterior (limitada ao último dia quando necessário). Sem compras por várias semanas, mantém o último custo válido e informa a data da compra; não estima custos nem transforma ausência em zero. Sem histórico anterior, não calcula percentual. O histórico anterior completo é consultado para não perder referências de insumos com compras esporádicas. Usa entradas importadas de insumos ativos, exclui movimentos e variações removidos, custos não positivos, registros excluídos das métricas e unidades sem conversão. Usa a data da compra, com fallback para aplicação quando ausente. Variações são comparadas separadamente. O limiar de 5% em qualquer horizonte é um critério de triagem; o indicador geral e a ordenação usam a maior variação absoluta entre semana e mês. Em direções opostas, ambas são exibidas; o resumo classifica pela maior magnitude (semana em caso de empate). O top 5 do WhatsApp considera a maior alta entre os dois horizontes e explicita semana e mês. Os campos legados `recentAverage` e `baselineAverage` agora carregam os custos conhecidos atual e da semana anterior, respectivamente, para compatibilidade do contrato; não representam médias.

O resultado completo é salvo como um novo registro `WppEvent` de tipo `weekly-cost-report` após a análise e antes do envio. Inclui os valores analisados, preços sugeridos, resultado do recálculo e eventuais falhas. O estado do envio é registrado como `pending`, `disabled`, `accepted` ou `failed`; `accepted` não confirma entrega no aparelho. Falhas de envio não removem o relatório. Resultados anteriores são preservados.

A tela lê apenas o último relatório salvo pelo job, com data e hora, aviso de semana anterior e de recálculo parcial. Abrir ou atualizar a página não consulta compras nem recalcula a análise ou fichas. Sem resultado salvo, mostra um estado vazio e aguarda a próxima execução do job. Jobs executados antes desta persistência não têm um relatório completo recuperável apenas dos claims das etapas.

A tela fica em `/admin/weekly-cost-review`, acessível no menu Custos > Monitoramento e na consulta de custo. Use os links para conferir fichas e depois revisar margens/preços por tamanho e canal. Os vínculos indicam impacto potencial, sem estimar causalidade ou recomendar automaticamente um aumento de venda.

`POST /api/reports/weekly-cost-review` usa o mesmo segredo e retorna um resumo do último resultado salvo pelo job, sem análise, recálculo ou envio; retorna 404 se ainda não houver relatório salvo. A resposta pequena é adequada ao limite de 16 KiB do histórico do Scheduler.

## Histórico, falhas e repetições

Cada etapa é registrada em `WppEvent`, tipo `weekly-cost-job`, com chave legível no payload e ID determinístico por semana + etapa (e destinatário nas mensagens). As etapas completas são reutilizadas em chamadas repetidas; fichas e mensagens não são reprocessadas automaticamente naquela semana. O claim persistido antes do envio evita concorrência e reenvio após timeout incerto. Texto e anexo têm claims independentes.

Estados `running` ou `needs-review` bloqueiam a repetição da etapa. Uma falha posterior pode ocorrer após etapas anteriores já terem sido concluídas; HTTP 500 não significa rollback de toda a rotina. Não há transação global nem garantia de entrega exatamente uma vez.

Para recuperar uma execução interrompida, um operador deve verificar os eventos e o status da mensagem na WuzAPI antes de liberar o claim afetado. Não remova claims de mensagens sem confirmar o resultado externo. Os IDs são `weekly-cost:` + SHA-256 da chave descrita no código; o histórico completo de requisição/envio da WuzAPI permanece no acompanhamento existente.

Execuções longas precisam caber no timeout HTTP do Scheduler e da hospedagem do Amodomio. Uma interrupção do processo deixa o claim bloqueado para revisão; não inicia trabalho em segundo plano após responder. Avalie o tempo real do conjunto de fichas antes de ativar a tarefa em produção.

## Validação operacional

Após publicar, configurar destinatário/provedor e conectar a WuzAPI: executar manualmente a tarefa uma vez, confirmar recálculo e custos, conferir preços preservados e receber texto/anexo no aparelho. Repetir a chamada na mesma semana deve reutilizar etapas completas. Não executar diretamente no banco de produção durante validação local.
