$ErrorActionPreference = 'Stop'
$root = $PSScriptRoot
$frontend = Join-Path $root 'frontend'
$python = Join-Path $root '.venv/Scripts/python.exe'
$vite = Join-Path $frontend 'node_modules/vite/bin/vite.js'
$api = $null
$web = $null

function Wait-Http($Url, $Process, $Service) {
    $deadline = (Get-Date).AddSeconds(20)
    while ((Get-Date) -lt $deadline) {
        if ($Process.HasExited) {
            throw "$Service encerrou com codigo $($Process.ExitCode). Confira a saida acima."
        }
        try {
            $null = Invoke-WebRequest -Uri $Url -UseBasicParsing -TimeoutSec 2
            return
        } catch {
            Start-Sleep -Milliseconds 250
        }
    }
    throw "$Service nao respondeu em $Url."
}

Push-Location $root
try {
    foreach ($port in 8000, 5173) {
        $listener = [System.Net.Sockets.TcpListener]::new([System.Net.IPAddress]::Loopback, $port)
        try {
            $listener.Start()
        } catch {
            throw "A porta $port esta ocupada. Encerre o servico anterior e execute o script novamente."
        } finally {
            $listener.Stop()
        }
    }

    $node = (Get-Command node.exe).Source
    if (-not (Test-Path -LiteralPath $python)) {
        & python.exe -m venv .venv
        if ($LASTEXITCODE -ne 0) { throw 'Falha ao criar o ambiente virtual Python.' }
    }
    $installed = & $python -c "from importlib.util import find_spec; print(all(find_spec(package) for package in ('fastapi', 'uvicorn', 'psycopg', 'psycopg_pool', 'dotenv')))"
    if ($LASTEXITCODE -ne 0 -or $installed -ne 'True') {
        & $python -m pip install -r requirements.txt
        if ($LASTEXITCODE -ne 0) { throw 'Falha ao instalar as dependencias Python.' }
    }
    if (-not (Test-Path -LiteralPath $vite)) {
        & npm.cmd --prefix $frontend ci
        if ($LASTEXITCODE -ne 0) { throw 'Falha ao instalar as dependencias do frontend.' }
    }

    $apiArgs = '-m', 'uvicorn', 'backend.app.main:app', '--host', '127.0.0.1', '--port', '8000'
    $api = Start-Process -FilePath $python -WorkingDirectory $root -NoNewWindow -PassThru -ArgumentList $apiArgs
    Wait-Http 'http://127.0.0.1:8000/api/health' $api 'FastAPI'

    $webArgs = 'node_modules/vite/bin/vite.js', '--host', '127.0.0.1', '--port', '5173', '--strictPort'
    $web = Start-Process -FilePath $node -WorkingDirectory $frontend -NoNewWindow -PassThru -ArgumentList $webArgs
    Wait-Http 'http://127.0.0.1:5173/api/health' $web 'React'

    Write-Host 'Inventario: http://127.0.0.1:5173/'
    Write-Host 'Pressione Ctrl+C para encerrar.'
    while (-not $api.HasExited -and -not $web.HasExited) {
        Start-Sleep -Milliseconds 500
    }
    throw 'Um dos servicos foi encerrado. Confira a saida acima.'
} finally {
    foreach ($process in $web, $api) {
        if ($null -ne $process -and -not $process.HasExited) {
            & taskkill.exe /PID $process.Id /T /F | Out-Null
        }
    }
    Pop-Location
}
