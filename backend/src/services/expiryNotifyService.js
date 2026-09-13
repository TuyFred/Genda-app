const { query } = require('../config/db');
const { notifyUser } = require('./notificationService');

/**
 * After complimentary / trial / granted free access ends, notify once
 * (signup trial, admin grant, passenger free_until).
 */
async function notifyExpiredAccess() {
  let sent = 0;

  let riders = [];
  try {
    riders = await query(
      `SELECT r.id, r.user_id, r.subscription_expires_at, u.full_name, u.email, u.free_until
       FROM riders r
       JOIN users u ON u.id = r.user_id
       WHERE r.subscription_expires_at IS NOT NULL
         AND r.subscription_expires_at < NOW()
         AND r.expiry_notified_at IS NULL
         AND u.deleted_at IS NULL`
    );
  } catch {
    riders = await query(
      `SELECT r.id, r.user_id, r.subscription_expires_at, u.full_name, u.email, u.free_until
       FROM riders r
       JOIN users u ON u.id = r.user_id
       WHERE r.subscription_expires_at IS NOT NULL
         AND r.subscription_expires_at < NOW()
         AND r.expiry_notified_at IS NULL`
    );
  }

  for (const r of riders) {
    await notifyUser(
      r.user_id,
      'Your free GENDA access has ended',
      'Your complimentary / trial period has ended. Pay the monthly rider subscription to stay on duty and receive trip requests.',
      'subscription_expired',
      { rider_id: r.id }
    );
    try {
      await query('UPDATE riders SET expiry_notified_at = NOW(), admin_free_access = 0 WHERE id = ?', [
        r.id,
      ]);
    } catch {
      await query('UPDATE riders SET admin_free_access = 0 WHERE id = ?', [r.id]);
    }
    try {
      await query(
        'UPDATE users SET admin_free_access = 0, expiry_notified_at = NOW() WHERE id = ?',
        [r.user_id]
      );
    } catch {
      await query('UPDATE users SET admin_free_access = 0 WHERE id = ?', [r.user_id]);
    }
    sent += 1;
  }

  let passengers = [];
  try {
    passengers = await query(
      `SELECT id, full_name, email, free_until
       FROM users
       WHERE role = 'passenger'
         AND free_until IS NOT NULL
         AND free_until < NOW()
         AND expiry_notified_at IS NULL
         AND IFNULL(deleted_at, 0) = 0`
    );
  } catch {
    try {
      passengers = await query(
        `SELECT id, full_name, email, free_until
         FROM users
         WHERE role = 'passenger'
           AND free_until IS NOT NULL
           AND free_until < NOW()
           AND expiry_notified_at IS NULL`
      );
    } catch {
      passengers = [];
    }
  }

  for (const u of passengers) {
    await notifyUser(
      u.id,
      'Your free GENDA access has ended',
      'Your complimentary access period has ended. You can still book motos as a passenger.',
      'subscription_expired',
      { user_id: u.id }
    );
    try {
      await query(
        'UPDATE users SET expiry_notified_at = NOW(), admin_free_access = 0 WHERE id = ?',
        [u.id]
      );
    } catch {
      await query('UPDATE users SET admin_free_access = 0 WHERE id = ?', [u.id]);
    }
    sent += 1;
  }

  return sent;
}

module.exports = { notifyExpiredAccess };
