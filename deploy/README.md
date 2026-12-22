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

## Homologação pública pelo IP estático

O host usa o projeto Docker existente, o arquivo privado `/home/ubuntu/smarttrack-hml/.env.hml` e as configurações instaladas em `/opt/smarttrack-hml`. Depois da instalação HTTPS, não execute `hml.sh` sobre esse projeto. O perfil interno substituiria a configuração pública.

Pré-requisitos para habilitar os timers incluem o banco inicializado, o serviço `smarttrack-pgbackup.service`, as imagens locais do PostgreSQL 16 e Caddy 2, a rede livre 172.30.74.0/29 e o certificado Certbot `smarttrack-hml` já emitido pelo perfil shortlived, com o webroot `/webroot` montado em `/var/lib/smarttrack-acme`. Execute `sudo PUBLIC_IP=IP_DA_INSTANCIA bash deploy/install-timers.sh` na revisão conferida. O Certbot verifica a renovação a cada seis horas. Mantenha a porta 80 disponível para o desafio HTTP e redirecionamento.

O serviço de publicação consulta o GitHub a cada três minutos. Exige o repositório público original, o SHA atual de develop e sucesso dos jobs inventory e release do workflow rfid.yml em push. Ele constrói o aplicativo pelo SHA, faz backup, aplica migrações sem recriar dados de demonstração e verifica a API, as duas interfaces e o worker. Apenas quem pode publicar em develop deve ter permissão de atualizar esse código. Alterações da infraestrutura, inclusive Compose e scripts, exigem reinstalação revisada no host.

Confira `sudo cat /opt/smarttrack-hml/deployed` e `sudo journalctl -u smarttrack-publish-hml.service`. Em falha na ativação, o serviço tenta recuperar a imagem anterior se houver uma revisão registrada. O banco não é revertido automaticamente. Após corrigir a causa, publique outra revisão ou remova o marcador `/opt/smarttrack-hml/failed` e inicie o serviço novamente. Para suspender publicações use `sudo systemctl disable --now smarttrack-publish-hml.timer`.
