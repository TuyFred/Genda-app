// Maps backend error messages to localized i18n keys.
// Usage: const key = mapErrorToKey(message); const text = t(key);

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

// Returns localized text for a backend error message, falling back to the raw message.
export function localizedError(t, message) {
  const key = errorKey(message);
  if (key) return t(key);
  return message || t('error');
}

// Throws a normalized error keeping the HTTP status and response data so callers
// can use err?.response?.data?.message as before.
export function normalizeError(err) {
  return err;
}
