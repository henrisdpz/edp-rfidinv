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

Em **Configurações**, crie uma localização e depois suas sedes. Cada veículo é cadastrado com uma placa e uma sede. No formulário de equipamento, vincule a sede e, se necessário, um veículo da mesma sede. A hierarquia agrupa os equipamentos por localização e sede. Equipamentos existentes aparecem em **Ativos sem sede** até receberem um vínculo.

Em **Geolocalização**, procure por nome, patrimônio ou sede e selecione um resultado para centralizar o mapa. Operadores e administradores podem registrar uma leitura usando as coordenadas cadastradas da sede, as da localização superior ou uma captura pontual do GPS. Cadastre latitude e longitude em **Configurações → Sedes** ou **Localizações**. O histórico conserva as coordenadas e a origem de cada leitura, mesmo após editar a sede. Pontos com sete dias ou mais são sinalizados. A posição do ativo só é exibida após a primeira leitura.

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

Em **Configurações**, os formulários dos cadastros PostgreSQL incluem os campos de negócio editáveis. Use **Detalhes de locais e sedes** e **Detalhes da frota** para os dados complementares de endereço e veículo.

Use **CSV** no inventário ou na lista de um cadastro. Selecione ponto e vírgula, vírgula, tabulação ou barra vertical. A janela mostra o cabeçalho e até cinco linhas antes de baixar ou importar. A importação cria até 1.000 registros por arquivo UTF-8 e cancela o lote inteiro se houver erro. Use os nomes de colunas mostrados na janela e, para campos de vínculo como `parent_id` e `site_id`, os IDs dos registros existentes na base de destino.


Ativos antigos alocados sem veículo mantêm a situação durante a migração. Novas alocações exigem um veículo da sede. Quando o registro antigo não possui um modelo técnico ou sede, a migração usa referências internas para satisfazer os vínculos obrigatórios do esquema. Na aplicação, esses ativos continuam aparecendo como **Ativos sem sede** quando aplicável.

Para gerar o build do frontend, execute `npm.cmd run build` na pasta `frontend`.
