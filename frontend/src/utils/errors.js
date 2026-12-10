// Maps backend error messages to localized i18n keys.
// Usage: const text = getApiError(err, t) || localizedError(t, message);

const RULES = [
  { match: /network error|failed to fetch|econnaborted|network request failed|timeout of \d+/i, key: 'connectionFailed' },
  { match: /pickup must be your live location inside rwanda/i, key: 'pickupOutsideRwanda' },
  { match: /destination must be inside rwanda/i, key: 'dropoffOutsideRwanda' },
  { match: /gps is not accurate enough/i, key: 'gpsInaccurate' },
  { match: /booking is already being sent/i, key: 'bookingInProgress' },
  { match: /already updated|refresh and try again/i, key: 'tripAlreadyUpdated' },
  { match: /you cannot cancel|not allowed|insufficient permissions|authentication required|invalid or expired token/i, key: 'errNotAllowed' },
  { match: /no longer available|ride not found/i, key: 'errRideGone' },
  { match: /valid (rwanda )?phone|phone number is required|valid phone required|country code/i, key: 'phoneFormatHint' },
  { match: /does not look real|provide a real email|real email address|could not send verification/i, key: 'provideRealEmail' },
  { match: /email is required|valid email is required/i, key: 'namePhoneEmailPassword' },
  { match: /national id (number )?is required|type and save your national id/i, key: 'nationalIdRequired' },
  { match: /national id (is already|document is already)|each id (number|file)/i, key: 'errNidExists' },
  { match: /full name already|one person may only have one account/i, key: 'errNameExists' },
  { match: /account was closed|cannot create a second account/i, key: 'errAccountClosed' },
  { match: /phone.*already (has a|registered)|phone.*exist/i, key: 'errPhoneExists' },
  { match: /email already|email.*already (has a|registered|exists)|email.*exist/i, key: 'errEmailExists' },
  { match: /already (exists|registered)|duplicate/i, key: 'errAccountExists' },
  { match: /no account found with this email or phone/i, key: 'errLoginNotFound' },
  { match: /incorrect password|wrong password/i, key: 'errWrongPassword' },
  { match: /account is suspended/i, key: 'errAccountSuspended' },
  { match: /invalid credentials|invalid email, phone or password/i, key: 'errInvalidCredentials' },
  { match: /user not found|account not found|no account/i, key: 'errLoginNotFound' },
  { match: /give free is not on this live server|not on this live server yet/i, key: 'errFreeAccess404' },
  { match: /subscription.*expired|trial.*expired|renew.*online|free work period has ended/i, key: 'errSubscriptionExpired' },
  { match: /subscription (failed|error)|payment failed|could not process/i, key: 'errSubscriptionFailed' },
  { match: /not verified|pending (admin )?verification|must be verified/i, key: 'errNotVerified' },
  { match: /current password is incorrect/i, key: 'currentPasswordWrong' },
  { match: /enter your current password/i, key: 'currentPasswordRequired' },
  { match: /ask admin for access/i, key: 'askAdminToEditHint' },
];

export function errorKey(message) {
  if (!message) return null;
  const text = String(message);
  for (const rule of RULES) {
    if (rule.match.test(text)) return rule.key;
  }
  return null;
}

/** Raw backend / Error message → localized string. */
export function localizedError(t, message) {
  const key = errorKey(message);
  if (key && typeof t === 'function') return t(key);
  if (message) return String(message);
  return typeof t === 'function' ? t('error') : 'Error';
}

/**
 * Prefer axios response body, then network code, then Error.message.
 * Always returns a user-facing string when `t` is provided.
 */
export function getApiError(err, t) {
  const status = err?.response?.status;
  const raw =
    err?.response?.data?.message ||
    err?.response?.data?.error ||
    (Array.isArray(err?.response?.data?.errors) && err.response.data.errors[0]?.message) ||
    err?.message ||
    '';

  if (!err?.response) {
    const net =
      err?.code === 'ECONNABORTED' ||
      err?.code === 'ERR_NETWORK' ||
      /network|timeout|failed to fetch/i.test(String(raw || err?.code || ''));
    if (net) {
      return typeof t === 'function' ? t('connectionFailed') : 'Connection failed';
    }
  }

  if (status === 404 && !raw) {
    return typeof t === 'function' ? t('errRideGone') || t('error') : 'Not found';
  }
  if (status >= 500 && !raw) {
    return typeof t === 'function' ? t('somethingWentWrong') || t('error') : 'Something went wrong';
  }

  return localizedError(t, raw || (typeof t === 'function' ? t('error') : 'Error'));
}

/** Annotate axios errors for callers (network vs HTTP). */
export function normalizeError(err) {
  if (!err || typeof err !== 'object') return err;
  try {
    err.isNetwork = !err.response;
    err.status = err.response?.status || null;
    err.apiMessage = err.response?.data?.message || err.message || null;
  } catch {
    /* ignore */
  }
  return err;
}
