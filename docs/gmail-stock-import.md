# Notas fiscais do Gmail

Em `/admin/import-stock-movements`, **Importar do Gmail** permite conectar a caixa de notas fiscais, buscar anexos XML e criar um lote no fluxo existente de revisão. A importação é manual: não há sincronização automática nem lançamento de estoque ao consultar os e-mails.

## Configuração

1. No projeto Google Cloud do Amodomio, habilite a Gmail API e configure a tela de consentimento OAuth. Adicione `https://www.googleapis.com/auth/gmail.readonly`. Em modo de teste, inclua a conta que recebe as notas como usuário de teste. O Google pode exigir verificação para uso externo do escopo restrito de leitura do Gmail.
2. Crie credenciais **ID do cliente OAuth → Aplicativo da Web**. Uma chave de API não permite ler a caixa de e-mails.
3. Cadastre `https://zeus.amodomio.com.br/auth/gmail/callback` como URI de redirecionamento autorizada. Para desenvolvimento, cadastre também o callback localhost exato, por exemplo `http://localhost:3001/auth/gmail/callback`. A aplicação escolhe automaticamente o callback pelo endereço usado para acessar o Zeus, incluindo a porta. Não é necessário trocar settings entre ambientes; registros antigos `gmail.callback.url` são removidos automaticamente ao abrir Settings ou a integração.
4. No servidor Zeus, configure `GMAIL_CLIENT_SECRET` e `GMAIL_TOKEN_ENCRYPTION_SECRET` (segredo aleatório exclusivo, estável entre reinícios). O client ID pode ser fornecido em `GMAIL_CLIENT_ID` ou pelo setting abaixo. Não publique segredos no frontend ou no repositório.
5. Em `/admin/administracao/settings`, contexto `stock-gmail`, preencha `gmail.client.id` (ou use `GMAIL_CLIENT_ID` no servidor) e `gmail.account.email` com a caixa real do Amodomio. Esses registros são criados com contexto, nome, tipo e valor padrão ao abrir Settings ou a integração. O callback não é mais configurado no banco.
6. Entre como administrador, clique em **Conectar Gmail** e autorize a conta configurada. A conta selecionada será conferida usando o perfil da Gmail API; uma conta diferente não substitui a conexão existente.

## Uso e limites

- A busca padrão considera 90 dias e anexos XML, com 10 e-mails por página. Os filtros usam a sintaxe do Gmail; há navegação para a próxima página.
- **Criar lote em rascunho** baixa o anexo selecionado, valida o XML e salva um lote em `draft`, mantendo a busca e os anexos na mesma tela. A criação não refaz a busca no Google. **Abrir lote** permite revisar em outra aba sem perder os resultados. Revise produtos, correspondências de fornecedores, conversões, custos e impostos antes de confirmar o lançamento.
- A tabela mostra **Sem lote**, **Rascunho**, **Lote criado**, **Parcialmente importado**, **Importado no estoque**, **Estornado** ou **Arquivado** conforme os registros salvos. A indicação de lançamento considera os movimentos ativos, sem confundir lote criado com estoque lançado. **Atualizar situação dos lotes** consulta somente o banco. Anexos já vinculados oferecem **Abrir lote** em vez de nova criação.
- O vínculo do anexo usa conta Gmail, ID da mensagem e parte MIME, persistido no lote. Uma repetição do mesmo anexo consulta o banco antes de chamar o Google. Uma mensagem nova com a mesma nota pode exigir a primeira leitura do XML para identificar a chave fiscal; depois fica vinculada ao lote existente. Lotes antigos podem ser reconhecidos por mensagem e nome do arquivo quando essa correspondência não é ambígua.
- Aceita XML `nfeProc` de NF-e modelo 55, venda normal em produção, com protocolo `cStat=100` e chave correspondente. O protocolo é lido do XML; não há consulta à SEFAZ para detectar cancelamentos posteriores nem validação da assinatura digital.
- Quantidades e unidades vêm de `qCom`/`uCom`. O custo considera `vProd - vDesc`, dividido pela quantidade comercial. O frete total é informado no lote; tributos, seguro e outras despesas precisam de revisão conforme a política de custos da empresa.
- As datas originais da NF-e são preservadas no lançamento. A chave fiscal identifica o lote de forma determinística: cliques repetidos, mensagens repetidas e criações concorrentes abrem o mesmo lote existente. Essa proteção é específica da origem Gmail e não identifica automaticamente lançamentos antigos de outras origens. Excluir um lote permite recriá-lo; continuam valendo as verificações de linhas já aplicadas do importador.
- Limites: XML de até 5 MB e 2.000 produtos. DTD/entidades externas, XML malformado, devoluções, ajustes e homologação são rejeitados. PDF, imagem, ZIP, links e notas municipais não são processados por esta integração.
- A permissão OAuth permite ler a caixa, embora a interface consulte anexos XML. Não envia, altera, marca como lido ou exclui e-mails. Somente dados da nota escolhida são persistidos no lote; os tokens ficam criptografados no servidor em `gmail.oauth.encrypted`.
- **Desconectar** exclui os tokens locais. Para revogar também a autorização no Google, remova o acesso do aplicativo na conta Google. Não apaga lotes ou movimentos já criados.

Referências: [OAuth para aplicativos Web](https://developers.google.com/workspace/gmail/api/auth/web-server), [escopos Gmail](https://developers.google.com/workspace/gmail/api/auth/scopes), [anexos Gmail](https://developers.google.com/workspace/gmail/api/reference/rest/v1/users.messages.attachments/get).

## Acesso negado após deploy (HTTP 403)

A integração exige uma conta ativa com perfil `admin` ou `superAdmin` no banco usado pelo Zeus. O acesso é conferido no cadastro atual por ID (ou e-mail para sessões antigas), em vez de depender dos perfis guardados no cookie de login. Uma sessão antiga continua identificando o usuário, mas não mantém permissões que tenham sido revogadas nem impede permissões já concedidas no cadastro. Estar na whitelist de login Google, por si só, não concede administração.

Se o erro persistir, confira a conta autenticada em `/admin/users` e se `PRISMA_DB_URL` no serviço Zeus do Dokploy aponta para o banco esperado. O 403 “Acesso restrito a administradores” ocorre antes da conexão com o Gmail; não indica falha nas credenciais OAuth ou na URI de retorno.
