# GENDA API update (cPanel) — upload this only

You do **not** need to upload the whole project (`frontend`, Expo, APK, SQL).

Use only:

- Folder: `deploy/cpanel-upload/`
- Or zip: `deploy/genda-cpanel-api.zip`

## What to upload

On cPanel File Manager, open the **same folder** where your live Node app already has `app.js`.

1. Upload `genda-cpanel-api.zip`
2. Extract / replace files over that folder
3. Keep your existing **`.env`** — do **not** replace it
4. Keep existing **`uploads/`** photos if they are already there
5. cPanel → Setup Node.js App → **Run NPM Install** (only if package.json changed) → **Restart**

## Check

Open: https://api.gnitafrica.com/health

You should see:

- `"version":"1.5.6"`
- `"database":"up"`
- `"brevo":true`

## Optional env line (cPanel Node.js variables)

```
BREVO_SENDER_NAME=GENDA
```

Do not change `BREVO_API_KEY` or database password unless you mean to.

## Do not upload

- `frontend/`
- `GENDA.apk`
- `node_modules/`
- SQL import again
- a new `.env` that overwrites the live one
