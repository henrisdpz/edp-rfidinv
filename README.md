# Inventário de equipamentos

Aplicação local com FastAPI e React para cadastrar, buscar, editar e controlar o estoque de equipamentos. Cada equipamento tem um código patrimonial único, nome, local e situação.

## Executar localmente

Instale Python 3.10 ou superior e Node.js 22 ou superior. Na raiz do projeto, execute no PowerShell:

```powershell
.\start.ps1
```

O script prepara as dependências quando necessário, inicia a API na porta 8000 e verifica a conexão antes de disponibilizar o React na porta 5173. Pressione Ctrl+C para encerrar os dois serviços.

- Aplicação em [127.0.0.1:5173](http://127.0.0.1:5173).
- Documentação interativa da API em [127.0.0.1:8000/docs](http://127.0.0.1:8000/docs).

Entre com uma conta fornecida pela administração. Todas as contas acessam o mesmo inventário, com ações disponíveis conforme a permissão. A sessão dura até oito horas e pode ser encerrada com **Sair**.

**Usuários e permissões** permite a administradores cadastrar e remover contas e atribuir os papéis de administrador, operador ou consulta. A conta existente **E714313** é promovida na inicialização e fica protegida contra remoção ou rebaixamento. Em um banco novo, um operador local pode criá-la na raiz do projeto com `.\.venv\Scripts\python.exe -m backend.app`, após preparar o ambiente virtual. A engrenagem ao lado do nome abre **Meu perfil**, onde é possível alterar senha e imagem.

Use **Ativo pai** para vincular um equipamento a outro. Em **Hierarquia**, abra ou recolha as pastas e use **Novo filho** para cadastrar um ativo com o pai já selecionado. A busca preserva o caminho até os resultados. Após a aprovação da baixa de um ativo, seus filhos diretos passam ao nível principal e levam consigo seus próprios descendentes.

Em **Configurações → Estrutura**, cadastre as localizações e zonas da organização. Vincule cada veículo a uma localização base e informe a zona atual quando aplicável. Vincule o equipamento a uma localização e, se necessário, a um veículo.

Em **Geolocalização**, procure por nome, patrimônio ou localização e selecione um resultado para centralizar o mapa. Operadores e administradores podem registrar uma leitura com as coordenadas da localização, da localização superior ou do GPS. Cadastre latitude e longitude em **Configurações → Estrutura → Localizações**. O histórico conserva as coordenadas e a origem de cada leitura. Pontos com sete dias ou mais são sinalizados. A posição do ativo aparece após a primeira leitura.

## Piloto com PostgreSQL local

O piloto pode usar PostgreSQL sem conta no Neon. O teste de instalação usa PostgreSQL 17 com UTF-8 e as extensões `pgcrypto` e `btree_gist`. Prepare um banco vazio e uma conta com permissão para criar os esquemas e extensões. Se o banco for administrado pela infraestrutura, ela pode instalar as extensões previamente.

Na raiz do projeto, configure o `.env` com a URI do servidor do piloto. Exemplo com valores fictícios para um banco na mesma máquina da API

```dotenv
DATABASE_URL=postgresql://usuario:senha@127.0.0.1:5432/edp_rfidinv
DATABASE_DIRECT_URL=
NEON_DIRECT_URL=
```

Para uma instalação nova, execute na raiz

```powershell
python -m venv .venv
.\.venv\Scripts\python.exe -m pip install -r requirements.txt
.\.venv\Scripts\python.exe -m backend.app.postgres
.\.venv\Scripts\python.exe -m backend.app
.\start.ps1
```

O comando de provisionamento `python -m backend.app` cria a primeira conta administrativa e só é necessário no banco novo. Confira se `/api/health` informa `postgres`. Um banco vazio começa sem o conteúdo do Neon. Para preservar saldos, histórico e aprovações já existentes, planeje uma transferência PostgreSQL completa antes da mudança de ambiente.

## PostgreSQL no Neon

No ambiente Neon, use a URI pooled em `DATABASE_URL` e a conexão direta do mesmo banco em `DATABASE_DIRECT_URL`. A variável anterior `NEON_DIRECT_URL` continua aceita para o endpoint correspondente. Em PostgreSQL local, basta `DATABASE_URL`. Nunca inclua credenciais no frontend.

Depois de instalar as dependências, aplique o esquema em um banco novo ou atualize o esquema existente:

```powershell
.\.venv\Scripts\python.exe -m backend.app.postgres
```

O comando aplica `backend/app/init.sql` e as migrações. No PostgreSQL, o inventário principal grava ativos em `core.equipment`, localizações e sedes em `core.location` e veículos em `core.vehicle`. As views em `inventory_app` preservam os identificadores da API e a relação entre ativos pais e filhos. As leituras mantêm seus identificadores, horários, coordenadas e origem, com vínculo direto ao ativo em `core`.

Se a origem ainda for SQLite, encerre o servidor local e, na primeira migração de um banco Neon novo, execute o comando de importação em lugar do comando acima:

```powershell
.\.venv\Scripts\python.exe -m backend.app.postgres --import-sqlite backend/app/inventory.sqlite3
.\start.ps1
```

A importação preserva usuários, senhas, ativos, vínculos de cadastro e leituras. Entre novamente após a troca de banco. O arquivo SQLite original serve como cópia local. Sem `DATABASE_URL`, a aplicação usa `backend/app/inventory.sqlite3`.

Use **Inventário** para os ativos e suas posições e **Operações** para ordens de manutenção e alertas. **Configurações** reúne os cadastros, **RFID** e **Referência do banco**. O cadastro RFID é manual. **Auditoria** fica abaixo de **Configurações** no menu lateral e recebe os lançamentos da tela de registros.

Em **Configurações → Estrutura**, os cadastros PostgreSQL seguem a ordem **Organizações → Localizações → Zonas → Veículos → Equipamentos**. As sedes ficam em **Localizações**. Os formulários usam as definições de `backend/app/init.sql` para montar os campos, vínculos e opções. IDs e UUIDs públicos são gerados pelo banco e exibidos para consulta. As datas e os usuários de auditoria ficam a cargo do sistema. A árvore do inventário usa a localização e a zona atuais do veículo e recorre à localização base quando necessário.

No PostgreSQL, uma ordem **Em execução** coloca seu equipamento **Em manutenção**. Quando a última ordem em execução é concluída ou cancelada, o equipamento volta à situação anterior. Equipamentos removidos do inventário são arquivados com seu histórico de manutenção.

Use **Importar → CSV** ou **Exportar CSV** no canto superior da lista. Selecione ponto e vírgula, vírgula, tabulação ou barra vertical. A janela mostra o cabeçalho e até cinco linhas antes de baixar ou importar. A importação cria até 1.000 registros por arquivo UTF-8 e cancela o lote inteiro se houver erro. Use os nomes de colunas mostrados na janela e, para os campos de vínculo, os IDs dos registros existentes na base de destino.


Ativos antigos alocados sem veículo mantêm a situação durante a migração. Novas alocações exigem um veículo da localização vinculada. Quando o registro antigo não possui um modelo técnico ou localização, a migração usa referências internas para satisfazer os vínculos obrigatórios do esquema. Na aplicação, esses ativos aparecem em **Ativos sem localização** quando aplicável.

Para gerar o build do frontend, execute `npm.cmd run build` na pasta `frontend`.

## Estoque, reposição e aprovações

O Dashboard apresenta os cinco últimos cadastros, saldos, alertas, tempo de estoque e sugestões. Em **Inventário → Estoque**, consulte saldos por localização e categoria, movimentações e solicitações. No PostgreSQL, um ativo acompanha a localização atual ou base do veículo. Sem veículo, vale a localização atual ou de origem do ativo. Cada patrimônio representa uma unidade. Apenas `IN_STOCK` é considerado disponível.

| Perfil | Ações |
| --- | --- |
| Consulta | Ver saldos, alertas e movimentações. |
| Operador | Registrar operações de rotina, solicitar ajustes e baixas e acompanhar decisões. |
| Administrador | Definir parâmetros, decidir pedidos de operadores e executar os próprios pedidos automaticamente. |

Em **Equipamentos**, selecione **Ajuste / baixa** para um patrimônio ou para uma seleção. Informe o motivo. O extravio retira a disponibilidade e a reintegração devolve o ativo extraviado ao estoque. Ambos desfazem o vínculo com veículo. A baixa remove o registro do inventário ativo e mantém o lançamento histórico. O administrador confirma e executa em uma única transação. Uma movimentação posterior ao pedido de operador invalida sua versão pendente. Alterações diretas de extravio e descarte, inclusive por CSV, são bloqueadas.

Em **Estoque → Saldos e reposição → Definir**, o administrador configura o ponto de reposição, a reserva de segurança e o prazo em dias. O alerta aparece quando o saldo é igual ou inferior ao ponto. A sugestão é a demanda projetada para o prazo, arredondada para cima, mais a reserva, menos o saldo disponível, com mínimo de zero. Em alerta, a sugestão também cobre a quantidade necessária para ultrapassar o ponto. A demanda considera saídas de estoque para alocação ou empréstimo nos últimos 30 dias. Grupos sem regra usam sete dias, reserva zero e nenhum alerta de limite.

O histórico começa na implantação. Registros anteriores sem data conhecida ficam separados da faixa de 90 dias. A idade é o tempo desde o último movimento registrado da unidade em estoque. O aplicativo registra alterações feitas pela API. Escritas diretas no banco não geram automaticamente esse histórico.

O Dashboard e a tela de Estoque recebem avisos por SSE após a gravação no mesmo processo da API. As abas visíveis também consultam os dados a cada 10 segundos e ao voltar ao primeiro plano. Configure o proxy do piloto para permitir streaming em `/api/stock/updates`.

## Organização do código

- `backend/app/main.py` inicia a API e reúne as rotas de autenticação, usuários, catálogo, equipamentos e geolocalização. Os modelos de entrada e saída ficam em `models.py`.
- `backend/app/sqlite_schema.py` prepara o SQLite. As rotas de consulta do inventário ficam em `reads.py`, com os filtros e agregações em `queries.py`. O módulo `postgres.py` gerencia o PostgreSQL e executa os scripts SQL. O frontend e o backend também leem `init.sql` para montar os cadastros.
- `frontend/src/main.jsx` inicia o React e controla o acesso à aplicação. As requisições ficam em `api.js`, a navegação em `navigation.jsx` e as regras de exibição dos equipamentos em `equipment.js`.
- `frontend/src/pages/` reúne as telas. Em `frontend/src/components/` ficam os componentes de ativos, seleção com busca, transferência CSV, registros e logotipo.

## Identidade visual da EDP

A paleta de cores da interface fica em `frontend/src/brand.css`. O frontend segue as orientações do manual EDP de março de 2023 (páginas 30, 45, 57 e 67) e as paletas digitais fornecidas. A tipografia usa FT Base quando instalada e Arial como alternativa.

O componente `EdpLogo` usa o arquivo Master RGB Light POS no login, sobre branco, e SmallUse Dark no cabeçalho, sobre Marine Blue. As alturas são 54 px e 26 px, respectivamente. Mantenha uma área livre de pelo menos uma altura da espiral ao redor da marca, sem recortes ou filtros.

## Arquivos sem uso identificado

A revisão dos pontos de entrada, importações e scripts do repositório encontrou dois candidatos. Ambos foram mantidos porque podem ter uso externo.

| Arquivo | Evidência |
| --- | --- |
| `backend/app/db.py` | Nenhum módulo da aplicação importa esse arquivo. Ele define uma conexão alternativa com variáveis `PG*`. A API e as migrações usam `postgres.py`. |
| `backend/app/.env.example` | Contém o modelo de configuração para `db.py`. A inicialização documentada usa o `.env.example` da raiz. |

O arquivo `backend/app/inventory.sqlite3` pode conter dados locais e é usado quando não há `DATABASE_URL`. As pastas `.venv/`, `frontend/node_modules/`, `frontend/dist/` e `__pycache__/` contêm dependências ou arquivos gerados.


## Desempenho e operação

- O Dashboard usa `GET /api/equipment/summary`. A tabela consulta `GET /api/equipment/page` com filtros e páginas de 50 ativos (máximo de 100 por requisição). A seleção em lote vale para a página visível. A exportação CSV continua incluindo todo o inventário.
- A hierarquia é carregada ao abrir a árvore. A árvore e o formulário de edição usam a lista completa para validar os vínculos. Uma atualização do inventário invalida os dados armazenados na tela.
- A importação de equipamentos sem vínculos usa gravação em lote. Para vínculos e validações dependentes da ordem das linhas, o processamento é sequencial. Uma falha cancela toda a importação.
- A API mantém até oito conexões PostgreSQL por processo. As operações de contas e de inventário usam bloqueios separados. As migrações continuam usando o bloqueio exclusivo. Reinicie a API pelo `start.ps1` para instalar a dependência `psycopg-pool` e aplicar o código atualizado.
- `GET /api/health` verifica a conexão com uma consulta e responde HTTP 503 quando o banco está indisponível. O cabeçalho `Server-Timing` informa a duração do processamento até o início da resposta em milissegundos.

## Testes de regressão

Na raiz do projeto, com as dependências instaladas, execute os comandos abaixo. Os testes da API usam um banco SQLite temporário isolado, mesmo quando o projeto está configurado para o Neon.

```powershell
.\.venv\Scripts\python.exe -m pip install httpx
.\.venv\Scripts\python.exe -m unittest discover -s tests -v
npm.cmd --prefix frontend run build
```

Para incluir o teste de PostgreSQL local, defina `$env:TEST_PG_BIN` com o caminho da pasta `bin` do PostgreSQL antes de executar os testes. Ele cria um cluster temporário apenas em loopback, usa credenciais aleatórias e encerra a instância ao final.
