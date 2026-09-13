# Upload for api.gnitafrica.com

## Full system (recommended)

**File:** `deploy/genda-cpanel-api.zip`  
**Or folder:** `deploy/cpanel-upload/`

Upload into the cPanel **Node.js app folder** (the folder that already has `app.js`).  
Keep live `.env` + `uploads/`. Startup: `app.js` → NPM Install → Restart.

Includes **backend + `public/` frontend**. All app data saves in MySQL via `/api`.

## Frontend only → public folder

**Folder:** `deploy/web-public/`

Upload **all files inside** into the server **`public/`** folder (next to `app.js`).

Already connected to https://api.gnitafrica.com — login, rides, GPS, admin all use the live API/database.

## Check

- https://api.gnitafrica.com/health → `web_app:true`, `database:up`, version `1.3.2`
- https://api.gnitafrica.com/ → website
- https://api.gnitafrica.com/qr → QR for everyone
