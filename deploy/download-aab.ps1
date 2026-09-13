# Download the latest GENDA Android AAB from EAS when the production build finishes.
# Usage: powershell -ExecutionPolicy Bypass -File deploy/download-aab.ps1
# Optional: -BuildId <eas-build-uuid>

param(
  [string]$BuildId = 'e9d04533-ffba-4e3d-9286-480a75bf2a96'
)

$ErrorActionPreference = 'Stop'
$Root = Split-Path -Parent $PSScriptRoot
$Frontend = Join-Path $Root 'frontend'
$OutDir = Join-Path $Root 'deploy\mobile'
New-Item -ItemType Directory -Force -Path $OutDir | Out-Null

Push-Location $Frontend
try {
  Write-Host "==> Checking build $BuildId"
  $json = npx eas-cli build:view $BuildId --json 2>$null
  if (-not $json) { throw 'Could not read build status. Are you logged in? (npx eas-cli whoami)' }
  $build = $json | ConvertFrom-Json
  Write-Host "Status: $($build.status)  Profile: $($build.buildProfile)  Version: $($build.appVersion) ($($build.appBuildVersion))"

  if ($build.status -ne 'FINISHED') {
    Write-Host "Build is still $($build.status)."
    Write-Host "Open: https://expo.dev/accounts/fredcyber/projects/genda/builds/$BuildId"
    Write-Host "Re-run this script when status is FINISHED."
    exit 2
  }

  $url = $build.artifacts.applicationArchiveUrl
  if (-not $url) { $url = $build.artifacts.buildUrl }
  if (-not $url) { throw 'No artifact URL on finished build.' }

  $ext = if ($url -match '\.aab') { 'aab' } elseif ($url -match '\.apk') { 'apk' } else { 'aab' }
  $out = Join-Path $OutDir "GENDA-v$($build.appVersion)-vc$($build.appBuildVersion).$ext"
  Write-Host "==> Downloading to $out"
  Invoke-WebRequest -Uri $url -OutFile $out
  Write-Host "OK  $out  ($([math]::Round((Get-Item $out).Length/1MB, 2)) MB)"
  Write-Host "Upload this file to Google Play Console (Production or Internal testing)."
}
finally {
  Pop-Location
}
