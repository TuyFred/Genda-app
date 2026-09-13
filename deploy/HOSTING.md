# GENDA — where to upload (api.gnitafrica.com)

## Best way (one zip = backend + frontend + QR)

Upload this zip into your **Node.js app folder** (the folder that already has `app.js`):

```
c:\Users\USER\kigalimoto_app\deploy\genda-cpanel-api.zip
```

Or the folder:

```
c:\Users\USER\kigalimoto_app\deploy\cpanel-upload\
```

That zip already contains:

| Inside zip | Purpose |
|------------|---------|
| `app.js` + `src/` | Backend API (saves all data to MySQL) |
| **`public/`** | Frontend web app + QR |
| `uploads/` | Create/keep writable for photos |

**Keep on server:** your live `.env` and existing `uploads/` files.

Then: Startup **`app.js`** → Run NPM Install → Restart.

---

## Frontend only → public folder

If you only want to refresh the website UI:

Upload **everything inside**:

```
c:\Users\USER\kigalimoto_app\deploy\web-public\
```

into the server folder:

```
(your-node-app)/public/
```

So on the server you have:

```
.../public/index.html
.../public/_expo/...
.../public/qr.html
.../public/.htaccess
```

This build already talks to **https://api.gnitafrica.com** (API + database).

Restart the Node app after replacing `public/`.

### After upload — verify

Open `https://api.gnitafrica.com/health` — **`version` must be `1.4.9`** (or newer).  
If it still says an older version, the Node app did not restart with the new zip.

Hard-refresh the site (Ctrl+Shift+R) or use Incognito so the browser does not keep an old JS bundle.

### Socket.IO on cPanel

Use **one** Node process for this app (do not enable multiple workers / cluster).  
Rider requests also arrive over HTTP polling every few seconds, so the inbox still works if websockets/polling glitch.

---

## Server .env (required for DB + frontend)

```
NODE_ENV=production
PUBLIC_URL=https://api.gnitafrica.com
CORS_ORIGIN=https://api.gnitafrica.com
DB_HOST=localhost
DB_USER=...
DB_PASSWORD=...
DB_NAME=...
JWT_SECRET=...long random...
```

MySQL must be the same database you imported with `schema-cpanel.sql`.  
All rides, users, riders, messages save there through `/api/...`.

---

## Check after deploy

| URL | OK when |
|-----|---------|
| https://api.gnitafrica.com/health | `"database":"up"`, `"web_app":true`, version `1.3.2` |
| https://api.gnitafrica.com/ | GENDA website opens |
| https://api.gnitafrica.com/qr | QR page for everyone |
| Login / book ride | Data appears in MySQL (phpMyAdmin) |

---

## Rebuild on your PC

```bash
npm run host:all
```

Creates fresh `deploy/genda-cpanel-api.zip` + `deploy/web-public/`.
