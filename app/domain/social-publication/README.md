# Distribuição de publicações

A aba `/admin/marketing/publicacoes/:id/distribuir` reutiliza as mídias do
`ContentPost` e envia uma mídia aos canais escolhidos: WhatsApp Status,
Instagram feed/Reels, TikTok, Google Meu Negócio e YouTube Shorts. As abas de
Stories e WhatsApp existentes continuam disponíveis.

Cada canal tem uma execução e um estado próprios. `publishing` bloqueia envios
concorrentes; `processing` guarda o identificador externo sem afirmar que o post
está publicado. A tela consulta os canais em processamento a cada 15 segundos e oferece consulta
manual. O processador descrito abaixo permite concluir os envios com o navegador
fechado, incluindo `media_publish` do Instagram após o container ficar pronto.

Canais já enviados são ignorados nas novas tentativas. Falhas exigem conferir a
conta e marcar a confirmação de nova tentativa. Um envio interrompido por mais
de dez minutos pode ser liberado manualmente; conferir a rede antes de reenviar
é necessário porque uma interrupção não prova que a plataforma recusou o envio.
Arquivar o conteúdo não remove posts permanentes: eles exigem remoção na rede.

## Inspeção das integrações

O layout `/admin/marketing/integracoes`, acessível pelo menu **Integrações**, reúne o status dos canais e
oferece acesso às páginas dedicadas por canal:
`/admin/marketing/integracoes/tiktok`, `/admin/marketing/integracoes/instagram`,
`/admin/marketing/integracoes/whatsapp`, `/admin/marketing/integracoes/google`,
`/admin/marketing/integracoes/youtube` e `/admin/marketing/integracoes/cardapio`.
O Pixel Facebook também está disponível em `/admin/marketing/integracoes/facebook-pixel`.
Os endereços anteriores redirecionam preservando os parâmetros e, em POST, o método e o corpo (307).

O TikTok usa as subrotas `/admin/marketing/integracoes/tiktok/producao` e
`/admin/marketing/integracoes/tiktok/sandbox`. A raiz abre o ambiente ativo.
Os formulários dessas páginas gravam a client key, o callback e os IDs nos
Settings já existentes do banco; o App ID é compartilhado entre os ambientes.
A integração lê esses mesmos registros, com prioridade sobre os valores do
servidor. Secrets continuam no servidor, como no Instagram.

Salvar ou conectar um ambiente não o ativa automaticamente. O botão
**Usar Produção/Sandbox nas publicações** altera `tiktok.environment` explicitamente
após verificar a presença das configurações e dos secrets daquele ambiente.
A conexão usa o ambiente da subrota e retorna a ela após o OAuth, sem alterar o
ambiente ativo. Autorizações iniciadas pelo editor continuam usando o ambiente
ativo e são recusadas se ele mudar antes do callback. O ambiente ativo é o
valor de `tiktok.environment` (`production` por padrão ou `sandbox`), editável na
lista genérica de Settings, contexto `marketing-social`.

Produção preserva `tiktok.client.key`, `tiktok.callback.url` e o secret de servidor
`TIKTOK_CLIENT_SECRET`. Sandbox usa `tiktok.sandbox.client.key`,
`tiktok.sandbox.callback.url` e **somente** `TIKTOK_SANDBOX_CLIENT_SECRET`.
Também aceita `TIKTOK_SANDBOX_CLIENT_KEY` e `TIKTOK_SANDBOX_CALLBACK_URL` como
fallback quando os respectivos Settings estão vazios. Valores não vazios em
Settings têm prioridade. `tiktok.app.id` e `tiktok.sandbox.id` identificam o link
para o portal e não substituem as credenciais.

Após escolher e configurar o ambiente, conecte a conta nessa página. Os tokens
são independentes (`tiktok.oauth.encrypted` para produção e
`tiktok.sandbox.oauth.encrypted` para sandbox). Trocar a client key exige
reconexão. No OAuth iniciado pelo editor, mudar o ambiente cancela a autorização.
Nas subrotas, a autorização permanece vinculada ao ambiente selecionado. Mudar
a configuração com o editor aberto exige atualizar e confirmar novamente.
Novos envios guardam o ambiente e a client key pública para consultar o status
com a conexão original; envios anteriores a essa separação usam produção.
Secrets e tokens nunca são enviados pela página de inspeção.

O status de autorização armazenada não comprova aprovação no TikTok nem
verificação de domínio. A inspeção usa o servidor em que a aplicação está
executando; não consulta os valores de outros deployments da Vercel.

## Configuração

Os registros são criados pela central ou pela lista genérica em
`/admin/administracao/settings`, contexto `marketing-social`:

| Nome                       | Valor                                                                                     |
| -------------------------- | ----------------------------------------------------------------------------------------- |
| `tiktok.client.key`        | Client key do app TikTok                                                                  |
| `tiktok.callback.url`      | `https://zeus.amodomio.com.br/auth/social/tiktok/callback`                                 |
| `google.client.id`         | Client ID do app OAuth Web do Google                                                      |
| `google.callback.url`      | `https://zeus.amodomio.com.br/auth/social/google/callback`                                 |
| `google.business.location` | `accounts/ACCOUNT_ID/locations/LOCATION_ID`                                               |
| `media.allowed.hosts`      | Domínios exatos das mídias, separados por vírgula; usado para baixar vídeo para o YouTube |

Configure apenas no ambiente do servidor:

```dotenv
SOCIAL_TOKEN_ENCRYPTION_SECRET=<segredo aleatorio longo e estavel>
TIKTOK_CLIENT_SECRET=<client secret do TikTok>
SOCIAL_GOOGLE_CLIENT_SECRET=<client secret OAuth do Google>
```

Como alternativa aos Settings, os identificadores/URLs aceitam
`TIKTOK_CLIENT_KEY`, `TIKTOK_CALLBACK_URL`, `SOCIAL_GOOGLE_CLIENT_ID`,
`SOCIAL_GOOGLE_CALLBACK_URL` e `SOCIAL_MEDIA_ALLOWED_HOSTS`.

Tokens são armazenados criptografados com AES-256-GCM nas entradas
`google.oauth.encrypted` e `tiktok.oauth.encrypted` do mesmo contexto. A lista
genérica exibe somente o texto criptografado; não edite esses valores. Preserve
`SOCIAL_TOKEN_ENCRYPTION_SECRET` entre deploys. A autorização é restrita a admin
ou superAdmin; o OAuth valida estado, provedor, usuário e prazo de dez minutos.
O refresh do token usa lock no PostgreSQL para proteger tokens rotativos.

## TikTok Developers

No app já criado:

1. Preencha ícone, nome, descrição verdadeira do uso, site, termos e privacidade.
2. Adicione Login Kit (Web) e Content Posting API / Direct Post.
3. Cadastre a URL de retorno exata definida acima e solicite somente `video.publish`.
   O nome e as opções da conta vêm de Creator Info, autorizado por esse mesmo escopo.
   `user.info.basic` não é necessário para este fluxo; revise também a seleção
   de escopos no Developer Portal. Autorizações existentes com permissões extras
   continuam funcionando.
4. Em URL properties, verifique o domínio/prefixo HTTPS que hospeda as mídias.
   O envio usa `PULL_FROM_URL`.
5. Configure Settings e segredo no servidor, depois use **Conectar TikTok** na aba.
6. Teste sob as restrições de sandbox/app sem auditoria. Conteúdo público exige
   auditoria; as diretrizes restringem ferramentas exclusivas para contas internas.
   A existência do app ou desta integração não garante aprovação.

A tela consulta Creator Info, mostra o perfil e as opções de privacidade atuais,
exige escolha de privacidade e consentimento, oferece controles de interação e
identificação comercial. Não há visibilidade preselecionada no TikTok.

## Google e YouTube

No Google Cloud, configure consentimento OAuth e cliente do tipo Web, cadastre a
URL de retorno e habilite YouTube Data API v3 e as APIs do Business Profile
necessárias à conta. O Business Profile requer acesso aprovado às APIs, empresa
compatível e permissão na unidade. Aplicativos em teste/verificação têm restrições
próprias; uploads públicos do YouTube podem exigir auditoria do projeto.

Use **Conectar Google / YouTube**. O fluxo solicita `business.manage`,
`youtube.upload` e `youtube.readonly`. Escolha a conta/canal correto no Google;
a tela exibe o nome do canal YouTube autorizado. A unidade do Perfil da Empresa
é definida em `google.business.location`.

## Formatos e limites desta implementação

- WhatsApp: reutiliza o publicador de Status existente.
- Instagram: uma imagem no feed ou um vídeo como Reel, usando a conexão Meta existente.
- TikTok: uma foto ou vídeo por envio; o domínio das mídias deve ser verificado.
- Google: um post padrão com imagem. Para conteúdo originalmente em vídeo, cadastre
  também uma imagem e selecione-a no campo de imagem do Google. O mesmo clique
  envia o vídeo aos demais canais e a imagem ao Google.
- YouTube: vídeo vertical ou quadrado de até 180 segundos e 100 MB. O servidor
  precisa do executável `ffprobe` no PATH. O download exige domínio permitido,
  não segue redirects e recusa endereços privados. Não converte imagens em vídeos.
  A classificação como Short é decidida pelo YouTube; visibilidade privada é o padrão.

## Referências dos contratos

- https://developers.tiktok.com/doc/content-posting-api-reference-direct-post
- https://developers.tiktok.com/doc/content-posting-api-reference-photo-post
- https://developers.tiktok.com/doc/content-sharing-guidelines
- https://developers.google.com/my-business/reference/rest/v4/accounts.locations.localPosts
- https://developers.google.com/youtube/v3/guides/using_resumable_upload_protocol
- https://developers.facebook.com/docs/instagram-platform/instagram-api-with-facebook-login/content-publishing

## Operação e experiência de uso

- A mídia e o texto podem ser preparados enquanto as conexões são verificadas.
- **Salvar texto** salva título e legenda no conteúdo sem enviar aos canais.
- **Ativar e publicar** ativa um rascunho somente por ação explícita do operador.
- Cada canal mostra a conta, a disponibilidade e o estado do envio. Envios já
  realizados ficam bloqueados para evitar duplicação.
- Opções de privacidade, interações e identificação comercial aparecem somente
  para os canais selecionados. A privacidade do TikTok exige escolha a cada envio.
- As falhas não apagam os resultados dos demais canais. Um timeout fica como
  **Conferir envio**, pois o serviço pode ter recebido a publicação.
- A autorização OAuth retorna ao cadastro de origem; a integração só recebe
  caminhos locais válidos como retorno.

## Processador de pendências (necessário para concluir com a tela fechada)

Há duas formas de executar a mesma rotina, sem dependências adicionais:

1. Processo contínuo no servidor/Dokploy, separado do servidor web:

   ```bash
   npm run start:social-worker
   ```

   Configure `SOCIAL_WORKER_BASE_URL=https://zeus.amodomio.com.br` e a mesma
   `VITE_REST_API_SECRET_KEY` utilizada pela API existente. O script carrega o
   `.env` local, consulta a API a cada 15 segundos, não sobrepõe consultas e
   encerra com SIGINT/SIGTERM. Use HTTPS ao apontar para servidor remoto.

2. Scheduler externo chamando `POST /api/social-publications/process-pending`
   com o header `x-api-key`, no máximo seis vezes por minuto.

A API consulta um cadastro por ciclo, prioriza os mais antigos e mantém locks
no banco para que consultas simultâneas não republiquem o mesmo container.
Ela só processa conteúdo ativo e nunca inicia um novo upload automaticamente.
Falhas de consulta preservam o identificador externo para a próxima consulta.

O código não inicia nem implanta o processo remoto automaticamente. Sem o worker
ou scheduler configurado, mantenha a página aberta até a confirmação. A mudança
não requer alterações no schema ou migrações.

## Documentos públicos para configuração dos apps

Os diretórios `/terms` e `/privacy` organizam os documentos por serviço. Para a
central de publicações, use as páginas específicas nos painéis dos provedores:

- Termos: https://www.amodomio.com.br/terms/publicacoes
- Privacidade: https://www.amodomio.com.br/privacy/publicacoes
- Contato para suporte e solicitações sobre dados: info@amodomio.com.br

As páginas são públicas, não exigem login ou consulta ao banco e contêm seções
para TikTok, Instagram, Perfil da Empresa no Google, YouTube e WhatsApp Status.
Os links também aparecem no formulário de publicação. A declaração descreve o
módulo existente e não representa aprovação de aplicativos nem certificação
jurídica. A equipe deve manter os documentos e o atendimento das solicitações
alinhados à operação real, inclusive retenção, revogação e exclusão.

Estas URLs só estarão disponíveis no domínio público depois do deploy.

## Preparação para a review do TikTok — uso interno

Público confirmado em 20/12/2026: equipe interna A Modo Mio. O acesso continua
restrito a admin/superAdmin. Não descrever este sistema como um produto aberto
a outros criadores ou empresas.

**Elegibilidade pendente:** as diretrizes atuais do Direct Post excluem ferramentas
limitadas às contas administradas pela própria equipe. A conclusão dos testes e
um vídeo demonstrativo não resolvem esse impedimento. Consulte o suporte do
TikTok sobre o caso real antes de investir na submissão final; não há garantia
de aprovação. App Review e auditoria de Direct Post são verificações distintas.

Fontes verificadas em 20/12/2026:

- https://developers.tiktok.com/docs/en/content-sharing-guidelines
- https://developers.tiktok.com/docs/en/app-review-guidelines
- https://developers.tiktok.com/docs/en/content-posting-api-reference-query-creator-info

### Ensaio em sandbox

1. No Developer Portal, confirmar Sandbox, aplicativo e conta de teste autorizada.
   Usar as credenciais desse ambiente no servidor em que o ensaio será executado;
   não substituir credenciais de produção para o teste.
2. Confirmar callback, domínio web e páginas públicas de termos/privacidade.
   `/admin/mobile` é uma interface web responsiva, não um aplicativo nativo.
3. Em URL properties, verificar a propriedade do domínio/prefixo HTTPS do arquivo
   que será enviado. A lista local de hosts permitidos não comprova essa verificação.
4. Abrir a central mobile, conectar a conta de teste e conferir nome da conta,
   privacidades e interações retornadas por Creator Info. Limites de conta ou
   falhas nessa consulta precisam impedir a seleção e o envio ao TikTok.
5. Usar um vídeo curto, original e sem música de terceiros. Conferir prévia e
   legenda; não adicionar marca d'água automaticamente.
6. Selecionar explicitamente a privacidade disponível. Clientes sem auditoria têm
   restrições de conta e de visibilidade (`SELF_ONLY`); seguir as restrições
   exibidas pelo TikTok. Não testar parceria paga com visibilidade privada.
7. Conferir as opções comerciais e o aviso do rótulo aplicado. Na confirmação
   final, conferir conta, privacidade, prévia, legenda e declaração de termos.
   O consentimento deve ser renovado se o conteúdo ou as opções mudarem.
8. O operador confirma o envio de teste. Aguardar a confirmação final do TikTok;
   registrar também a conferência do conteúdo na conta de teste. Uma resposta de
   inicialização ou testes com mocks não provam a publicação real.
9. Manter a tela aberta até concluir o processamento ou confirmar a execução do
   worker. Não reenviar automaticamente se ocorrer timeout ou resultado incerto.

### Roteiro de gravação, após resolver a elegibilidade e concluir o ensaio

- Mostrar o domínio cadastrado e o acesso à central mobile.
- Mostrar a autorização TikTok e o retorno à mesma publicação, sem expor segredos.
- Mostrar seleção de mídia, prévia e edição da legenda.
- Abrir o canal TikTok: conta, privacidade escolhida manualmente, interações e
  declaração comercial; demonstrar os controles relevantes ao conteúdo usado.
- Mostrar a confirmação final e a aceitação dos termos junto ao botão de envio.
- Mostrar processamento e resultado final; conferir o conteúdo na conta TikTok.
- Demonstrar todos os produtos e escopos solicitados; a implementação pede apenas
  `video.publish`. Usar sandbox para a primeira review. Respeitar o limite do
  portal de cinco arquivos de até 50 MB cada.

### Descrição verdadeira para consulta ao suporte

> A Modo Mio is an internal bakery operations web application. Its publishing
> module is restricted to authorized A Modo Mio staff and is used to prepare
> original bakery photos and videos for the TikTok account managed by the team.
> The integration requests video.publish to retrieve creator information,
> collect posting choices and consent, submit content and check publishing
> status. It is not offered to external creators or other businesses. Please
> confirm whether this internal use case is eligible for your integration programs.

Nenhuma consulta ao suporte, submissão de review ou publicação real é executada
por este documento. Registrar a evidência do ensaio antes de declarar o fluxo
validado de ponta a ponta.
