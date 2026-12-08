const { query } = require('../config/db');
const { subscriptionActive } = require('../utils/helpers');

/**
 * If subscription/trial expired → force offline + mark suspended.
 * Admin force-duty (`admin_force_duty`) bypasses verify + subscription
 * so ops can put a moto On duty and passengers can book them.
 * Returns { ok, reason, rider }
 */
async function enforceRiderEligibility(rider, { requireOnline = false } = {}) {
  if (!rider) return { ok: false, reason: 'Rider profile not found', code: 404 };

  const forceDuty = Number(rider.admin_force_duty) === 1;

  // Admin Put On duty — skip verify + subscription gates (still may require GPS/vehicle)
  if (forceDuty) {
    if (requireOnline && !rider.is_online) {
      return { ok: false, reason: 'Go online first', code: 400, rider };
    }
    return { ok: true, rider, force_duty: true };
  }

  // Admin Put On duty before verify — still allow duty/nearby until revoked
  if (!rider.is_verified) {
    return {
      ok: false,
      reason: 'Wait for admin approval after you upload your documents in the rider portal.',
      code: 403,
      pending: true,
      rider,
    };
  }

  if (Number(rider.admin_free_access) === 1 && subscriptionActive(rider.subscription_expires_at)) {
    return { ok: true, rider, free_access: true };
  }

  if (Number(rider.admin_free_access) === 1 && !subscriptionActive(rider.subscription_expires_at)) {
    await query(
      `UPDATE riders
       SET admin_free_access = 0, is_online = 0, subscription_status = 'suspended'
       WHERE id = ? AND IFNULL(admin_force_duty, 0) = 0`,
      [rider.id]
    );
    await query(`UPDATE users SET admin_free_access = 0 WHERE id = ?`, [rider.user_id]);
    rider.admin_free_access = 0;
    rider.is_online = 0;
    rider.subscription_status = 'suspended';
  }

  if (!subscriptionActive(rider.subscription_expires_at)) {
    if (rider.is_online || rider.subscription_status !== 'suspended') {
      await query(
        `UPDATE riders
         SET is_online = 0,
             subscription_status = 'suspended'
         WHERE id = ?
           AND IFNULL(admin_force_duty, 0) = 0`,
        [rider.id]
      );
      rider.is_online = 0;
      rider.subscription_status = 'suspended';
    }
    return {
      ok: false,
      reason:
        'Your free work period has ended. Pay the monthly subscription to go on duty again (2000 RWF / month).',
      code: 403,
      suspended: true,
      rider,
    };
  }

  if (requireOnline && !rider.is_online) {
    return { ok: false, reason: 'Go online first', code: 400, rider };
  }

  return { ok: true, rider };
}

/** Batch job: suspend all expired riders and kick them offline (never force-duty riders). */
async function suspendExpiredRiders() {
  const result = await query(
    `UPDATE riders
     SET is_online = 0,
         subscription_status = 'suspended',
         admin_free_access = 0
     WHERE is_verified = 1
       AND IFNULL(admin_force_duty, 0) = 0
       AND subscription_expires_at IS NOT NULL
       AND subscription_expires_at < NOW()
       AND (is_online = 1 OR subscription_status <> 'suspended' OR IFNULL(admin_free_access, 0) = 1
            OR subscription_status IS NULL)`
  );
  return result?.affectedRows || 0;
}

function docsReady(rider, vehicle) {
  return Boolean(
    String(rider?.national_id || '').trim() &&
      String(rider?.license_number || '').trim() &&
      String(vehicle?.plate_number || '').trim() &&
      rider?.national_id_photo_url &&
      rider?.license_photo_url &&
      rider?.insurance_doc_url
  );
}

module.exports = {
  enforceRiderEligibility,
  suspendExpiredRiders,
  docsReady,
};
