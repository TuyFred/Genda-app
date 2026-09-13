#Requires -Version 5.1
$ErrorActionPreference = 'Stop'
$Root = Split-Path -Parent $PSScriptRoot
$Frontend = Join-Path $Root 'frontend'
$PublicDir = Join-Path $Root 'backend\public'
$WebPublic = Join-Path $Root 'deploy\web-public'
$WebZip = Join-Path $Root 'deploy\genda-web-public.zip'
$EnvProd = Join-Path $Frontend '.env.production.example'
$EnvLocal = Join-Path $Frontend '.env'
$EnvBackup = Join-Path $Frontend '.env.hosting-backup'

if (-not (Test-Path $Frontend)) { throw 'frontend/ not found' }

function Fix-ExpoFolderForCpanel([string]$dir) {
  # cPanel / some hosts skip or hide folders starting with "_"
  $old = Join-Path $dir '_expo'
  $new = Join-Path $dir 'expo'
  if (Test-Path $old) {
    if (Test-Path $new) { Remove-Item -Recurse -Force $new }
    Rename-Item -Path $old -NewName 'expo'
    Write-Host '==> Renamed _expo -> expo (cPanel-safe)'
  }
  $index = Join-Path $dir 'index.html'
  if (Test-Path $index) {
    $html = Get-Content $index -Raw
    $html2 = $html -replace '/_expo/', '/expo/'
    if ($html2 -ne $html) {
      Set-Content -Path $index -Value $html2 -Encoding UTF8 -NoNewline
      Write-Host '==> Patched index.html script path to /expo/'
    }
  }
}

Write-Host '==> Using production API URLs (https://api.gnitafrica.com)'
if (Test-Path $EnvLocal) {
  Copy-Item $EnvLocal $EnvBackup -Force
}
Copy-Item $EnvProd $EnvLocal -Force

Push-Location $Frontend
try {
  if (Test-Path .expo) { Remove-Item -Recurse -Force .expo }
  if (Test-Path dist) { Remove-Item -Recurse -Force dist }
  Write-Host '==> expo export --platform web --clear'
  npx expo export --platform web --clear
  if ($LASTEXITCODE -ne 0) { throw "expo export failed with code $LASTEXITCODE" }
} finally {
  Pop-Location
  if (Test-Path $EnvBackup) {
    Copy-Item $EnvBackup $EnvLocal -Force
    Remove-Item $EnvBackup -Force
    Write-Host '==> Restored frontend/.env (local)'
  }
}

$Dist = Join-Path $Frontend 'dist'
if (-not (Test-Path (Join-Path $Dist 'index.html'))) {
  throw 'Export failed: frontend/dist/index.html missing'
}

Fix-ExpoFolderForCpanel $Dist

function Clear-WebAssets([string]$dir) {
  if (-not (Test-Path $dir)) {
    New-Item -ItemType Directory -Path $dir | Out-Null
    return
  }
  Get-ChildItem $dir -Force | Where-Object {
    $_.Name -notin @('qr.html', 'brand', '.gitkeep')
  } | Remove-Item -Recurse -Force
}

Write-Host '==> Copy dist into backend/public'
if (-not (Test-Path $PublicDir)) { New-Item -ItemType Directory -Path $PublicDir | Out-Null }
$legacyWeb = Join-Path $PublicDir 'web'
if (Test-Path $legacyWeb) { Remove-Item -Recurse -Force $legacyWeb }

Clear-WebAssets $PublicDir
Copy-Item -Path (Join-Path $Dist '*') -Destination $PublicDir -Recurse -Force
Copy-Item (Join-Path $Root 'deploy\web-htaccess.txt') (Join-Path $PublicDir '.htaccess') -Force
if (-not (Test-Path (Join-Path $PublicDir 'qr.html'))) {
  throw 'backend/public/qr.html missing'
}

Write-Host '==> Build deploy/web-public + genda-web-public.zip'
if (Test-Path $WebPublic) { Remove-Item -Recurse -Force $WebPublic }
New-Item -ItemType Directory -Path $WebPublic | Out-Null
Copy-Item -Path (Join-Path $Dist '*') -Destination $WebPublic -Recurse -Force
Copy-Item (Join-Path $Root 'deploy\web-htaccess.txt') (Join-Path $WebPublic '.htaccess') -Force
Copy-Item (Join-Path $PublicDir 'qr.html') (Join-Path $WebPublic 'qr.html') -Force
$brandSrc = Join-Path $PublicDir 'brand'
if (Test-Path $brandSrc) {
  $brandWeb = Join-Path $WebPublic 'brand'
  if (Test-Path $brandWeb) { Remove-Item -Recurse -Force $brandWeb }
  Copy-Item $brandSrc $brandWeb -Recurse -Force
}

$js = Get-ChildItem (Join-Path $PublicDir 'expo\static\js\web\*.js') -ErrorAction SilentlyContinue | Select-Object -First 1
if (-not $js) { throw 'expo/static/js/web/*.js missing after rename' }
if (Select-String -Path $js.FullName -Pattern 'genda.zadokds.com' -Quiet) {
  throw 'Build still contains old domain genda.zadokds.com'
}
if (-not (Select-String -Path $js.FullName -Pattern 'api.gnitafrica.com' -Quiet)) {
  throw 'Build missing api.gnitafrica.com'
}
$html = Get-Content (Join-Path $PublicDir 'index.html') -Raw
if ($html -notmatch '/expo/static/js/web/') {
  throw 'index.html still points at /_expo/ — patch failed'
}

# cPanel-safe flat copies (server maps /expo/...js and deep Font paths here)
Write-Host '==> Flat genda-app.js + fonts/ + images/ for cPanel'
Copy-Item $js.FullName (Join-Path $PublicDir 'genda-app.js') -Force
Copy-Item $js.FullName (Join-Path $WebPublic 'genda-app.js') -Force
$fontsSrc = Join-Path $PublicDir 'assets\node_modules\@expo\vector-icons\build\vendor\react-native-vector-icons\Fonts'
$fontsDst = Join-Path $PublicDir 'fonts'
if (Test-Path $fontsSrc) {
  if (Test-Path $fontsDst) { Remove-Item -Recurse -Force $fontsDst }
  New-Item -ItemType Directory -Path $fontsDst | Out-Null
  Copy-Item (Join-Path $fontsSrc '*') $fontsDst -Force
  $fontsWeb = Join-Path $WebPublic 'fonts'
  if (Test-Path $fontsWeb) { Remove-Item -Recurse -Force $fontsWeb }
  Copy-Item $fontsDst $fontsWeb -Recurse -Force
}

# Flatten all PNG/JPG/etc under assets/ into public/images/ (fixes /assets/assets/ 404 on cPanel)
$imagesDst = Join-Path $PublicDir 'images'
if (Test-Path $imagesDst) { Remove-Item -Recurse -Force $imagesDst }
New-Item -ItemType Directory -Path $imagesDst | Out-Null
$assetsRoot = Join-Path $PublicDir 'assets'
if (Test-Path $assetsRoot) {
  Get-ChildItem $assetsRoot -Recurse -File |
    Where-Object { $_.Extension -match '\.(png|jpe?g|webp|gif|svg|ico)$' } |
    ForEach-Object {
      Copy-Item $_.FullName (Join-Path $imagesDst $_.Name) -Force
    }
}
$imgCount = @(Get-ChildItem $imagesDst -File -ErrorAction SilentlyContinue).Count
Write-Host "==> Flattened $imgCount images into public/images/"
$imagesWeb = Join-Path $WebPublic 'images'
if (Test-Path $imagesWeb) { Remove-Item -Recurse -Force $imagesWeb }
Copy-Item $imagesDst $imagesWeb -Recurse -Force

@"
UPLOAD ALL FILES from this folder (or unzip genda-web-public.zip) into the server public/ folder.

Required:
  index.html
  genda-app.js
  images/        ← hero photos + logos (fixes image 404s)
  fonts/
  brand/
  qr.html
  assets/        (optional if images/ + fonts/ are present)
  expo/          (optional if genda-app.js is present)

After upload: Restart Node app in cPanel.

Check:
  https://api.gnitafrica.com/health
  https://api.gnitafrica.com/
  https://api.gnitafrica.com/qr
"@ | Set-Content -Path (Join-Path $WebPublic 'UPLOAD-HERE.txt') -Encoding UTF8

function Compress-ZipUnixPaths([string]$SourceDir, [string]$ZipPath) {
  # PowerShell Compress-Archive uses backslashes; Linux/cPanel unzip then breaks nested folders.
  Add-Type -AssemblyName System.IO.Compression
  Add-Type -AssemblyName System.IO.Compression.FileSystem
  if (Test-Path $ZipPath) { Remove-Item -Force $ZipPath }
  $zip = [System.IO.Compression.ZipFile]::Open($ZipPath, [System.IO.Compression.ZipArchiveMode]::Create)
  try {
    $root = (Resolve-Path $SourceDir).Path.TrimEnd('\', '/')
    Get-ChildItem -Path $SourceDir -Recurse -File | ForEach-Object {
      $rel = $_.FullName.Substring($root.Length).TrimStart('\', '/').Replace('\', '/')
      [void][System.IO.Compression.ZipFileExtensions]::CreateEntryFromFile(
        $zip,
        $_.FullName,
        $rel,
        [System.IO.Compression.CompressionLevel]::Optimal
      )
    }
  } finally {
    $zip.Dispose()
  }
}

if (Test-Path $WebZip) { Remove-Item -Force $WebZip }
Compress-ZipUnixPaths $WebPublic $WebZip

Write-Host "OK  Frontend in $PublicDir"
Write-Host "OK  Folder: $WebPublic"
Write-Host "OK  Zip:    $WebZip"
Write-Host '    Upload genda-web-public.zip into server public/ OR full genda-cpanel-api.zip'
