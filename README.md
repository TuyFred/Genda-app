# GENDA

Motorcycle ride platform for Rwanda — **GENDA · Safe. Fast. Nearby.**

**Expo SDK 54** · Node.js / Express · MySQL · Socket.IO · Live map tracking

**Hosted web + API:** https://genda.zadokds.com (zadokds.com)  
**Company:** https://zadokds.com

No in-app trip payment — passengers pay the rider directly (cash / MoMo / other).

---

## Folders

```
kigalimoto_app/
├── backend/     Node.js API
├── frontend/    Expo app (Android + Web)
├── deploy/      cPanel zip + hosting docs + test QR
└── README.md
```

---

## Local (fast)

### Terminal 1 — MySQL + API

1. Start **MySQL** (XAMPP)
2. Then:

```bash
cd backend
npm install
npm run seed   # first time only
npm run dev
```

Check: http://127.0.0.1:4000/health

### Terminal 2 — Web or phone

`frontend/.env` for local:

```
EXPO_PUBLIC_API_URL=http://127.0.0.1:4000
EXPO_PUBLIC_SOCKET_URL=http://127.0.0.1:4000
```

```bash
cd frontend
npm install
npx expo start --web -c
```

Or press `w` after `npx expo start`.

---

## Hosted (genda.zadokds.com)

1. DNS: subdomain **genda** → your cPanel server  
2. Follow **`deploy/ZADOKDS.md`**  
3. Upload **`deploy/genda-cpanel-api.zip`** (keep server `.env`)  
4. Set `PUBLIC_URL=https://genda.zadokds.com` and CORS for that origin  
5. Tester QR: open **http://localhost:8081/qr.html** (or `deploy/genda-test-qr.html`)  
   - **Local web** / **Expo Go**: use your PC LAN IP (same Wi‑Fi)  
   - **Live site**: https://genda.zadokds.com  
   For phone + local API, set `EXPO_PUBLIC_API_URL=http://YOUR_LAN_IP:4000` then restart Expo with `-c`.

Production app env:

```
EXPO_PUBLIC_API_URL=https://genda.zadokds.com
EXPO_PUBLIC_SOCKET_URL=https://genda.zadokds.com
```

---

## Demo logins

Password: `password123`

| Role | Phone |
|------|-------|
| Passenger | 250780000003 |
| Rider | 250780000004 |
| Admin | 250780000001 |
