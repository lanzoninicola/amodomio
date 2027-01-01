# Importação do fechamento mensal

A página `/admin/financeiro/fechamento-mensal` oferece **Importar Excel → informar mês/ano e selecionar arquivo → Analisar arquivo → revisar → Aprovar e salvar** em um diálogo integrado. A análise não grava dados. Os arquivos financeiros originais não fazem parte do repositório.

## Leitura e revisão

O parser aceita XLSX de até 10 MB, verifica o tamanho descompactado e limita a quantidade de células. Usa somente resultados salvos de fórmulas; não executa fórmulas, macros ou links externos. Caches indisponíveis ficam sem valor. Resultados numéricos zero são preservados, inclusive nos modelos de fórmulas do ExcelJS.

Mês e ano são informados explicitamente antes da análise. Divergência com o período encontrado no Excel bloqueia a análise e permite corrigir a seleção. O período precisa concordar entre nome do arquivo quando reconhecido, Fluxo de Caixa e lançamentos das abas auxiliares quando disponíveis. A importação trabalha com o período primário do arquivo, sem reimportar seu histórico. Cabeçalhos caixa e COMP, nomes de contas e limites da seção identificam os dados. Linhas ocultas são consideradas. A segunda ocorrência de INVESTIMENTOS representa saldo patrimonial e é ignorada.

Agrupamentos permanecem independentes dos detalhes. A revisão permite editar, ignorar e consultar a origem de cada candidato. Propostas de classificação aparecem como **Requer revisão**. Ausências preservam campos existentes. Em períodos novos, a aprovação explícita aceita zero para campos ainda sem valor, com aviso específico para agrupamentos essenciais ausentes.

Recebimentos bancários e dinheiro são propostas separadas da receita caixa da DRE e do faturamento COMP. Divergências são exibidas. Taxas somente são extraídas de tabelas com o mês correspondente. Painéis sem mês exigem conciliação com o faturamento e revisão explícita. Repasses não são interpretados como vendas brutas. Resgates não são classificados automaticamente. Financiamentos permanecem na classificação de origem; uma mudança manual exige ajustar os dois agrupamentos, conforme aviso da revisão.

## Cálculo e gravação

`build-monthly-close-data.ts` reúne o cálculo anteriormente executado pela ação manual. A prévia e ambas as modalidades de gravação utilizam essa função, preservando o arredondamento do percentual de imposto e as regras gerenciais existentes. Os detalhes não são somados novamente ao total. Outros negativos são sinalizados sem correção silenciosa.

A importação exige sessão autenticada, revisão explícita e confirmação adicional para substituir um fechamento. Campos monetários e percentuais são validados no servidor. O merge é feito contra o registro atual no servidor, incluindo observações e URL. Uma transação serializável verifica `updatedAt` antes do upsert pela chave única de ano/mês; alterações concorrentes exigem nova análise. Não há alteração de schema ou migração.

Tráfego pago mantém o campo legado e o campo atual sincronizados na gravação. Plano de saúde prioriza o campo atual e mantém leitura compatível com registros legados.

## Verificação localizada

Após ativar nvm:

```bash
npm exec -- vitest run app/domain/finance/monthly-close-import.test.ts apps/zeus/app/routes/monthly-close-import-action.test.ts
npm run build:zeus
npm run graphify:refresh
```

Os testes versionados usam somente dados sintéticos. Os cinco originais fornecidos foram exercitados localmente com o parser, sem gravar no banco. Testes da ação usam repositório simulado; não comprovam gravação em PostgreSQL nem interação visual no navegador.
