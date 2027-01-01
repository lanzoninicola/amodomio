# Publicação no Dokploy

| Branch remota | Aplicação | Compose |
|---|---|---|
| `master` | Zeus e workers | `docker-compose.zeus.yml` |
| `deploy/public` | Site público e cardápio | `docker-compose.public.yml` |

O Zeus já acompanha `master`. Manter essa configuração. Qualquer push nessa branch, inclusive de alterações do público ou compartilhadas, pode disparar o Zeus.
No serviço separado do Public, configurar `deploy/public` como branch e habilitar o deploy automático por push. Os scripts apenas enviam commits pelo Git; não chamam a API do Dokploy nem confirmam o resultado do deploy.

## Comandos

Executar na `master`, com as alterações revisadas e commitadas. Ativar o Node do projeto:

```bash
source ~/.nvm/nvm.sh >/dev/null 2>&1
nvm use >/dev/null 2>&1
npm run deploy:zeus
npm run deploy:public
# Alternativa para publicar o mesmo commit nos dois destinos:
npm run deploy:all
```

- `deploy:zeus`: cria um commit com todas as alterações pendentes, se houver, e envia para `origin/master`.
- `deploy:public`: promove o commit atual para `origin/deploy/public`. Exige que esse commit já seja o de `origin/master`; não envia `master` implicitamente.
- `deploy:all`: verifica os dois destinos antes dos pushes e envia o mesmo commit primeiro para `master`, depois para `deploy/public`.

O primeiro `deploy:public` ou `deploy:all` cria a branch remota `deploy/public` caso não exista. Nenhuma branch local é criada ou trocada. Em `deploy:zeus` e `deploy:all`, o script executa `git add -A` e cria um commit se houver alterações pendentes, incluindo arquivos novos e exclusões. Revise as alterações antes de executar. A mensagem padrão é `chore: save pending changes before deploy`; use `DEPLOY_COMMIT_MESSAGE` para personalizá-la. O comando `deploy:public` exige árvore limpa. O script atualiza as referências remotas e recusa conflitos, retrocessos ou divergências. Não faz merge, force push, migrações nem alterações de DNS. Se o destino já contém o commit, informa que não solicitou novo deploy; para repetir o deploy desse commit, usar o painel do Dokploy.

As publicações de `deploy:all` são sequenciais e não atômicas: se o segundo push falhar, Zeus pode já estar publicando. Corrigir a falha e repetir o comando promove o destino pendente. Os builds também podem concluir em momentos diferentes. Mudanças compartilhadas e de banco precisam continuar compatíveis com as versões dos dois serviços; migrações são uma etapa explícita e separada.

Após um push, conferir no Dokploy o commit, o resultado do build, a saúde do serviço e o funcionamento da aplicação. O sucesso do Git não confirma disponibilidade nem entrega de tarefas dos workers.

## Transição da Vercel

`deploy:vercel` e seu script permanecem legados durante a transição e conservam seu comportamento antigo de commit automático. Não fazem parte deste fluxo. Depois de validar o domínio público no Dokploy e desativar a hospedagem antiga, remover esses comandos e aposentar `vercel-dev`/`vercel-prod` em etapa própria.

## Validação local dos scripts

```bash
bash -n scripts/deploy-dokploy.sh
python3 scripts/deploy-dokploy.test.py
```

Os testes usam repositórios temporários e um remoto bare local. Não acessam o remoto do projeto nem disparam deploy.
