# GENDA — Play Store + APK

Package: **`rw.genda.app`**  
App name: **GENDA**  
API / Web: **https://api.gnitafrica.com**  
Privacy: **https://api.gnitafrica.com/privacy**  
Terms: **https://api.gnitafrica.com/terms**  
Support: WhatsApp / call **079 309 3612**

Yes — you can export an **APK** that someone installs on their phone and uses **all live features** (sign in, book, track, profile). That APK talks to the same live API as the Play Store app.

Play Store itself needs an **AAB**, not an APK.

Do **not** re-import SQL on cPanel. Keep the existing cPanel `.env` (update `PUBLIC_URL` / `CORS_ORIGIN` to api.gnitafrica.com).

---

## Order of work

1. Point DNS subdomain **api.gnitafrica.com** to your cPanel server.
2. Upload the latest API zip and restart Node.js.
3. Check https://api.gnitafrica.com/health — `"database":"up"`.
4. Build the **APK** for testers (optional, recommended).
5. Build the **AAB** and upload it to Play Console.

See also: `deploy/ZADOKDS.md` and `deploy/genda-test-qr.html` (scan QR for web testing).

The phone app (APK and Play) talks only to HTTPS `api.gnitafrica.com`. Expo Go is not the store build.

EAS profiles already set:

```
EXPO_PUBLIC_API_URL=https://api.gnitafrica.com
EXPO_PUBLIC_SOCKET_URL=https://api.gnitafrica.com
```
