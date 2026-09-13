export function toYmd(date) {
  const d = date instanceof Date ? date : new Date(date);
  if (Number.isNaN(d.getTime())) return '';
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

export function parseYmd(value) {
  const m = String(value || '').match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!m) return null;
  const d = new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
  return Number.isNaN(d.getTime()) ? null : d;
}

export function formatNiceDate(value, lang = 'en') {
  const d = parseYmd(value);
  if (!d) return '';
  return d.toLocaleDateString(lang === 'rw' ? 'en-GB' : 'en-GB', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  });
}

export function monthTitle(date, lang = 'en') {
  return date.toLocaleDateString(lang === 'rw' ? 'en-GB' : 'en-GB', {
    month: 'long',
    year: 'numeric',
  });
}
