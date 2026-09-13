export function formatPlaceLabel(place) {
  if (!place) return '';
  const street = [place.house_number, place.street].filter(Boolean).join(' ').trim();
  const bits = [street || place.name, place.cell, place.sector, place.district].filter(Boolean);
  if (bits.length >= 2) return bits.join(', ');
  return place.label || bits.join(', ') || '';
}

export function formatPlaceSummary(place) {
  if (!place) return '';
  if (place.summary) return place.summary;
  return [place.street, place.cell, place.sector, place.district].filter(Boolean).join(' · ');
}

export function formatAreaLine(place) {
  if (!place) return '';
  return [place.cell, place.sector, place.district].filter(Boolean).join(' · ');
}

export function roundCoord(n) {
  return Math.round(Number(n) * 1000) / 1000;
}
