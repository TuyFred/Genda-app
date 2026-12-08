/**
 * Rider duty eligibility — mirrors backend setOnline gates (client-side UX).
 * Backend still enforces the real rules.
 */

export function riderSubscriptionOk(rider) {
  const status = String(rider?.subscription_status || '').toLowerCase();
  // Only hard-block banned accounts; "suspended" with a future expiry is still allowed
  if (status === 'blocked') return false;
  const exp = rider?.subscription_expires_at ? new Date(rider.subscription_expires_at) : null;
  if (!exp || Number.isNaN(exp.getTime())) return false;
  return exp.getTime() >= Date.now();
}

export function riderDocsReady(rider) {
  return Boolean(
    String(rider?.national_id || '').trim() &&
      String(rider?.license_number || '').trim() &&
      String(rider?.plate_number || '').trim() &&
      rider?.national_id_photo_url &&
      rider?.license_photo_url &&
      rider?.insurance_doc_url
  );
}

/** Admin Put On duty — rider may work without full verify/subscription. */
export function riderForceDuty(rider) {
  return Number(rider?.admin_force_duty) === 1;
}

/** Verified + docs + sub, OR admin force-duty (no verify/sub required). */
export function canRiderGoOnDuty(rider) {
  if (riderForceDuty(rider)) return true;
  if (!riderSubscriptionOk(rider)) return false;
  return !!rider?.is_verified && riderDocsReady(rider);
}

export function riderIsOnline(rider) {
  return Number(rider?.is_online) === 1;
}

/** Fresh GPS pin so passengers can find this rider on the map (matches server 120 min). */
export function riderHasFreshGps(rider, maxAgeMs = 120 * 60 * 1000) {
  const lat = Number(rider?.current_lat);
  const lng = Number(rider?.current_lng);
  if (!Number.isFinite(lat) || !Number.isFinite(lng)) return false;
  if (!rider?.last_location_at) return true; // just went online; pin may arrive next tick
  const age = Date.now() - new Date(rider.last_location_at).getTime();
  if (Number.isNaN(age)) return false;
  return age <= maxAgeMs;
}

/** Checklist items for going On duty (UI). */
export function riderDutyChecklist(rider) {
  const forced = riderForceDuty(rider);
  return [
    {
      key: 'verified',
      ok: !!rider?.is_verified || forced,
      labelKey: forced && !rider?.is_verified ? 'checkForceDuty' : 'checkVerified',
    },
    {
      key: 'docs',
      ok: forced || riderDocsReady(rider),
      labelKey: 'checkDocs',
    },
    {
      key: 'sub',
      ok: forced || riderSubscriptionOk(rider),
      labelKey: forced ? 'checkForceDuty' : 'checkSubscription',
    },
    // GPS is checked at toggle time; show as OK when offline so other gates stay primary
    {
      key: 'gps',
      ok: !riderIsOnline(rider) || riderHasFreshGps(rider),
      labelKey: 'checkGps',
    },
  ];
}

/** Why On duty is locked — for UI hints. */
export function riderDutyBlockReason(rider, t) {
  if (!rider) return t?.('error') || 'Rider profile missing';
  if (riderForceDuty(rider)) return null;
  if (!rider.is_verified) return t?.('onlineHintPending') || 'Waiting for admin approval.';
  if (!riderDocsReady(rider)) {
    return (
      t?.('onlineHintDocs') ||
      'Upload national ID, licence, insurance and moto plate, then wait for approval.'
    );
  }
  if (!riderSubscriptionOk(rider)) {
    return t?.('onlineHintExpired') || 'Subscription ended. Renew to go On duty.';
  }
  return null;
}
