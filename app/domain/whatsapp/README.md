# Provider WhatsApp

Em `/admin/administracao/settings`, use o registro de contexto `whatsapp`, nome
`provider`, tipo `string`, valor `zapi` ou `wuzapi`. A abertura da lista cria o
registro com padrão `zapi`, preservando a integração atual. A escolha é consultada
em cada operação, sem reiniciar o servidor. Valores inválidos bloqueiam operações.

Configure no servidor (nunca com prefixo VITE):

- `WUZAPI_TOKEN`: token do usuário/instância WuzAPI.
- `WUZAPI_BASE_URL`: opcional; padrão `https://wuzapi.amodomio.com.br`.

As credenciais Z-API existentes continuam sendo utilizadas quando `provider=zapi`.
Os chamadores existentes de `zapi.service.server.ts` passam pelo dispatcher
`whatsapp-provider.server.ts`, mantendo validações e integração CRM.

WuzAPI usa `Token`, texto `POST /chat/send/text` (`Phone`, `Body`), vídeo
`POST /chat/send/video` (`Phone`, `Video`, `Caption`), contatos
`GET /user/contacts`, e conexão `/session/status`, `/session/connect`, `/session/qr`.
Requer `connected` e `loggedIn` para enviar. Não há fallback para outro provider.

Texto, imagem e vídeo podem ser publicados no Status: o adapter usa os mesmos
endpoints de envio com `Phone=status@broadcast`. A audiência segue a privacidade
de Status da conta no WhatsApp. `delayMessage` espera de 0 a 30 segundos antes da
consulta de conexão e do envio; valores fora desse intervalo retornam 422. Não é
um agendador durável: o processo precisa continuar ativo durante a espera.
`viewOnce` é encaminhado como `ViewOnce` em imagens e vídeos. **É necessário
publicar a alteração do fork local `amodomio-wuzapi`** para aplicar o envelope
WhatsApp de visualização única; versões anteriores ignoram esse campo.

Referência do fork: https://github.com/lanzoninicola/wuzapi/blob/main/handlers.go
O header `Token` segue o exemplo fornecido para o fork.

Envios são registrados antes do POST, com namespace próprio para WuzAPI, e ficam
`accepted` após confirmação com `data.Id`, ou `sent` quando o fork também retorna
`data.Details=Sent` após o ACK do WhatsApp. Isso não significa entrega ao cliente.
Sem confirmação ou em timeout ficam `unknown`; não há retries automáticos.
Os webhooks Z-API existentes continuam específicos da Z-API.

## Webhook WuzAPI

Endpoint da aplicação: `POST /webhooks/wuzapi`.
Configure no servidor da aplicação:

- `WUZAPI_WEBHOOK_HMAC_KEY`: mesma chave HMAC configurada no usuário WuzAPI.
- `WUZAPI_WEBHOOK_USER_ID`: ID exato do usuário/instância WuzAPI autorizado.

No WuzAPI, configure a chave com `POST /session/hmac/config`
(`{"hmac_key":"uma-chave-aleatoria-de-pelo-menos-32-caracteres"}`) e a URL da
aplicação com `POST /webhook`, incluindo eventos `Message` e `ReadReceipt`.
Não use o token de API como chave HMAC. Configure `WEBHOOK_FORMAT=json` de
preferência; o formato padrão `application/x-www-form-urlencoded` também é aceito.
O receiver valida `x-hmac-signature` SHA-256 sobre os bytes exatos e o `userID`.
Corpos são limitados a 1 MiB. Para mídia, prefira entrega por URL/S3 no WuzAPI em
vez de anexos/base64 grandes. Multipart não é aceito: o fork usa assinatura
canônica diferente para arquivos; configure eventos em JSON com URL de mídia.

Mensagens diretas com telefone PN válido passam pelo mesmo fluxo da Z-API:
CRM, respostas de tráfego/ausência e fila do agente. Grupos e Status de terceiros
são ignorados. LIDs só são convertidos quando o evento fornece um PN alternativo;
LID sem telefone conhecido não vira um número inventado. Ecos de mensagens
próprias não disparam respostas e envios rastreados não duplicam eventos CRM.
A recepção só dispara respostas quando o provider ativo é WuzAPI.

Recibos `Delivered` e `Read` atualizam o acompanhamento e o mesmo evento CRM;
`ReadSelf` é ignorado. O namespace WuzAPI impede colisões com IDs Z-API.
Recibos continuam aceitos após trocar o provider, inclusive quando chegam antes
da resposta HTTP do envio. Callbacks duplicados e fora de ordem são reconciliados.

Eventos de entrada são reivindicados por ID em `wpp_events` antes de efeitos
externos, para impedir respostas duplicadas em retries. Falhas ficam marcadas
com `processing=failed`, exigindo investigação; não são reprocessadas
automaticamente porque uma resposta pode já ter sido enviada. Isso prioriza não
duplicar envios em falhas parciais.

Imagens usam `/chat/send/image` com URL em `Image`; botões usam
`/chat/send/buttons`; avatar usa POST `/user/avatar`, conforme routes.go do fork.

## Página de testes

`/admin/whatsapp/testes` (aba **Testar providers**) permite a administradores
selecionar Z-API ou WuzAPI para consultar conexão ou enviar texto, imagem e vídeo.
A seleção vale só para a requisição de teste; não altera `whatsapp/provider`.
O padrão inicial segue o provider ativo, também identificado no menu do cabeçalho.
Envios de teste são reais e usam o acompanhamento normal de mensagens.

## Navegação

O layout `/admin/whatsapp` mantém o provider ativo visível em todas as páginas
e renderiza as abas no `Outlet`: `envios`, `testes`, `contatos`, `logs` e
`importacoes`. Links antigos `/admin/zapi/*` redirecionam preservando filtros;
POST usa 307 para manter método e corpo. A API de cabeçalho canônica é
`/api/whatsapp/connection`; a URL anterior continua compatível.
Contatos, cache de importação, histórico de importações e logs são separados
pelo provider ativo. Os logs WuzAPI são de auditoria e ficam somente para leitura.
