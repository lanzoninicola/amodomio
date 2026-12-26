# Handlers compartilhados

`src/routes/` preserva os contratos usados por Public e Zeus. As rotas de cada aplicação exportam apenas os handlers que lhes pertencem.
Public exporta somente leitura de settings e status da loja; Zeus também exporta escrita. O handler de listagem de mídia é leitura nos dois destinos.
Este pacote contém código de servidor e não deve ser importado por componentes de navegador.
