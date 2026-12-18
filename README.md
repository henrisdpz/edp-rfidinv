# Inventário de equipamentos

Aplicação local com FastAPI e React para cadastrar, buscar, editar e remover equipamentos manualmente. Cada equipamento tem um código patrimonial único, nome, local e situação.

## Executar localmente

Instale Python 3.10 ou superior e Node.js 22 ou superior. No PowerShell, a partir da raiz do projeto, execute:

```powershell
python -m venv .venv
.\.venv\Scripts\python.exe -m pip install -r requirements.txt
.\.venv\Scripts\python.exe -m uvicorn backend.app.main:app --reload
```

Em outro terminal, a partir da raiz:

```powershell
cd frontend
npm.cmd install
npm.cmd run dev
```

- Aplicação em [localhost:5173](http://localhost:5173).
- Documentação interativa da API em [localhost:8000/docs](http://127.0.0.1:8000/docs).

Os registros ficam em `backend/app/inventory.sqlite3`, criado automaticamente na primeira execução. O esquema PostgreSQL do projeto está em `backend/app/init.sql`.

Para gerar o build do frontend, execute `npm.cmd run build` na pasta `frontend`.