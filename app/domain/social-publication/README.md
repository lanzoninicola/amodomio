# Distribuição de publicações

A aba `/admin/marketing/publicacoes/:id/distribuir` reutiliza as mídias do
`ContentPost` e envia uma mídia aos canais escolhidos: WhatsApp Status,
Instagram feed/Reels, TikTok, Google Meu Negócio e YouTube Shorts. As abas de
Stories e WhatsApp existentes continuam disponíveis.

Cada canal tem uma execução e um estado próprios. `publishing` bloqueia envios
concorrentes; `processing` guarda o identificador externo sem afirmar que o post
está publicado. Enquanto a tela estiver aberta, consulta os canais em
processamento a cada 15 segundos. Também há consulta manual. Não há worker em
segundo plano nesta implementação: especialmente no Instagram, mantenha a tela
aberta até a confirmação, pois `media_publish` ocorre após o container ficar pronto.

Canais já enviados são ignorados nas novas tentativas. Falhas exigem conferir a
conta e marcar a confirmação de nova tentativa. Um envio interrompido por mais
de dez minutos pode ser liberado manualmente; conferir a rede antes de reenviar
é necessário porque uma interrupção não prova que a plataforma recusou o envio.
Arquivar o conteúdo não remove posts permanentes: eles exigem remoção na rede.

## Configuração

Os registros são criados pela central ou pela lista genérica em
`/admin/administracao/settings`, contexto `marketing-social`:

| Nome                       | Valor                                                                                     |
| -------------------------- | ----------------------------------------------------------------------------------------- |
| `tiktok.client.key`        | Client key do app TikTok                                                                  |
| `tiktok.callback.url`      | `https://www.amodomio.com.br/auth/social/tiktok/callback`                                 |
| `google.client.id`         | Client ID do app OAuth Web do Google                                                      |
| `google.callback.url`      | `https://www.amodomio.com.br/auth/social/google/callback`                                 |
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
3. Cadastre a URL de retorno exata definida acima e solicite `user.info.basic`
   e `video.publish`.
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
