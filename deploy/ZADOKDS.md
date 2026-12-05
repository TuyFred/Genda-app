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

Use `deploy/genda-cpanel-api.zip` (or `deploy/cpanel-upload/`).

1. cPanel → **Setup Node.js App** for subdomain `genda.zadokds.com`
2. Application root = folder that contains `app.js`
3. Startup file: `app.js`
4. Node version: **20**
5. Create `.env` on the server (do **not** overwrite with a local secrets file blindly):

```
PORT=4000
NODE_ENV=production
DB_HOST=localhost
DB_USER=...
DB_PASSWORD=...
DB_NAME=...
JWT_SECRET=...
CORS_ORIGIN=https://genda.zadokds.com,http://localhost:8081,http://127.0.0.1:8081
PUBLIC_URL=https://genda.zadokds.com
```

6. **Run NPM Install** → **Restart**
7. Check: https://genda.zadokds.com/health → `"database":"up"`

---

## 2) Web frontend (same subdomain)

After API works:

```bash
cd frontend
# temporary production env for export
copy .env.production.example .env
npm run web:export
```

Upload the `dist/` (or `web-build/`) static files to the same document root **or** serve via Node static if you configure it.

App env for production builds / EAS:

```
EXPO_PUBLIC_API_URL=https://genda.zadokds.com
EXPO_PUBLIC_SOCKET_URL=https://genda.zadokds.com
```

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
