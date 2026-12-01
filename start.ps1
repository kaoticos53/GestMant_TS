<#
.SYNOPSIS
  Script de inicio rápido de Pulso Taller para Windows (PowerShell).

.DESCRIPTION
  Levanta los contenedores de Convex (Docker), prepara el entorno (.env.local),
  despliega las funciones y el esquema, arranca el servidor Vite de desarrollo
  y abre la aplicación en el navegador.

.PARAMETER Repair
  Repara el entorno sin tocar la base de datos (restaura claves caducadas,
  variables de entorno o contenedores detenidos).

.PARAMETER Fresh
  Reinicia completamente la base de datos local y carga datos de demostración.

.PARAMETER Check
  Solo comprueba la salud del entorno y los servicios sin arrancar nada nuevo.

.PARAMETER Stop
  Detiene el servidor Vite y el observador de Convex iniciados en segundo plano.

.PARAMETER NoOpen
  No abre automáticamente el navegador al completar el arranque.

.PARAMETER TakeOver
  Cierra observadores externos huérfanos y toma el control de los procesos.

.EXAMPLE
  .\start.ps1
  Arranque estándar de la aplicación.

.EXAMPLE
  .\start.ps1 -Repair
  Repara el entorno si algún contenedor o clave quedó desincronizada.

.EXAMPLE
  .\start.ps1 -Check
  Verifica el estado de los servicios locales.

.EXAMPLE
  .\start.ps1 -Stop
  Detiene el servidor Vite y el observador de Convex en segundo plano.
#>

[CmdletBinding()]
param(
  [switch]$Repair,
  [switch]$Fresh,
  [switch]$Check,
  [switch]$Stop,
  [switch]$NoOpen,
  [switch]$TakeOver
)

$ErrorActionPreference = "Stop"
[Console]::OutputEncoding = [System.Text.Encoding]::UTF8

$RepoRoot = Split-Path -Parent $MyInvocation.MyCommand.Path
Set-Location -LiteralPath $RepoRoot

function Write-Step($title) {
  Write-Host "`n=== $title ===" -ForegroundColor Cyan
}

function Write-Success($message) {
  Write-Host "  [OK] $message" -ForegroundColor Green
}

function Write-WarnMessage($message) {
  Write-Host "  [AVISO] $message" -ForegroundColor Yellow
}

function Write-ErrorMessage($message) {
  Write-Host "`n  [ERROR] $message" -ForegroundColor Red
}

function Test-DockerReady {
  $prevErr = $ErrorActionPreference
  $ErrorActionPreference = "Continue"
  try {
    docker info *> $null
    return ($LASTEXITCODE -eq 0)
  }
  finally {
    $ErrorActionPreference = $prevErr
  }
}

function Find-DockerDesktopExe {
  $candidates = @(
    (Join-Path $env:ProgramFiles "Docker\Docker\Docker Desktop.exe"),
    (Join-Path ${env:ProgramFiles(x86)} "Docker\Docker\Docker Desktop.exe"),
    (Join-Path $env:LocalAppData "Docker\Docker Desktop.exe")
  )
  foreach ($candidate in $candidates) {
    if ($candidate -and (Test-Path -LiteralPath $candidate)) {
      return $candidate
    }
  }
  return $null
}

function Start-DockerDesktopAndWait {
  param([int]$TimeoutSeconds = 120)

  $isProcessRunning = $null -ne (Get-Process -Name "Docker Desktop" -ErrorAction SilentlyContinue)
  if (-not $isProcessRunning) {
    $dockerExe = Find-DockerDesktopExe
    if ($dockerExe) {
      Write-WarnMessage "Docker no está iniciado. Arrancando Docker Desktop..."
      Start-Process -FilePath $dockerExe | Out-Null
    }
    else {
      $dockerSvc = Get-Service -Name "com.docker.service" -ErrorAction SilentlyContinue
      if ($dockerSvc -and $dockerSvc.Status -ne "Running") {
        Write-WarnMessage "Arrancando el servicio de Docker..."
        Start-Service -Name "com.docker.service"
      }
      else {
        Write-ErrorMessage "Docker no está iniciado y no se encontró Docker Desktop para arrancarlo automáticamente."
        return $false
      }
    }
  }
  else {
    Write-WarnMessage "Docker Desktop está arrancando. Esperando a que el motor Docker esté listo..."
  }

  $deadline = (Get-Date).AddSeconds($TimeoutSeconds)
  while ((Get-Date) -lt $deadline) {
    if (Test-DockerReady) {
      Write-Success "Motor Docker iniciado y accesible"
      return $true
    }
    Start-Sleep -Seconds 2
  }

  Write-ErrorMessage "El motor Docker no respondió tras $TimeoutSeconds segundos."
  Write-Host "  Comprueba Docker Desktop manualmente y vuelve a ejecutar .\start.ps1." -ForegroundColor Yellow
  return $false
}

Write-Step "Pulso Taller - Sistema de Gestión de Mantenimiento"
Write-Host "Iniciando entorno local para Windows..." -ForegroundColor Gray

# 1. Comprobación de Node.js y npm
try {
  $npmVersion = npm --version 2>$null
  if (-not $npmVersion) {
    throw "npm no encontrado"
  }
  $nodeVersion = node --version 2>$null
  Write-Success "Node.js $nodeVersion y npm $npmVersion detectados"
}
catch {
  Write-ErrorMessage "No se encontró Node.js o npm en el PATH del sistema."
  Write-Host "Por favor instala Node.js 20 LTS o superior desde https://nodejs.org/" -ForegroundColor Yellow
  exit 1
}

# 2. Comprobación y autoarranque de Docker
$dockerCmd = Get-Command docker -ErrorAction SilentlyContinue
if (-not $dockerCmd) {
  Write-WarnMessage "No se detectó el comando 'docker'. Pulso Taller utiliza Docker para el backend local de Convex."
  Write-Host "  Puedes descargarlo desde https://www.docker.com/products/docker-desktop/" -ForegroundColor Yellow
}
elseif (Test-DockerReady) {
  Write-Success "Motor Docker en ejecución y accesible"
}
elseif ($Check -or $Stop) {
  Write-WarnMessage "Docker está instalado pero el demonio (Docker Desktop) parece no estar iniciado."
}
elseif (-not (Start-DockerDesktopAndWait)) {
  exit 1
}

# 3. Construcción de argumentos para local-dev.mjs
$nodeArgs = @("scripts/local-dev.mjs")

if ($Repair) {
  $nodeArgs += "--repair"
  Write-Host "Modo: Reparación del entorno (sin tocar datos)" -ForegroundColor Magenta
}
if ($Fresh) {
  $nodeArgs += "--fresh"
  Write-Host "Modo: Reinstalación limpia (datos demo)" -ForegroundColor Magenta
}
if ($Check) {
  $nodeArgs += "--check"
  Write-Host "Modo: Comprobación de salud del entorno" -ForegroundColor Magenta
}
if ($Stop) {
  $nodeArgs += "--stop"
  Write-Host "Modo: Detención de servicios de desarrollo" -ForegroundColor Magenta
}
if ($NoOpen) {
  $nodeArgs += "--no-open"
}
if ($TakeOver) {
  $nodeArgs += "--take-over"
}

# 4. Ejecución del orquestador local
Write-Step "Lanzando servicios de desarrollo"
& node $nodeArgs
$exitCode = $LASTEXITCODE

if ($exitCode -ne 0) {
  Write-ErrorMessage "El proceso de arranque finalizó con código de error $exitCode."
  Write-Host "`nConsejo: Si el backend tuvo problemas de sincronización, ejecuta:" -ForegroundColor Yellow
  Write-Host "  .\start.ps1 -Repair" -ForegroundColor White
  Write-Host "O para revisar el estado del sistema:" -ForegroundColor Yellow
  Write-Host "  .\start.ps1 -Check" -ForegroundColor White
}

exit $exitCode
