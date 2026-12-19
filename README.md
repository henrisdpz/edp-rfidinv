# Inventário de equipamentos

Aplicação local com FastAPI e React para cadastrar, buscar, editar e remover equipamentos manualmente. Cada equipamento tem um código patrimonial único, nome, local e situação.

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

Use **Ativo pai** para vincular um equipamento a outro. Em **Hierarquia**, abra ou recolha as pastas e use **Novo filho** para cadastrar um ativo com o pai já selecionado. A busca preserva o caminho até os resultados. Ao remover um ativo pela **Tabela**, seus filhos diretos passam ao nível principal e levam consigo seus próprios descendentes.

Em **Configurações → Estrutura**, cadastre as localizações e zonas da organização. Vincule cada veículo a uma localização base e informe a zona atual quando aplicável. Vincule o equipamento a uma localização e, se necessário, a um veículo.

Em **Geolocalização**, procure por nome, patrimônio ou localização e selecione um resultado para centralizar o mapa. Operadores e administradores podem registrar uma leitura com as coordenadas da localização, da localização superior ou do GPS. Cadastre latitude e longitude em **Configurações → Estrutura → Localizações**. O histórico conserva as coordenadas e a origem de cada leitura. Pontos com sete dias ou mais são sinalizados. A posição do ativo aparece após a primeira leitura.

## PostgreSQL no Neon

Copie `.env.example` para `.env` na raiz. Configure `DATABASE_URL` com a conexão pooled e `NEON_DIRECT_URL` com a conexão direta. Guarde as duas URIs no ambiente do backend.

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

## Organização do código

- `backend/app/main.py` inicia a API e reúne as rotas de autenticação, usuários, catálogo, equipamentos e geolocalização. Os modelos de entrada e saída ficam em `models.py`.
- `backend/app/sqlite_schema.py` prepara o SQLite. O módulo `postgres.py` gerencia o PostgreSQL e executa os scripts SQL. O frontend e o backend também leem `init.sql` para montar os cadastros.
- `frontend/src/main.jsx` inicia o React e controla o acesso à aplicação. As requisições ficam em `api.js`, a navegação em `navigation.jsx` e as regras de exibição dos equipamentos em `equipment.js`.
- `frontend/src/pages/` reúne as telas. Em `frontend/src/components/` ficam os componentes de ativos, seleção com busca, transferência CSV, registros e logotipo.

## Arquivos sem uso identificado

A revisão dos pontos de entrada, importações e scripts do repositório encontrou dois candidatos. Ambos foram mantidos porque podem ter uso externo.

| Arquivo | Evidência |
| --- | --- |
| `backend/app/db.py` | Nenhum módulo da aplicação importa esse arquivo. Ele define uma conexão alternativa com variáveis `PG*`. A API e as migrações usam `postgres.py`. |
| `backend/app/.env.example` | Contém o modelo de configuração para `db.py`. A inicialização documentada usa o `.env.example` da raiz. |

O arquivo `backend/app/inventory.sqlite3` pode conter dados locais e é usado quando não há `DATABASE_URL`. As pastas `.venv/`, `frontend/node_modules/`, `frontend/dist/` e `__pycache__/` contêm dependências ou arquivos gerados.
