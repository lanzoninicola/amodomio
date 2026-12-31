# Amodomio — contexto para análise e importação do fechamento mensal

Contexto conferido no código em 31/12/2026.

## Pedido ao ChatGPT

Quero automatizar o preenchimento do fechamento mensal do meu restaurante, Amodomio. Vou anexar os arquivos Excel preparados pela contadora junto com este documento.

Analise os arquivos considerando o contexto abaixo e prepare uma especificação para o agente de programação implementar a importação na página existente.

O objetivo é reduzir o trabalho manual: importar o Excel, identificar o mês, preencher os campos com correspondência confiável, revisar os valores e salvar o fechamento.

Primeiro entenda as planilhas e mapeie os dados. Não invente valores nem force correspondências entre conceitos diferentes. A página usa uma visão gerencial baseada em caixa, que pode diferir da DRE contábil.

## Aplicação e domínio

- Página: `/admin/financeiro/fechamento-mensal`.
- Aplicação administrativa: `apps/zeus`, construída com Remix e Prisma.
- Modelo: `FinancialMonthlyClose`.
- Tabela: `financial_monthly_closes`.
- Existe um único fechamento por combinação de mês e ano.
- Salvar um período existente atualiza o registro por `upsert`.
- Atualmente o preenchimento é manual; a página não possui importador de Excel.
- A página calcula indicadores e permite consultar períodos e comparar com o mês anterior.
- O cabeçalho mostra o mês mais recente cujo resultado líquido salvo é diferente de zero e a distância até o mês atual, incluindo o atual. Esse critério é informativo; não representa um status formal de aprovação.
- Resultado negativo também é considerado resultado diferente de zero.

## Campos de entrada

Valores monetários são em reais. Percentuais usam a escala de 0 a 100: `2.5` significa 2,5%, não 250%.

| Grupo | Campo técnico do formulário | Significado |
|---|---|---|
| Período | `referenceMonth` | Mês, de 1 a 12 |
| Período | `referenceYear` | Ano |
| Receita | `receitaExtratoBancoAmount` | Receita recebida pelo banco |
| Receita | `receitaDinheiroAmount` | Receita recebida em dinheiro |
| Receita | `faturamentoMensalAmount` | Faturamento mensal informativo, separado dos recebimentos |
| Operadoras | `vendaCartaoAmount` | Valor das vendas em cartão |
| Operadoras | `taxaCartaoPerc` | Percentual da taxa de cartão |
| Operadoras | `vendaMarketplaceAmount` | Valor das vendas por marketplace |
| Operadoras | `taxaMarketplacePerc` | Percentual da taxa de marketplace |
| Custos fixos | `custoFixoPlanoSaudeAmount` | Plano de saúde |
| Custos fixos | `custoFixoFolhaFuncionariosAmount` | Folha dos funcionários |
| Custos fixos | `custoFixoProlaboreAmount` | Pró-labore |
| Custos fixos | `custoFixoRetiradaProlaboreAmount` | Retirada de lucro / pró-labore |
| Custos fixos | `custoFixoRetiradaResultadoAmount` | Retirada de lucro / resultado |
| Custos fixos | `custoFixoParcelaFinanciamentoAmount` | Parcelas de financiamento |
| Custos fixos | `custoFixoAssessoriaMarketingAmount` | Assessoria de marketing |
| Custos fixos | `custoFixoTrafegoPagoAmount` | Tráfego pago |
| Custos fixos | `custoFixoFaturaCartaoAmount` | Fatura do cartão de crédito |
| Custos fixos | `custoFixoTotalAmount` | Total dos custos fixos |
| Custos variáveis | `custoVariavelInsumosAmount` | Insumos |
| Custos variáveis | `custoVariavelEntregaAmount` | Entregas |
| Custos variáveis | `custoVariavelImpostosAmount` | Impostos |
| Custos variáveis | `custoVariavelTotalAmount` | Total dos custos variáveis |
| Não operacional | `entradasNaoOperacionaisAmount` | Entradas não operacionais |
| Não operacional | `saidasNaoOperacionaisAmount` | Saídas não operacionais |
| Investimentos | `entradasInvestimentoAmount` | Entradas de investimento |
| Investimentos | `saidasInvestimentoAmount` | Saídas de investimento |
| Referência | `accountantDreSheetUrl` | Link da planilha/DRE da contadora |
| Observações | `notes` | Anotações do fechamento |

## Regras atuais de cálculo

```text
Receita bruta da página =
  receita recebida pelo banco + receita em dinheiro

Taxa de cartão =
  vendas em cartão × percentual da taxa / 100

Taxa de marketplace =
  vendas por marketplace × percentual da taxa / 100

Receita líquida =
  receita bruta − taxa de cartão − imposto calculado − taxa de marketplace

Margem de contribuição =
  receita bruta − total dos custos variáveis

Resultado líquido =
  margem de contribuição − total dos custos fixos

Saldo não operacional =
  entradas não operacionais − saídas não operacionais

Saldo de investimento =
  entradas de investimento − saídas de investimento

Resultado de caixa global =
  resultado líquido + saldo não operacional + saldo de investimento

Outros custos fixos =
  total dos custos fixos − soma dos custos fixos detalhados

Outros custos variáveis =
  total dos custos variáveis − insumos − entregas − impostos

Ponto de equilíbrio =
  total dos custos fixos /
  (1 − total dos custos variáveis / receita bruta)

Margem de contribuição (%) =
  margem de contribuição / receita bruta × 100

Resultado líquido (%) =
  resultado líquido / receita bruta × 100
```

O cálculo do ponto de equilíbrio tem proteções para receita zero e denominador zero.

### Particularidades que precisam ser respeitadas

- O nome “receita bruta” na página representa a soma dos recebimentos bancários com dinheiro. Não presumir que seja equivalente à receita bruta contábil.
- O faturamento mensal é informativo e não substitui a receita recebida nos cálculos acima.
- O resultado líquido parte da receita bruta da página, não do indicador chamado receita líquida.
- Para calcular a receita líquida, a ação converte o imposto informado em percentual sobre a receita bruta, arredonda esse percentual para duas casas e o aplica novamente sobre a receita. Isso pode gerar diferença de centavos em relação ao imposto informado.
- Os totais dos custos fixos e variáveis são informados separadamente. Os campos “outros” são calculados pela diferença; não devem ser somados novamente aos totais.
- A ação atual aceita diferenças negativas em “outros”; a análise deve sinalizar componentes maiores que o total, sem ajustar silenciosamente os números.
- O formulário usa `custoFixoTrafegoPagoAmount`, mas a gravação atual salva esse valor em `custoVariavelMarketingAmount`. O schema também possui `custoFixoTrafegoPagoAmount`. O implementador precisa conferir a compatibilidade na leitura e gravação antes de importar.
- A ação atual trata campos numéricos ausentes como zero. Um importador parcial precisa preservar os valores existentes que não foram mapeados; não basta enviar um formulário incompleto à ação atual.
- Há campos legados no modelo. O mapeamento deve priorizar o contrato atual da tela e explicitar qualquer necessidade de compatibilidade.

## Cuidados na análise dos Excel

1. Identifique se os valores são por caixa, competência ou uma mistura.
2. Diferencie faturamento, recebimento bancário, dinheiro e transferências entre contas.
3. Verifique se os recebimentos já estão líquidos das taxas das operadoras, evitando descontá-las novamente.
4. Não some um subtotal novamente às linhas que o compõem.
5. Confira se a fatura de cartão contém despesas já detalhadas em outras contas.
6. Diferencie pró-labore, distribuição de lucros e outras retiradas. Não presuma que os três campos de retiradas sejam intercambiáveis.
7. Não classifique automaticamente empréstimos, aportes e investimentos como receita operacional. Registre as dúvidas de classificação.
8. Diferencie célula vazia, valor zero e informação inexistente. Informação ausente deve permanecer pendente, sem ser convertida automaticamente em zero.
9. Preserve resultados negativos e documente a convenção de sinais das despesas e estornos.
10. Se houver vários meses ou valores acumulados, identifique cada período e não misture acumulado com movimento mensal.
11. Confira fórmulas, totais, linhas ocultas e células mescladas quando acessíveis. Se um resultado de fórmula não estiver disponível, declare essa limitação.
12. Trate valores brasileiros, como `1.234,56`, e percentuais reais do Excel corretamente. Não confunda um percentual armazenado como `0,025` com 0,025% quando a célula exibe 2,5%.
13. Se houver apenas uma taxa monetária, proponha derivar o percentual somente quando a base correspondente estiver identificada e for compatível; documente o cálculo e o arredondamento.
14. Não altere fórmulas da aplicação apenas para fazer o resultado coincidir com a planilha. Explique primeiro a diferença e a decisão necessária.

## Entregáveis esperados da análise

### 1. Estrutura dos arquivos

Resuma cada arquivo: abas, períodos, cabeçalhos, unidades, linhas relevantes e totais. Identifique o que é recorrente no modelo da contadora e o que muda de um mês para outro.

### 2. Mapeamento rastreável

Prepare uma tabela contendo:

| Arquivo | Aba | Célula ou intervalo | Descrição original | Período | Campo de destino | Valor | Transformação ou soma | Confiança e dúvidas |
|---|---|---|---|---|---|---|---|---|

Classifique as correspondências como confirmadas, propostas ou sem correspondência. Não invente endereços de células.

### 3. Conciliação

Compare os totais da planilha com os indicadores que a página calcularia. Mostre diferenças de classificação, regime, sinais, duplicidade e arredondamento. Separe o resultado da contadora do resultado calculado pelas regras atuais da página.

### 4. Perguntas necessárias

Liste apenas as perguntas que precisam da minha decisão para concluir o mapeamento. Para cada pergunta, diga quais campos ou totais são afetados.

### 5. Regras reutilizáveis

Proponha regras para importar os próximos meses do mesmo formato, preferindo identificação por cabeçalhos, nomes das contas e estrutura. Se endereços fixos de células forem necessários, documente como detectar mudanças de layout e interromper um mapeamento inseguro.

### 6. Prompt de implementação

Produza um prompt autossuficiente para o agente de programação, incorporando o mapeamento confirmado, exemplos reais, dúvidas pendentes e os requisitos abaixo.

## Requisitos para o futuro importador

- Integrar o upload de Excel à página existente.
- Identificar e permitir confirmar o período. Para arquivos com vários meses, permitir revisar os períodos individualmente.
- Mostrar prévia antes de salvar, com valores, origem e campos sem correspondência.
- Comparar valores importados com os já salvos.
- Permitir revisar e corrigir o mapeamento ou os valores antes da gravação.
- Preservar campos existentes não encontrados no arquivo e distinguir ausência de zero explícito.
- Exigir revisão explícita antes de substituir dados de um fechamento existente.
- Reutilizar as regras de cálculo da aplicação, conferindo a consistência entre prévia e gravação.
- Evitar duplicatas por mês e ano, inclusive ao importar novamente o mesmo arquivo.
- Não incluir totais e detalhes em duplicidade.
- Sinalizar divergências de conciliação com explicação compreensível.
- Mostrar claramente quais períodos foram salvos e quais permaneceram pendentes ou falharam.
- Usar exemplos reais dos arquivos para testes focados de extração, mapeamento, período, sinais, números brasileiros, dados ausentes e reimportação.
- Manter o padrão visual da aplicação; componentes Select devem usar shadcn/ui.
- Respeitar as instruções locais do repositório, incluindo ativar Node com nvm, não executar tsc e atualizar o grafo/wiki após alterações de código.
- Não fazer deploy nem alterar banco remoto durante a implementação sem autorização específica.

## Arquivos de referência para o agente de programação

- `apps/zeus/app/routes/admin.financeiro.fechamento-mensal._index.tsx`: loader, ação de gravação, estado do formulário e interface principal.
- `apps/zeus/app/routes/admin.financeiro.fechamento-mensal.tsx`: layout da rota.
- `apps/zeus/app/routes/admin.financeiro.fechamento-mensal.visualizar.tsx`: visualização do fechamento.
- `app/domain/finance/compute-net-revenue-amount.ts`: cálculo da receita líquida.
- `app/domain/finance/calc-monthly-close-totals.ts`: cálculo de indicadores a partir dos dados salvos, incluindo compatibilidade com campos legados.
- `prisma/schema.prisma`: modelo `FinancialMonthlyClose`.

Esses caminhos são referências para quem tem acesso ao repositório. Se os arquivos de código não estiverem anexados ao chat, use este documento como contexto e não afirme ter inspecionado o código.

## Próximo passo após a análise

Devolver ao agente de programação os Excel originais, a tabela de mapeamento, as respostas às dúvidas e o prompt final. Os arquivos originais são necessários para conferir a extração e implementar a importação com exemplos reais.
