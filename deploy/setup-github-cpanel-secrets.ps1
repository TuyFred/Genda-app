# One-time: push cPanel SSH secrets to GitHub Actions for auto-deploy
# Run from PC that already SSHs to cPanel:
#   powershell -ExecutionPolicy Bypass -File deploy\setup-github-cpanel-secrets.ps1

$ErrorActionPreference = 'Stop'
$repo = 'TuyFred/Genda-app'
$hostName = 's2.bazasoft.com'
$user = 'fbretcba'
$appPath = '/home/fbretcba/Genda-app'
$keyFile = Join-Path $env:USERPROFILE '.ssh\genda_user_rsa'
if (-not (Test-Path $keyFile)) {
  $keyFile = Join-Path $env:USERPROFILE '.ssh\genda_github_actions'
}
if (-not (Test-Path $keyFile)) {
  $keyFile = Join-Path $env:USERPROFILE '.ssh\cpanel_ed25519'
}
if (-not (Test-Path $keyFile)) { throw "No private key at $keyFile" }

if (-not (Get-Command gh -ErrorAction SilentlyContinue)) {
  Write-Output 'Installing GitHub CLI...'
  winget install --id GitHub.cli -e --accept-source-agreements --accept-package-agreements
  $env:Path = [System.Environment]::GetEnvironmentVariable('Path', 'Machine') + ';' +
    [System.Environment]::GetEnvironmentVariable('Path', 'User')
}

Write-Output "Using key: $keyFile"
Write-Output "Repo: $repo → $user@$hostName:$appPath"

gh auth status 2>$null
if ($LASTEXITCODE -ne 0) {
  Write-Output 'Login to GitHub (browser)...'
  gh auth login -h github.com -p https -w
}

# OpenSSH private keys need a trailing newline for Actions
$keyRaw = Get-Content -Raw $keyFile
if (-not $keyRaw.EndsWith("`n")) { $keyRaw += "`n" }
$keyRaw | gh secret set CPANEL_SSH_KEY -R $repo
"s2.bazasoft.com" | gh secret set CPANEL_SSH_HOST -R $repo
"fbretcba" | gh secret set CPANEL_SSH_USER -R $repo
"/home/fbretcba/Genda-app" | gh secret set CPANEL_APP_PATH -R $repo
"22" | gh secret set CPANEL_SSH_PORT -R $repo

Write-Output ''
Write-Output 'Secrets set. Ensure this public key is in cPanel ~/.ssh/authorized_keys:'
Get-Content ($keyFile + '.pub')
Write-Output ''
Write-Output 'Then: push to master OR run Actions → Auto-deploy to cPanel (SSH) → Run workflow'
Write-Output 'Health: https://api.gnitafrica.com/health'
