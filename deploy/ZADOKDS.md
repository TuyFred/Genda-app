# GENDA on genda.zadokds.com (cPanel)

Host the **API + web** on subdomain **genda.zadokds.com** under parent domain **zadokds.com**.

Old host `api.gnitafrica.com` is retired — do not point the app there.

---

## DNS (at your domain registrar / cPanel)

| Type | Name | Value |
|------|------|--------|
| A / CNAME | `genda` | your cPanel server IP / destination |

Result: `https://genda.zadokds.com`

Optional later: `www` redirect to `genda.zadokds.com`.

---

## 1) Upload API

Rebuild on your PC first: `npm run host:pack` (or `npm run host:all` for API + web).

Use `deploy/genda-cpanel-api.zip` (or `deploy/cpanel-upload/`).

1. cPanel → **Setup Node.js App** for subdomain `genda.zadokds.com`
2. Application root = folder that contains `app.js`
3. Startup file: **`app.js`**
4. Node version: **20**
5. Create `.env` on the server (do **not** overwrite with a local secrets file blindly) — see `backend/.env.cpanel.example`:

```
NODE_ENV=production
DB_HOST=localhost
DB_USER=...
DB_PASSWORD=...
DB_NAME=...
JWT_SECRET=...
CORS_ORIGIN=https://genda.zadokds.com
PUBLIC_URL=https://genda.zadokds.com
SEED_ON_START=0
```

6. **Run NPM Install** → **Restart**
7. Check: https://genda.zadokds.com/health → `"database":"up"`, `"version":"1.3.0"`

---

## 2) Web frontend (same subdomain)

Preferred: pack web into the API zip:

```bash
npm run host:all
```

That exports Expo web into `backend/public/web` and includes it in the zip. Node serves the app at `/`.

Manual alternative:

```bash
cd frontend
copy .env.production.example .env
npm run web:export
```

Copy `frontend/dist/*` into `backend/public/web/` on the server (or re-pack).

App env for production builds / EAS:

```
EXPO_PUBLIC_API_URL=https://genda.zadokds.com
EXPO_PUBLIC_SOCKET_URL=https://genda.zadokds.com
```

Full checklist: **`deploy/HOSTING.md`**.
---

## 3) Local development (fast)

Keep `frontend/.env` on localhost:

```
EXPO_PUBLIC_API_URL=http://127.0.0.1:4000
EXPO_PUBLIC_SOCKET_URL=http://127.0.0.1:4000
```

Start MySQL + `backend` (`npm run dev`) + `frontend` (`npm run web`).

Restart Expo with cache clear after any `.env` change:

```bash
npx expo start --web -c
```

---

## 4) Test QR

Open while Expo web is running: **http://localhost:8081/qr.html**  
Or open / print: `deploy/genda-test-qr.html` / `frontend/public/qr.html`

Modes on the page:
- **Local web** → `http://YOUR_LAN_IP:8081` (phone + PC same Wi‑Fi)
- **Expo Go** → `exp://YOUR_LAN_IP:8081`
- **Live site** → https://genda.zadokds.com

For phone login against your PC API, set in `frontend/.env`:
`EXPO_PUBLIC_API_URL=http://YOUR_LAN_IP:4000` then `npx expo start -c`.
