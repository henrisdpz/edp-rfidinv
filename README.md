# SmartTrack | Inventário de equipamentos

## Inventário RFID de campo · API v1

A gestão RFID combina `frontend/src/rfid/main.jsx` e `apps/web`. O coletor offline fica em `apps/field` e a API e o worker em `apps/api`. As migrações e os dados demonstrativos ficam em `db`. Veja as [decisões, regras e retenção](docs/ADR.md) e o [contrato OpenAPI](docs/openapi.json). Use sempre um PostgreSQL vazio e dedicado na primeira instalação.

### Estrutura e comandos

O ponto de entrada no Windows é `./start.ps1`.

| Comando na raiz | Finalidade |
| --- | --- |
| `./start.ps1` | Iniciar a gestão RFID, o coletor, a API, o worker e o PostgreSQL local na instalação padrão |
| `./start.ps1 -Demo` | Carregar a demonstração em uma base vazia ou ampliar a demo original |
| `./start.ps1 -Check` | Verificar a instalação. Se já estiver ativa, apenas consultar a saúde da API |
| `./start.ps1 -Docker` | Iniciar os serviços com Compose e volume próprio |
| `./stop-rfid.ps1` | Encerrar a instância local RFID da porta 8080 |

| Pasta | Conteúdo |
| --- | --- |
| `apps/api/` | API v1, serviços, regras, acesso ao banco e worker |
| `apps/api/routers/` | Rotas de autenticação, cadastros, equipamentos, sessões, monitoramento, relatórios, geolocalização e administração |
| `apps/field/` | Coleta offline, leitor e service worker |
| `apps/web/` | Cliente HTTP compartilhado e recursos estáticos do coletor |
| `frontend/src/rfid/` | Entrada React, cadastros e estilos da gestão principal |
| `frontend/src/components/` e `frontend/src/pages/` | Componentes e telas compartilhados |
| `db/` | Esquema gerado, migrações versionadas e dados de demonstração |
| `tests/` | Testes Python de RFID, testes do leitor e navegador |
| `docs/` | Contrato OpenAPI, decisões de arquitetura e planilha do esquema |

Na API, `main.py` monta a aplicação e registra os roteadores. As dependências de conexão, sessão e perfil ficam em `dependencies.py`. As consultas compartilhadas de relatórios e de confirmação de perda ficam em `report_queries.py`. Para adicionar uma operação, use o roteador do domínio e mantenha as regras nos serviços.

Na gestão, `frontend/src/rfid/main.jsx` inicia a sessão e aplica o tema. O módulo `workspace.jsx` cuida da navegação, busca e seleção da tela. O módulo `records-page.jsx` carrega os dados e organiza as listagens, enquanto `records.js` concentra os formulários e ações de cadastro.

Para desenvolver com atualização automática, inicie a API com `./start.ps1` e rode `npm run dev --prefix frontend` em outro terminal. O Vite da gestão usa a porta 5174. O comando `npm run build --prefix frontend` compila o RFID em `frontend/dist/`.

### Início no Windows

Com PowerShell 7, Python 3.11+ com o launcher py e Node.js 22+, execute na raiz do projeto

```powershell
.\start.ps1 -Demo
```

Na primeira execução o script prepara o ambiente Python, baixa os binários portáteis do PostgreSQL 16 para Windows x64, cria o banco em `.rfid-local` na porta local 55439, aplica migrações e inicia aplicação e worker. Use Ctrl+C no terminal de execução ou `.\stop-rfid.ps1` para encerrar a instância local em segundo plano. Para repetir a verificação de migrações, jobs e saúde sem deixar serviços ativos, use `.\start.ps1 -Check`. A pasta de dados é para demonstração. Evite pasta sincronizada para o banco operacional.

Abra [Gestão](http://localhost:8080/), [Coletor](http://localhost:8080/field/) ou [API](http://localhost:8080/docs). O usuário inicial é `admin`. Abra o arquivo local `.env.rfid` com um editor. Use `RFID_ADMIN_PASSWORD` como senha e cadastre `RFID_OTP_SECRET` como chave manual TOTP de seis dígitos no autenticador. Informe o código atual ao entrar. Nunca compartilhe o arquivo. A senha e a chave iniciais só são usadas na criação do banco.

### Inventário na interface SmartTrack

A gestão na porta 8080 reutiliza os componentes React e os estilos do frontend anterior. O coletor continua em `/field/`.

- **Inventário → Equipamentos** permite alternar entre tabela e hierarquia mantendo a busca e a situação. No formulário, selecione **Ativo pai** para vincular um registro existente. O sistema impede ciclos.
- **Inventário → Hierarquia** organiza os ativos por empresa, sede, zona e veículo. Use **Novo filho** para preencher o pai e a posição inicial ou **+** para cadastrar dentro de uma pasta. Pais e filhos em posições diferentes aparecem nas respectivas pastas. Ao arquivar um pai, apenas os filhos diretos perdem o vínculo.
- **Exportar CSV** permite conferir as cinco primeiras linhas e escolher ponto e vírgula, vírgula, tabulação ou barra vertical. A exportação inclui todos os equipamentos, mesmo quando a lista está filtrada. Os vínculos da v1 usam UUIDs.
- **Dados mestres → Infraestrutura RFID → Coletores → Importar CSV** permite cadastrar coletores em lote. Use o UUID da sede na coluna `location_id` e guarde os tokens exibidos após a importação.
- **Configurações** permite alterar a própria senha, a foto de perfil e o tema. Ao trocar a senha, a sessão atual é renovada e as demais são encerradas.
- **Inventário → Geolocalização** permite pesquisar por patrimônio, nome ou localização. Selecione o ativo para registrar o GPS do aparelho ou as coordenadas da sede. Na ausência de coordenadas próprias, o sistema usa as da localização superior. A posição aparece após o primeiro registro. O histórico preserva origem, coordenadas e horário, com indicação de posição antiga após sete dias. ADMIN, MANAGER e OPERATOR podem registrar leituras. O GPS exige permissão e HTTPS ou localhost. O fundo do mapa requer acesso ao OpenStreetMap.

### Demonstração

No Windows, execute `pwsh -File .\start.ps1 -Demo` com a instância local parada. A carga inclui 150 equipamentos com tags, 20 veículos e 5 sedes, com 30 equipamentos e 4 veículos por sede. São 5 conferências por veículo nos últimos 17 dias, além de posições, divergências, agendas e manutenções. Repetir o comando preserva a demonstração existente. A expansão automática da carga antiga exige os quatro equipamentos originais, as duas sedes e veículos de exemplo, o token do coletor de teste e nenhuma conferência.

1. No Dashboard, compare a conformidade por sede e por veículo. Em Equipamentos, abra um patrimônio para ver a linha do tempo. Em Hierarquia, pesquise por “Chave de torque” para localizar as maletas e seus itens.
2. Em Abrir coletor, escolha Base Paulista e Coletor de teste. Informe `RFID_DEMO_TOKEN` e baixe a referência. Em uma base sem demonstração, crie primeiro uma sede e um coletor. O token é exibido uma única vez.
3. Selecione Saída de veículo e ABC1D21. Inicie a conferência, desligue a rede e use Arquivo ou simulação → Simular esperados com 0% de falhas. O motorista é opcional. Quando informado, assine antes de concluir. Ao reconectar, confira os dois itens sincronizados.
4. Teste o leitor HID digitando o EPC seguido de Enter ou importe um TXT com um EPC por linha. CSV aceita o cabeçalho `epc;tid;rssi;read_at`, com data ISO 8601 e fuso. Os três últimos campos são opcionais. Para importar o cadastro em lote, use Tags RFID → Importar tags.
5. Em Divergências, reconheça, escale, ignore com justificativa ou resolva com a correção apropriada. Em Não vistos, a confirmação de perda aparece quando a regra de suspeita for atingida. Verifique a agenda e os vencimentos em Relatórios.

### Docker Compose

Com Docker Compose v2 e PowerShell 7, execute `.\start.ps1 -Docker -Demo`. Sem o sinalizador de demonstração, uma configuração nova cria apenas a empresa e o administrador. Se o arquivo já existe, prevalecem as opções gravadas. A instalação Docker usa volume próprio, independente do modo Windows. Com o arquivo já preparado, os comandos equivalentes são

```sh
docker compose --env-file .env.rfid up -d --build
docker compose --env-file .env.rfid logs init api worker
docker compose --env-file .env.rfid down
```

| Variável | Uso |
| --- | --- |
| RFID_DB_PASSWORD | Senha aleatória do PostgreSQL local ou Compose. Use caracteres hexadecimais. |
| RFID_DATABASE_URL | URL PostgreSQL exclusiva da v1 em execução manual. Os scripts configuram a conexão local automaticamente. |
| RFID_ADMIN_PASSWORD | Senha inicial com 8 a 256 caracteres. |
| RFID_OTP_SECRET | Chave aleatória Base32 do autenticador do administrador. |
| RFID_DEMO | 1 para dados fictícios na primeira inicialização, 0 para banco sem exemplos. |
| RFID_DEMO_TOKEN | Token aleatório de alta entropia do coletor demonstrativo. |
| RFID_HTTPS | 1 para cookies seguros atrás de proxy HTTPS, 0 para localhost. |

Para outra máquina ou celular, publique por proxy HTTPS na mesma origem, com acesso restrito ao serviço na porta 8080. O service worker exige contexto seguro. Não exponha o PostgreSQL. Em execução manual, compile a gestão com `npm ci --prefix frontend` e `npm run build --prefix frontend`, instale `pip install -r requirements.txt`, defina as variáveis, rode `python -m apps.api.database` e `python -m db.seed`. Execute `python -m uvicorn apps.api.main:app --port 8080` e `python -m apps.api.jobs` em processos separados. A saúde está em `/api/v1/health` e as métricas da gestão em `/api/v1/metrics`.

### Administração e conta

O avatar abre a conta em `/system/account`. A página `/system/settings` é reservada a administradores. A migração 010 mantém os usuários anteriores com escopo global. Em Usuários e permissões, selecione uma sede e opcionalmente uma zona para restringir o acesso. Um perfil clonado recebe uma cópia das restrições do perfil de origem e não pode ampliar os privilégios do perfil base.

- Contas com escopo podem consultar relatórios, operar o coletor e, quando o perfil permite, criar e editar equipamentos, veículos, leitores, agenda, pessoas, compartimentos e manutenção dentro do escopo. Exclusão, mapa e operações globais ficam bloqueados. Um coletor de zona precisa estar associado à zona.
- Para importar usuários, use cabeçalhos `username;email;password;role;scope_site;scope_zone`. As duas últimas colunas são opcionais e recebem os UUIDs públicos das sedes e zonas. Cadastre contas com MFA obrigatório individualmente para receber a chave do autenticador.
- A conformidade é a proporção de sessões concluídas em conformidade. As notificações são internas. A fila mostra a soma dos últimos saldos comunicados, sem incluir novas leituras desconectadas.
- A redução da retenção exclui partições mensais vencidas na próxima execução da manutenção. Faça um backup antes da alteração.

### SSO com OpenID Connect

Configure `RFID_HTTPS=1`, `RFID_OIDC_ISSUER` com a URL HTTPS exata do emissor, `RFID_OIDC_CLIENT_ID`, `RFID_OIDC_SECRET`, `RFID_OIDC_SESSION_KEY` com pelo menos 32 caracteres aleatórios e `RFID_OIDC_CALLBACK` com a URL pública HTTPS de `/api/v1/auth/oidc/callback`. Registre essa URL no provedor. Reinicie o serviço e ative OIDC em Segurança.

O provisionamento é explícito. Para cada conta autorizada, o administrador do banco deve preencher `core.app_user.auth_provider` com o emissor e `external_subject` com o identificador `sub` do provedor. Contas com MFA exigem `mfa` na declaração `amr`. O login local continua disponível.

### Backup e restauração

Em Dados e privacidade, o comando de backup executa `pg_dump` no servidor e grava um arquivo no formato personalizado. No Compose o diretório é `/srv/backups` no volume `backups`. Na instalação manual, disponibilize `pg_dump` no PATH e defina `RFID_BACKUP_DIR` como diretório privado fora da árvore pública. Os arquivos contêm dados pessoais e credenciais protegidas do sistema. Restrinja o acesso e guarde as cópias em armazenamento protegido.

No Compose, faça o dump em formato customizado e copie para armazenamento protegido. Para restaurar, use outro banco vazio. Confira a versão das migrações, os totais e as permissões antes de alterar a conexão. Exemplo em PowerShell

```powershell
docker compose --env-file .env.rfid exec -T postgres pg_dump -U rfid -Fc -f /tmp/rfid.dump rfid
docker compose --env-file .env.rfid cp postgres:/tmp/rfid.dump ./rfid.dump
docker compose --env-file .env.rfid exec -T postgres createdb -U rfid rfid_restore
docker compose --env-file .env.rfid cp ./rfid.dump postgres:/tmp/restore.dump
docker compose --env-file .env.rfid exec -T postgres pg_restore -U rfid --exit-on-error -d rfid_restore /tmp/restore.dump
```

No modo portátil, use as ferramentas cliente do PostgreSQL 16 com `-h 127.0.0.1 -p 55439 -U rfid` e banco `postgres` enquanto o servidor estiver ativo. Não copie o diretório de dados em execução.

### Testes

Execute os comandos na raiz, com a virtualenv ativa. A suíte usa `RFID_TEST_DATABASE_URL` para o teste de integração da v1. Configure uma base PostgreSQL **descartável e vazia**. A suíte aplica migrações e cria exemplos nessa base. Sem a variável o teste é ignorado.

```sh
python -m pip install -r tests/requirements.txt
python -m unittest discover -s tests -v
node --test tests/reader.test.mjs
```

A [integração contínua](.github/workflows/rfid.yml) compila a interface RFID, confere a geração do esquema e usa um segundo banco para o cenário de navegador em `tests/offline.cjs`.
