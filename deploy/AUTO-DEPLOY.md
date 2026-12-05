# Auto-deploy GENDA → cPanel + GitHub

## A) GitHub → cPanel web (recommended)

1. Push this repo to GitHub (`TuyFred/Genda-app`).
2. In GitHub → **Settings → Secrets and variables → Actions**, add:

| Secret | Example |
|--------|---------|
| `CPANEL_FTP_HOST` | `ftp.gnitafrica.com` |
| `CPANEL_FTP_USER` | your cPanel FTP user |
| `CPANEL_FTP_PASSWORD` | FTP password |
| `CPANEL_FTP_REMOTE_DIR` | `/public_html/` or `/home/USER/Genda-app/public/` |

3. Every push to `master` that changes `frontend/` runs  
   `.github/workflows/deploy-cpanel.yml` → builds Expo web → uploads via FTP.

4. Manual run: GitHub → **Actions → Deploy web to cPanel → Run workflow**.

## B) cPanel Git (API / backend)

In cPanel → **Git Version Control**:

1. Clone `https://github.com/TuyFred/Genda-app.git`
2. Deploy path = your Node app folder (e.g. `genda-api`)
3. After pull, in **Setup Node.js App** → **Run NPM Install** → **Restart**

Or use a deploy hook script that runs `git pull && npm install && touch tmp/restart.txt`.

## C) Live API URL

App builds use `https://api.gnitafrica.com` (see `frontend/eas.json` and `hosts.js`).

## D) Phone testing (Expo Go)

```bash
cd frontend
npx expo start --tunnel
```

Scan the QR with **Expo Go** on Android.
