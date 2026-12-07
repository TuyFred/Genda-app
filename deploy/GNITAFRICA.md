# GENDA live host — api.gnitafrica.com

**Live API / web / sockets:** https://api.gnitafrica.com

- Health: https://api.gnitafrica.com/health  
- Privacy: https://api.gnitafrica.com/privacy  
- Terms: https://api.gnitafrica.com/terms  

Expo Go, EAS APK, and web builds all use this host (`EXPO_PUBLIC_API_URL` / `EXPO_PUBLIC_SOCKET_URL`).

## Deploy API update (cPanel)

1. Upload files from `deploy/UPLOAD-REMATCH-1.5.6/` into the live Node app folder (same place as `app.js` / `src/`).
2. Keep the existing **`.env`** (do not overwrite).
3. cPanel → Setup Node.js App → **Restart App**.
4. Confirm health shows `"version":"1.5.6"`.

## What 1.5.6 adds

- Intelligent rematch: reject / no-response / rider cancel → auto next nearby rider  
- Passenger cancel notifies rider immediately over socket + push  
- No replacement rider → `no_rider` + book again  

Do **not** re-import SQL or upload `node_modules` / `frontend`.
