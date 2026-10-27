<#
.SYNOPSIS
  Install Docker Desktop with both the program and its data on another drive (default L:\Docker).

.DESCRIPTION
  - Program files:  <Root>\DockerDesktop
  - Docker data:    <Root>\wsl  (the WSL disk image holding images, containers and volumes,
                    including the ClamAV virus-definition volume used by docker-compose.yml)
  Checks first that the drive is a fixed NTFS drive (WSL requires NTFS) with enough free space.
  You accept Docker's license yourself the first time Docker Desktop opens.

.EXAMPLE
  powershell -ExecutionPolicy Bypass -File scripts/install-docker.ps1
  powershell -ExecutionPolicy Bypass -File scripts/install-docker.ps1 -Root D:\Docker
#>
param(
  [string]$Root = 'L:\Docker',
  [int]$MinFreeGB = 30
)
$ErrorActionPreference = 'Stop'

if ($Root -match '\s') { throw "Use a path without spaces (Docker's installer flags don't take quoted paths reliably): $Root" }
$letter = $Root.Substring(0, 1)
$vol = Get-Volume -DriveLetter $letter
if ($vol.FileSystem -ne 'NTFS') { throw "${letter}: is $($vol.FileSystem). WSL needs NTFS for Docker's disk image." }
if ($vol.DriveType -ne 'Fixed') { throw "${letter}: is a $($vol.DriveType) drive. Use a fixed internal drive so Docker's data is always there." }
$freeGB = [math]::Round($vol.SizeRemaining / 1GB, 1)
if ($freeGB -lt $MinFreeGB) { throw "${letter}: has $freeGB GB free; at least $MinFreeGB GB is recommended." }

if (Get-Command docker -ErrorAction SilentlyContinue) {
  Write-Host "Docker is already installed: $((Get-Command docker).Source)"
  Write-Host "To move its data to $Root\wsl: Docker Desktop > Settings > Resources > Advanced > Disk image location."
  exit 0
}
if (-not (Get-Command winget -ErrorAction SilentlyContinue)) { throw 'winget is missing. Install "App Installer" from the Microsoft Store, then rerun.' }

$program = Join-Path $Root 'DockerDesktop'
$data = Join-Path $Root 'wsl'
New-Item -ItemType Directory -Force -Path $program, $data | Out-Null

Write-Host "Installing Docker Desktop"
Write-Host "  program: $program"
Write-Host "  data:    $data"
Write-Host "Windows will ask for administrator permission."

# --override replaces winget's default installer arguments, so `install` and `--quiet` are restated here.
$installerArgs = "install --quiet --installation-dir=$program --wsl-default-data-root=$data"
winget install --exact --id Docker.DockerDesktop --accept-source-agreements --accept-package-agreements --override $installerArgs
if ($LASTEXITCODE -ne 0) { throw "winget exited with code $LASTEXITCODE." }

Write-Host ''
Write-Host 'Done. Next:'
Write-Host '  1. Restart Windows if the installer asked you to.'
Write-Host '  2. Open Docker Desktop, accept the terms, and wait for "Engine running".'
Write-Host "  3. Check Settings > Resources > Advanced: Disk image location should be $data."
Write-Host '  4. In the FileMill folder: docker compose up --build'
