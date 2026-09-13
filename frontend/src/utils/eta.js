/** Whole minutes from a live road duration (OSRM seconds). Always at least 1. */
export function minutesFromSeconds(seconds = 0) {
  const s = Number(seconds);
  if (!Number.isFinite(s) || s <= 0) return 1;
  return Math.max(1, Math.round(s / 60));
}

export function formatMinutes(seconds = 0, t) {
  const n = minutesFromSeconds(seconds);
  return t ? t('minutesCount', { n }) : `${n} min`;
}

/** Human ETA: "8 min" or "1 h 20 min" / Kinyarwanda via t(). */
export function formatEtaLabel(seconds = 0, t) {
  const mins = minutesFromSeconds(seconds);
  if (mins < 60) {
    return t ? t('etaInMinutes', { n: mins }) : `${mins} min`;
  }
  const hours = Math.floor(mins / 60);
  const rem = mins % 60;
  if (rem === 0) {
    return t ? t('etaInHours', { n: hours }) : `${hours} h`;
  }
  return t ? t('etaInHoursMinutes', { h: hours, m: rem }) : `${hours} h ${rem} min`;
}
