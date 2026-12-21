# Encerra somente a API iniciada pelo start.ps1 deste projeto.
$ErrorActionPreference = 'Stop'
$listener = Get-NetTCPConnection -LocalAddress 127.0.0.1 -LocalPort 8080 -State Listen -ErrorAction SilentlyContinue
if (!$listener) {
    Write-Host 'A API local já está parada.'
    return
}
$python = (Resolve-Path -LiteralPath "$PSScriptRoot/.venv/Scripts/python.exe").Path
$process = Get-CimInstance Win32_Process -Filter "ProcessId=$($listener.OwningProcess)"
$expected = '"' + $python + '" -m uvicorn apps.api.main:app --host 127.0.0.1 --port 8080'
if ($process.CommandLine -ne $expected) {
    throw 'A porta 8080 pertence a outro processo. Nenhum serviço foi alterado.'
}
Stop-Process -Id $process.ProcessId
# O bloco finally do inicializador encerra o worker e o PostgreSQL.
for ($i=0; $i -lt 40 -and (Test-Path "$PSScriptRoot/.rfid-local/data/postmaster.pid"); $i++) {
    Start-Sleep -Milliseconds 500
}
if (Test-Path "$PSScriptRoot/.rfid-local/data/postmaster.pid") {
    throw 'A API foi encerrada, mas o PostgreSQL continua ativo. Confira o log em .rfid-local.'
}
Write-Host 'SmartTrack local encerrado.'
