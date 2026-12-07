const { query } = require('../config/db');

let ensured = false;

/**
 * Admin can Put On duty before document verification.
 * Safe to call repeatedly — only ALTERs once per process.
 */
async function ensureRiderForceDutyColumn() {
  if (ensured) return true;
  try {
    await query(
      `ALTER TABLE riders
       ADD COLUMN admin_force_duty TINYINT(1) NOT NULL DEFAULT 0
       AFTER is_verified`
    );
  } catch (err) {
    const msg = String(err?.message || err || '');
    // Already exists / wrong position / older MariaDB wording
    if (!/duplicate|exists|unknown column|check that/i.test(msg)) {
      try {
        await query(
          `ALTER TABLE riders ADD COLUMN admin_force_duty TINYINT(1) NOT NULL DEFAULT 0`
        );
      } catch (err2) {
        const msg2 = String(err2?.message || err2 || '');
        if (!/duplicate|exists/i.test(msg2)) {
          console.warn('[GENDA] admin_force_duty column:', msg2);
          return false;
        }
      }
    }
  }
  ensured = true;
  return true;
}

function forceDutySqlOk() {
  // Used in WHERE clauses — soft-fail if column missing by catching at query time
  return `IFNULL(r.admin_force_duty, 0) = 1`;
}

/** Matchable when verified OR admin force-duty. */
function verifiedOrForcedSql(alias = 'r') {
  return `(${alias}.is_verified = 1 OR IFNULL(${alias}.admin_force_duty, 0) = 1)`;
}

module.exports = {
  ensureRiderForceDutyColumn,
  forceDutySqlOk,
  verifiedOrForcedSql,
};
