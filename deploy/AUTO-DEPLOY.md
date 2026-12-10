# Auto-deploy GENDA → cPanel (GitHub push)

When you push to **GitHub `master`**, GitHub Actions builds the flat app and deploys over **SSH** to:

- Host: `s2.bazasoft.com`
- User: `fbretcba`
- App: `/home/fbretcba/Genda-app`
- Live: https://api.gnitafrica.com

## One-time setup (your Windows PC)

### 1) cPanel must accept the deploy key

Your PC already has:

| Key | Fingerprint | Role |
|-----|-------------|------|
| `~/.ssh/id_ed25519` | `SHA256:Vrbvpnd…` | GitHub account SSH (clone/push) |
| `~/.ssh/genda_github_actions` | Actions deploy | GitHub Actions → cPanel |
| `~/.ssh/cpanel_ed25519` | cPanel login | Manual SSH from Windows |

On cPanel (SSH or Terminal), make sure the **Actions public key** is authorized:

```bash
mkdir -p ~/.ssh && chmod 700 ~/.ssh
# paste contents of genda_github_actions.pub into authorized_keys if missing
nano ~/.ssh/authorized_keys
chmod 600 ~/.ssh/authorized_keys
```

Test from Windows:

```powershell
ssh -i $env:USERPROFILE\.ssh\genda_github_actions fbretcba@s2.bazasoft.com "pwd; ls Genda-app | head"
```

### 2) Put secrets on GitHub

```powershell
cd c:\Users\USER\kigalimoto_app
powershell -ExecutionPolicy Bypass -File deploy\setup-github-cpanel-secrets.ps1
```

This sets:

- `CPANEL_SSH_HOST` = `s2.bazasoft.com`
- `CPANEL_SSH_USER` = `fbretcba`
- `CPANEL_SSH_KEY` = private key
- `CPANEL_APP_PATH` = `/home/fbretcba/Genda-app`

Or add them manually: GitHub → **TuyFred/Genda-app** → **Settings** → **Secrets and variables** → **Actions**.

### 3) Keep `.env` on the server only

Deploy **never** overwrites `Genda-app/.env` (database passwords stay on cPanel).

## After setup — normal workflow

1. Commit + push to `master` on GitHub  
2. Actions runs **Auto-deploy to cPanel (SSH)**  
3. Opens https://api.gnitafrica.com/health → new version  

Manual run: **Actions** → **Auto-deploy to cPanel (SSH)** → **Run workflow**.

## What the pipeline does

1. `expo export` web build  
2. Builds flat pack (`src/`, `public/genda-app.js`, `package.json`)  
3. `rsync` to `/home/fbretcba/Genda-app` (keeps `.env`, `uploads`, `node_modules` rebuild)  
4. `npm install --omit=dev` + `touch tmp/restart.txt`  

## Your GitHub SSH key note

`SHA256:VrbvpndVp8K6ar9jHs+pjWl//HjtoS1E55mEyXefdio` is your **GitHub login key** (push/pull the repo).  
Auto-deploy to cPanel uses the separate **`genda_github_actions`** key (or `cpanel_ed25519`) as a GitHub Actions secret — that key must be in cPanel `authorized_keys`.

## Fallback: FTP web-only

Older workflow: `.github/workflows/deploy-cpanel.yml` (FTP secrets). Prefer SSH workflow above for full API + web.
