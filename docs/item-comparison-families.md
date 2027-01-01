# Famílias e marcas dos itens existentes

Revisão de leitura do banco de produção em 31/12/2026. As alterações abaixo estão preparadas na migration; não foram aplicadas remotamente.

Foram lidos 234 itens compráveis não arquivados. Proposta: 15 famílias para 35 itens e 17 marcas explícitas para 32 itens.

## Vínculos de famílias

| Família | Unidade | Itens |
|---|---|---|
| Cremes de avelã | KG | Nutella; Creme Nutty 1,050kg |
| Farinhas de trigo | KG | Farinha De Trigo 00 Le5stagioni Napolitana; Farinha De Trigo 00 Le5stagioni Pasta Fresca 10 Kg; Farinha De Trigo 00 Le 5stagioni Superior 10kg; Farinha De Trigo 00 Manitoba (5 Stagioni); Farinha De Trigo Venturelli; Farinha Trigo Originale Coamo |
| Sêmolas de trigo duro | KG | Farinha 5 Stagioni Semola Grano Duro; Farinha Artigianale Semola; Farinha Semola Rimacinada 10kg |
| Requeijões | KG | Requeijão; Requeijão cremoso |
| Cremes de ricota | KG | Creme de ricota; Creme de ricota de bufala |
| Molhos pesto | KG | Molho pesto; Molho pesto caseiro |
| Abóbora cabotiá | KG | Cabotiá Kg; Moranga Kg Cabotia Flv Kg |
| Rúcula em natura | KG | Rúcula; Rucula em natura |
| Tomates em natura | KG | Tomate Em Natura; Tomates em natura |
| Mortadelas vegetais | KG | Mortadela Vegana; Mortad Vegetal 200g |
| Presuntos cozidos | KG | Presunto cozido; Presunto cozido italiano (importado) |
| Coca-Cola original 350 ml | UN | Coca Cola 350ml; Coca-Cola 350ml |
| Coca-Cola original 1 L | UN | Coca Cola 1l; Coca Cola (1L) |
| Desmoldantes spray 600 ml | UN | Desmoldante Spray 600 Ml |
| Azeites com manjericão | KG | Azeite ao manjericao; Oleo de oliva com manjericão |

As famílias de farinhas, sêmolas e presuntos permitem comparar produtos com características distintas; não autorizam substituição em receitas. Embalagens/tamanhos diferentes em UN não foram agrupados. Preparos distintos (cru, assado, refogado) foram mantidos separados. Marcas não explícitas não foram inferidas; Nutty permanece sem marca até confirmação.

## Aplicação

Aplicar as migrations de schema e vínculos revisados antes de publicar Zeus; gerar o Prisma Client no build de instalação como de costume. Não executar migrações no startup ou durante o build da imagem. A migration de vínculos só preenche campos vazios e pode ser revisada por nome exato.

## Uso

Gerenciar em `/admin/item-comparison-families`. Nos itens e na criação pela importação, selecionar marca/família ou cadastrar uma nova. Consultas de custos aceitam `familyId` e `brandId`; histórico global preserva os filtros na paginação. A lista por produtos permite filtrar o catálogo e os itens de uma lista existente.

Custos de comparação usam a unidade de consumo já normalizada e somente conversões físicas de G/KG e ML/L. Uma embalagem UN nunca é convertida para KG/L sem dados. Os custos e receitas individuais não são recalculados por vínculo de família.
