# Deploy GENDA on cPanel (MySQL + Node.js only)

Yes. You do **not** need Docker. Use cPanel for:

1. MySQL database  
2. Node.js app (the API)

The phone app (Play Store) is built later on your PC with EAS, pointing to this HTTPS API.

Your host must show **Setup Node.js App** (or “Node.js Selector”). If that menu is missing, ask the host to enable Node.js.

---

## 1. Create the MySQL database

cPanel → **MySQL Databases**:

1. Create database — example: `kigalimoto` (cPanel will make `youruser_kigalimoto`)
2. Create a user with a strong password
3. Add the user to the database with **ALL PRIVILEGES**
4. Copy the exact names (they include your cPanel prefix)

cPanel → **phpMyAdmin**:

1. Click that database
2. Import → choose `backend/sql/schema-cpanel.sql`  
   (this file has no `CREATE DATABASE` — required on cPanel)

---

## 2. Upload the backend

cPanel → **File Manager** (or FTP):

1. Upload the `backend` folder, for example to `home/youruser/genda-api`
2. Do **not** upload `node_modules` (install on the server)
3. Create folder `genda-api/uploads` and set it writable (0755 or 0775)

---

## 3. Create the Node.js app

cPanel → **Setup Node.js App** → Create:

| Field | Value |
|--------|--------|
| Node.js version | 18 or 20 (or 22 if listed) |
| Application mode | Production |
| Application root | `genda-api` (the backend folder) |
| Application URL | a subdomain, e.g. `api.yourdomain.com` |
| Application startup file | `src/server.js` |

Then **Run NPM Install**.

---

## 4. Environment variables

In the same Node.js screen, add variables (use your real MySQL names):

```
NODE_ENV=production
HOST=0.0.0.0
DB_HOST=localhost
DB_PORT=3306
DB_USER=youruser_genda
DB_PASSWORD=********
DB_NAME=youruser_kigalimoto
JWT_SECRET=long-random-secret
PUBLIC_URL=https://genda.zadokds.com
CORS_ORIGIN=*
SEED_ON_START=1
BREVO_API_KEY=your_brevo_key
BREVO_SENDER_EMAIL=you@example.com
BREVO_SENDER_NAME=Genda
PAYMENT_MOMO_NUMBER=078xxxxxxx
PAYMENT_MOMO_NAME=GENDA Subscriptions
```

Google Maps billing is not used for the in-app map. The live map uses phone GPS and OpenStreetMap.

Ready zip for this host: `deploy/genda-cpanel-api.zip` (backend only — not the phone app).

Leave **PORT** to cPanel unless the app fails to start.

Click **Restart** / **Save**.

---

## 5. Check it is live

Open in a browser:

- `https://api.yourdomain.com/health` → should show `"service":"GENDA API"`
- `https://api.yourdomain.com/privacy` → Play Store privacy page
- `https://api.yourdomain.com/terms`

If `/health` works, MySQL + Node.js on cPanel are deployed.

First start with `SEED_ON_START=1` creates demo users (password `password123`). Change the admin password before public use.

---

## 6. After cPanel works — Play Store app

On your PC, put the same HTTPS URL in `frontend/eas.json`:

```
EXPO_PUBLIC_API_URL=https://api.yourdomain.com
EXPO_PUBLIC_SOCKET_URL=https://api.yourdomain.com
```

Then build: `npm run build:android`

---

## Common cPanel problems

| Problem | Fix |
|---------|-----|
| No “Setup Node.js App” | Hosting plan has no Node.js — ask to enable it or change host |
| Import SQL error about CREATE DATABASE | Use `schema-cpanel.sql`, not `schema.sql` |
| Access denied MySQL | User not added to the database, or wrong prefix name |
| App 503 / won’t start | Check Node.js error log; confirm startup file is `src/server.js` |
| Live map / trip updates weak | Normal on some cPanel hosts; polling is enabled as fallback |
| Uploads fail | `uploads` folder missing or not writable |

You can keep developing on your PC with XAMPP. cPanel is only for the public internet API.
