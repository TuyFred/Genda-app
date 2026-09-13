# GENDA

Motorcycle ride platform for Rwanda — **GENDA · Safe. Fast. Nearby.**

**Live:** https://api.gnitafrica.com · **QR:** https://api.gnitafrica.com/qr  
**Company:** https://zadokds.com

---

## Host / update live site

```bash
npm run host:all
```

Then upload **`deploy/genda-cpanel-api.zip`** to the cPanel Node folder for **api.gnitafrica.com** (keep `.env` + `uploads/`).

Startup file: **`app.js`** → Run NPM Install → Restart.

Guide: [`deploy/HOSTING.md`](deploy/HOSTING.md)

---

## Local

```bash
# Terminal 1
cd backend && npm run dev

# Terminal 2 — frontend/.env points to http://127.0.0.1:4000
cd frontend && npx expo start --web -c
```

---

## Demo logins

Password: `password123`

| Role | Phone |
|------|-------|
| Passenger | 250780000003 |
| Rider | 250780000004 |
| Admin | 250780000001 |
