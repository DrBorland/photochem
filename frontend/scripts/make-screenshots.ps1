# make-screenshots.ps1
#
# Снимки для справки одной командой: поднимает бэкенд и фронтенд (если они ещё
# не запущены), засеивает демо-данные нужного языка, выпускает токен и снимает
# спек. Серверы, которые поднял сам, в конце гасит.
#
#   frontend\scripts\make-screenshots.cmd                  # ru и en
#   frontend\scripts\make-screenshots.cmd -Lang ru         # только русские
#   frontend\scripts\make-screenshots.cmd -Only films      # часть спека
#   frontend\scripts\make-screenshots.cmd -NoSeed          # не трогать базу
#   frontend\scripts\make-screenshots.cmd -KeepServers     # оставить серверы
#
# Данные перед снимками зачищаются: см. manage.py seed_demo.

param(
    [string[]]$Lang = @('ru', 'en'),
    [string]$Only = '',
    [switch]$NoSeed,
    [switch]$KeepServers
)

$ErrorActionPreference = 'Stop'

$scriptDir = (Resolve-Path $PSScriptRoot).Path
$frontend = (Resolve-Path (Join-Path $scriptDir '..')).Path
$backend = (Resolve-Path (Join-Path $scriptDir '..\..\backend')).Path
$python = Join-Path $backend 'venv\Scripts\python.exe'
if (-not (Test-Path $python)) {
    throw "Не найден venv: $python (создайте окружение и поставьте зависимости)"
}

$scriptPath = Join-Path $scriptDir 'screenshots.mjs'
$vite = Join-Path $frontend 'node_modules\vite\bin\vite.js'
$backendPort = 8001
$frontendPort = 3000

function Test-Port([int]$Port) {
    # Проверяем оба loopback-адреса: Vite слушает ::1, а TcpClient.Connect по
    # имени пробует только первый адрес и «не видит» занятый порт.
    foreach ($address in @([Net.IPAddress]::Loopback, [Net.IPAddress]::IPv6Loopback)) {
        $client = New-Object Net.Sockets.TcpClient($address.AddressFamily)
        try {
            $client.Connect($address, $Port)
            $client.Close()
            return $true
        } catch {
            $client.Dispose()
        }
    }
    return $false
}

function Wait-Port([int]$Port, [string]$What, [int]$TimeoutSec = 120) {
    $deadline = (Get-Date).AddSeconds($TimeoutSec)
    while ((Get-Date) -lt $deadline) {
        if (Test-Port $Port) { return }
        Start-Sleep -Milliseconds 500
    }
    throw "$What не поднялся на порту $Port за $TimeoutSec с"
}

function New-Token {
    $code = @'
import os, json, django
os.environ.setdefault('DJANGO_SETTINGS_MODULE', 'photochem_backend.settings')
django.setup()
from importlib import import_module
from django.conf import settings
from django.contrib.auth import (
    BACKEND_SESSION_KEY, HASH_SESSION_KEY, SESSION_KEY, get_user_model,
)
from rest_framework_simplejwt.tokens import RefreshToken
user = get_user_model().objects.get(username=os.environ.get('PHOTOCHEM_USER', 'admin'))
refresh = RefreshToken.for_user(user)
# Единая сессия браузера (SSO): JWT принимается только при активной
# Django-сессии того же пользователя, поэтому кладём в файл её ключ.
session = import_module(settings.SESSION_ENGINE).SessionStore()
session[SESSION_KEY] = str(user.pk)
session[BACKEND_SESSION_KEY] = 'django.contrib.auth.backends.ModelBackend'
session[HASH_SESSION_KEY] = user.get_session_auth_hash()
session.create()
path = os.path.join(os.environ['TEMP'], 'photochem_token.json')
with open(path, 'w', encoding='utf-8') as handle:
    json.dump({
        'access': str(refresh.access_token),
        'refresh': str(refresh),
        'token_type': 'Bearer',
        'username': user.username,
        'sessionId': session.session_key,
    }, handle, ensure_ascii=False)
print('токен:', path)
'@
    Push-Location $backend
    try {
        & $python -c $code
        if ($LASTEXITCODE -ne 0) { throw 'Не удалось выпустить токен' }
    } finally {
        Pop-Location
    }
}

$startedBackend = $null
$startedFrontend = $null

try {
    if (Test-Port $backendPort) {
        Write-Host "Бэкенд уже слушает :$backendPort"
    } else {
        Write-Host "Запускаю бэкенд на :$backendPort"
        $startedBackend = Start-Process -FilePath $python `
            -ArgumentList 'manage.py', 'runserver', "$backendPort", '--noreload' `
            -WorkingDirectory $backend `
            -RedirectStandardOutput (Join-Path $env:TEMP 'photochem-backend.log') `
            -RedirectStandardError (Join-Path $env:TEMP 'photochem-backend.err.log') `
            -WindowStyle Hidden -PassThru
        Wait-Port $backendPort 'Бэкенд'
    }

    if (Test-Port $frontendPort) {
        Write-Host "Фронтенд уже слушает :$frontendPort"
    } else {
        if (-not (Test-Path $vite)) {
            throw "Не найден Vite: $vite (выполните npm install в frontend)"
        }
        Write-Host "Запускаю фронтенд на :$frontendPort"
        $startedFrontend = Start-Process -FilePath 'node' -ArgumentList $vite `
            -WorkingDirectory $frontend `
            -RedirectStandardOutput (Join-Path $env:TEMP 'photochem-frontend.log') `
            -RedirectStandardError (Join-Path $env:TEMP 'photochem-frontend.err.log') `
            -WindowStyle Hidden -PassThru
        Wait-Port $frontendPort 'Фронтенд'
    }

    foreach ($language in $Lang) {
        Write-Host ''
        Write-Host "=== $language ===" -ForegroundColor Cyan

        if (-not $NoSeed) {
            Write-Host "Демо-данные ($language)…"
            Push-Location $backend
            try {
                & $python manage.py seed_demo --data-lang $language
                if ($LASTEXITCODE -ne 0) { throw "seed_demo упал ($language)" }
            } finally {
                Pop-Location
            }
        }

        New-Token

        $shotArgs = @($scriptPath, '--lang', $language)
        if ($Only) { $shotArgs += @('--only', $Only) }
        & node @shotArgs
        if ($LASTEXITCODE -ne 0) { throw "снимки упали ($language)" }
    }

    Write-Host ''
    Write-Host 'Готово: снимки в frontend/public/content/{ru,en}/features/images' -ForegroundColor Green
} finally {
    if (-not $KeepServers) {
        if ($startedFrontend) { Stop-Process -Id $startedFrontend.Id -ErrorAction SilentlyContinue }
        if ($startedBackend) { Stop-Process -Id $startedBackend.Id -ErrorAction SilentlyContinue }
    } elseif ($startedBackend -or $startedFrontend) {
        $pids = @($startedBackend, $startedFrontend) |
            Where-Object { $_ } |
            ForEach-Object { $_.Id }
        Write-Host "Серверы оставлены работать (PID: $($pids -join ', '))"
    }
}
