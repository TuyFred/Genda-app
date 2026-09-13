const dns = require('dns').promises;
const { looksLikeEmail } = require('./helpers');

const DISPOSABLE = new Set([
  'mailinator.com',
  'tempmail.com',
  'temp-mail.org',
  '10minutemail.com',
  'guerrillamail.com',
  'trashmail.com',
  'yopmail.com',
  'sharklasers.com',
  'getnada.com',
  'discard.email',
  'fakeinbox.com',
]);

function emailDomain(email) {
  const part = String(email || '')
    .trim()
    .toLowerCase()
    .split('@')[1];
  return part || '';
}

async function emailLooksDeliverable(email) {
  if (!looksLikeEmail(email)) return false;
  const domain = emailDomain(email);
  if (!domain || !domain.includes('.')) return false;
  if (DISPOSABLE.has(domain)) return false;
  try {
    const mx = await dns.resolveMx(domain);
    if (Array.isArray(mx) && mx.length) return true;
  } catch (err) {
    if (!['ENOTFOUND', 'ENODATA', 'ESERVFAIL', 'ENOTIMP'].includes(err.code)) {
      return true;
    }
  }
  try {
    const a = await dns.resolve4(domain);
    return Array.isArray(a) && a.length > 0;
  } catch {
    return false;
  }
}

async function assertRealEmail(email) {
  const ok = await emailLooksDeliverable(email);
  if (!ok) {
    const err = new Error(
      'This email does not look real. Provide a real email address that can receive mail.'
    );
    err.code = 'BAD_EMAIL';
    throw err;
  }
}

module.exports = { emailLooksDeliverable, assertRealEmail, emailDomain };
