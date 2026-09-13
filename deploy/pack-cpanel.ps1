#Requires -Version 5.1
param(
  [switch]$IncludeWeb
)

$ErrorActionPreference = 'Stop'
$Root = Split-Path -Parent $PSScriptRoot
if (-not (Test-Path (Join-Path $Root 'backend\app.js'))) {
  throw 'Run from repo root (folder that contains backend/).'
}

$Backend = Join-Path $Root 'backend'
$Dest = Join-Path $Root 'deploy\cpanel-upload'
$Zip = Join-Path $Root 'deploy\genda-cpanel-api.zip'
$Staging = Join-Path $Root 'deploy\.pack-staging'

Write-Host '==> Syncing backend to deploy/cpanel-upload'

if (Test-Path $Dest) {
  Remove-Item -Recurse -Force $Dest
}
New-Item -ItemType Directory -Path $Dest | Out-Null

$excludeDirs = @('node_modules', 'uploads', '.git')
Get-ChildItem -Path $Backend -Force | ForEach-Object {
  if ($excludeDirs -contains $_.Name) { return }
  if ($_.Name -eq '.env' -or $_.Name -eq '.env.cpanel') { return }
  Copy-Item -Path $_.FullName -Destination (Join-Path $Dest $_.Name) -Recurse -Force
}

Get-ChildItem -Path $Dest -Filter '.env*' -Recurse -Force -ErrorAction SilentlyContinue |
  Where-Object { $_.Name -notmatch '\.example$' } |
  Remove-Item -Force

$uploads = Join-Path $Dest 'uploads'
if (-not (Test-Path $uploads)) {
  New-Item -ItemType Directory -Path $uploads | Out-Null
}
Set-Content -Path (Join-Path $uploads '.gitkeep') -Value ''

$publicIndex = Join-Path $Dest 'public\index.html'
if ($IncludeWeb) {
  if (-not (Test-Path $publicIndex)) {
    Write-Warning 'IncludeWeb set but public/index.html missing. Run: npm run host:web'
  } else {
    Write-Host '==> Including public/ frontend in package'
  }
} else {
  # API-only pack: strip Expo build files, keep qr.html
  $pub = Join-Path $Dest 'public'
  if (Test-Path $pub) {
    Get-ChildItem $pub -Force | Where-Object {
      $_.Name -notin @('qr.html', 'brand', '.gitkeep')
    } | Remove-Item -Recurse -Force
  }
}

Write-Host '==> Building zip'
if (Test-Path $Staging) { Remove-Item -Recurse -Force $Staging }
New-Item -ItemType Directory -Path $Staging | Out-Null
Copy-Item -Path (Join-Path $Dest '*') -Destination $Staging -Recurse -Force

if (Test-Path $Zip) { Remove-Item -Force $Zip }

# Use forward-slash zip entries so Linux/cPanel unzip keeps nested folders (assets/images/etc.)
Add-Type -AssemblyName System.IO.Compression
Add-Type -AssemblyName System.IO.Compression.FileSystem
$zipArchive = [System.IO.Compression.ZipFile]::Open($Zip, [System.IO.Compression.ZipArchiveMode]::Create)
try {
  $root = (Resolve-Path $Staging).Path.TrimEnd('\', '/')
  Get-ChildItem -Path $Staging -Recurse -File | ForEach-Object {
    $rel = $_.FullName.Substring($root.Length).TrimStart('\', '/').Replace('\', '/')
    [void][System.IO.Compression.ZipFileExtensions]::CreateEntryFromFile(
      $zipArchive,
      $_.FullName,
      $rel,
      [System.IO.Compression.CompressionLevel]::Optimal
    )
  }
} finally {
  $zipArchive.Dispose()
}
Remove-Item -Recurse -Force $Staging

$size = [math]::Round((Get-Item $Zip).Length / 1MB, 2)
Write-Host ""
Write-Host "OK  $Zip  ($size MB)"
Write-Host '    Upload zip to cPanel Node folder (same place as app.js).'
Write-Host '    Keep live .env and uploads/. Startup: app.js | NPM Install | Restart'
Write-Host '    Frontend is inside public/  |  Check: https://api.gnitafrica.com/health'
