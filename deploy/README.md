# SmartTrack no Lightsail

As branches `codex/*` executam os testes de desenvolvimento. Depois dos testes, um push em `develop` prepara o pacote de homologação. Após a promoção do workflow para `main`, o ambiente `production` exige a aprovação do proprietário antes de gerar o pacote de produção. As regras de branch e revisão ficam nos ambientes do GitHub. A aprovação do pacote é independente da revisão de pull requests.

## Homologação interna

Use uma cópia dedicada de `develop` no Ubuntu com Docker, Compose v2 com suporte a `!reset`, Python 3 e curl. Confira a revisão testada e execute na raiz dessa cópia.

```sh
git rev-parse HEAD
sudo bash deploy/hml.sh
```

O instalador gera as credenciais iniciais em `.env.hml` com acesso restrito ao usuário que o executou. Guarde a senha e cadastre a chave TOTP da conta admin em um autenticador. Preserve o arquivo e os volumes nas atualizações. O projeto Docker `smarttrack-hml` usa dados fictícios. Nunca use o instalador de homologação para produção.

O Caddy atende somente em `127.0.0.1:8080`. Para usar a gestão e o coletor pelo computador com uma chave SSH já autorizada, abra o túnel abaixo e acesse [a gestão](http://localhost:8080/) ou [o coletor](http://localhost:8080/field/).

```sh
ssh -N -L 127.0.0.1:8080:127.0.0.1:8080 ubuntu@IP_ATUAL
```

O servidor não recebe atualizações automáticas do GitHub. Para atualizar, faça backup do banco, confira o CI em `develop`, atualize a cópia com `git pull --ff-only` e execute o instalador novamente. O banco e o worker ficam na rede interna do Compose. Produção requer credenciais, volumes e configuração de acesso próprios.
