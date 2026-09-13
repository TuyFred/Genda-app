# GENDA (KigaliMoto) — Fixes & Improvements

## 1. Rename project to GENDA — slogan "Move Freely"
- [x] Update `frontend/src/i18n/en.js` (appName, tagline, heroes, footer, welcome, support)
- [x] Update `frontend/src/i18n/rw.js` (same keys)
- [x] Update `frontend/app.json` display name
- [ ] Update backend message strings (GENDA)

## 2. Fix web map crash (`animateToRegion` / `fitToCoordinates`)
- [x] Guard map methods in `BookRideScreen.js` so web doesn't crash
- [x] Add safe no-op map methods to `MapView.web.js`

## 3. Language-aware error & success messages
- [ ] LoginScreen — show localized error/success
- [ ] RegisterScreen — show localized error/success
- [ ] AuthContext — map backend errors to localized keys

## 4. Rider subscription: 2 weeks free → pay monthly, with enforcement
- [x] Backend `authController.register` — 2 weeks free trial
- [x] Backend `seed.js` — 2 weeks free trial
- [x] Backend `riderController.setOnline` — block expired riders
- [x] Backend `riderMatchingService` — exclude expired riders
- [x] Backend `riderController.subscribe` — use config fee (2000)
- [ ] Add i18n renewal/expired messages
- [ ] Update `RiderDashboardScreen.js` to use localized renewal/expired messages

## 5. Verify booking → rider request flow end-to-end
- [ ] Test full flow (book → rider receive → accept → trip)
