[CmdletBinding(DefaultParameterSetName='Local')]
param(
    [Parameter(ParameterSetName='Compose', Mandatory)][switch]$Docker,
    [Parameter(ParameterSetName='Local')][switch]$Check,
    [switch]$Demo
)
$ErrorActionPreference='Stop'
Push-Location $PSScriptRoot
try {
    if (!(Test-Path .env.rfid)) {
        $alphabet="ABCDEFGHIJKLMNOPQRSTUVWXYZ234567"
        $otp=-join (1..32 | ForEach-Object { $alphabet[[System.Security.Cryptography.RandomNumberGenerator]::GetInt32(32)] })
        @(
            "RFID_DB_PASSWORD=$([guid]::NewGuid().ToString('N'))"
            "RFID_ADMIN_PASSWORD=$([guid]::NewGuid().ToString('N'))"
            "RFID_OTP_SECRET=$otp"
            "RFID_DEMO=$([int]$Demo.IsPresent)"
            "RFID_DEMO_TOKEN=$([guid]::NewGuid().ToString('N'))"
            "RFID_HTTPS=0"
        ) | Set-Content -Encoding ascii .env.rfid
        Write-Host "Credenciais iniciais e chave do autenticador em .env.rfid. Proteja o arquivo."
    }
    if ($Docker) {
        docker compose --env-file .env.rfid up -d --build
        if ($LASTEXITCODE -ne 0) {throw "Não foi possível iniciar o Compose."}
        Write-Host "SmartTrack RFID em http://localhost:8080/"
        return
    }
    # Repeated starts must not rewrite assets while the local server is serving them.
    if (Test-Path ".rfid-local/data/postmaster.pid") {
        $processId = Get-Content -LiteralPath ".rfid-local/data/postmaster.pid" -TotalCount 1
        if ($processId -match '^\d+$' -and (Get-Process -Id $processId -ErrorAction SilentlyContinue).ProcessName -eq 'postgres') {
            $health = Invoke-RestMethod -Uri 'http://127.0.0.1:8080/api/v1/health' -TimeoutSec 5
            if ($health.status -ne 'ok') {throw 'O PostgreSQL está ativo, mas a API não está disponível.'}
            Write-Host 'SmartTrack já está em execução em http://localhost:8080/. Para recompilar e migrar, encerre a instância com .\stop-rfid.ps1.'
            return
        }
    }
    if (!(Test-Path "frontend/node_modules/.bin/vite.cmd")) {
        npm.cmd ci --prefix frontend
        if ($LASTEXITCODE -ne 0) {throw "Falha ao preparar o frontend."}
    }
    npm.cmd --prefix frontend run build
    if ($LASTEXITCODE -ne 0) {throw "Falha ao compilar o frontend RFID."}
    $python = ".venv/Scripts/python.exe"
    if (!(Test-Path $python)) {py -m venv .venv}
    & $python -c "import pyotp,argon2,fastapi,psycopg,uvicorn,dotenv,authlib,itsdangerous,httpx" 2>$null
    if ($LASTEXITCODE -ne 0) {
        & $python -m pip install -r requirements.txt
        if ($LASTEXITCODE -ne 0) {throw "Falha nas dependências Python."}
    }
    $bin="tmp/pg16/node_modules/@embedded-postgres/windows-x64/native/bin"
    if (!(Test-Path "$bin/pg_ctl.exe")) {
        npm.cmd install --prefix tmp/pg16 @embedded-postgres/windows-x64@16.16.0-beta.19 --ignore-scripts
        if ($LASTEXITCODE -ne 0) {throw "Falha ao instalar PostgreSQL portátil."}
    }
    $cfg=Get-Content .env.rfid | ConvertFrom-StringData
    $dir=".rfid-local"
    $data="$dir/data"
    if (!(Test-Path "$data/PG_VERSION")) {
        New-Item -ItemType Directory -Force $dir | Out-Null
        Set-Content "$dir/password" $cfg.RFID_DB_PASSWORD -Encoding ascii
        try {
            & "$bin/initdb.exe" -D $data -U rfid --auth=scram-sha-256 "--pwfile=$dir/password" -E UTF8 --locale=C
            if ($LASTEXITCODE -ne 0) {throw "Falha ao preparar banco local."}
        } finally {Remove-Item -LiteralPath "$dir/password"}
    }
    & "$bin/pg_ctl.exe" -D $data -l "$dir/server.log" -o "-p 55439 -h 127.0.0.1" start
    if ($LASTEXITCODE -ne 0) {throw "Não foi possível iniciar o PostgreSQL local."}
    $previous=$env:RFID_DATABASE_URL
    $worker=$null
    try {
        $env:RFID_DATABASE_URL="postgresql://rfid:$($cfg.RFID_DB_PASSWORD)@127.0.0.1:55439/postgres"
        & $python -m apps.api.database
        if ($LASTEXITCODE -ne 0) {throw "Falha nas migrações."}
        if ($Demo) { & $python -m db.seed --demo } else { & $python -m db.seed }
        if ($LASTEXITCODE -ne 0) {throw "Falha ao criar a primeira conta."}
        if ($Check) {
            & $python -c "from apps.api.database import connect; from apps.api.jobs import run; from apps.api.main import health; db=connect();run(db);db.commit();print(health())"
            if ($LASTEXITCODE -ne 0) {throw "Falha na validação."}
            return
        }
        $worker=Start-Process $python -ArgumentList "-m apps.api.jobs" -WindowStyle Hidden -PassThru
        Write-Host "SmartTrack RFID em http://localhost:8080/ · Ctrl+C para encerrar"
        & $python -m uvicorn apps.api.main:app --host 127.0.0.1 --port 8080
    } finally {
        if ($worker -and !$worker.HasExited) {Stop-Process -Id $worker.Id}
        & "$bin/pg_ctl.exe" -D $data stop
        $env:RFID_DATABASE_URL=$previous
    }
} finally {
    Pop-Location
}
