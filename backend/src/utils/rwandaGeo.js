/**
 * Rough City of Kigali envelope for fare zoning (Gasabo / Kicukiro / Nyarugenge).
 * Used to pick RURA Kigali vs intercity motorcycle rates.
 */
const KIGALI = {
  minLat: -2.08,
  maxLat: -1.86,
  minLng: 29.98,
  maxLng: 30.28,
};

function isInKigaliCity(lat, lng) {
  const la = Number(lat);
  const ln = Number(lng);
  if (!Number.isFinite(la) || !Number.isFinite(ln)) return false;
  return la >= KIGALI.minLat && la <= KIGALI.maxLat && ln >= KIGALI.minLng && ln <= KIGALI.maxLng;
}

/** Trip is intercity when either end is outside the City of Kigali. */
function isIntercityTrip(pickupLat, pickupLng, dropLat, dropLng) {
  return !(isInKigaliCity(pickupLat, pickupLng) && isInKigaliCity(dropLat, dropLng));
}

module.exports = {
  KIGALI,
  isInKigaliCity,
  isIntercityTrip,
};
