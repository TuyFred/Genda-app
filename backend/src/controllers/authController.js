const { body } = require('express-validator');
const { query, getConnection } = require('../config/db');
const { ok, fail } = require('../utils/response');
const {
  hashPassword,
  comparePassword,
  generateToken,
  generateReferralCode,
  generateConfirmationCode,
  normalizeE164,
  isValidE164,
  resolveLoginIdentifier,
  looksLikeEmail,
  isStrongPassword,
  passwordPolicyMessage,
} = require('../utils/helpers');
const { processReferral } = require('../services/referralService');
const { sendEmail, isConfigured: brevoReady } = require('../services/emailService');
const { otpEmail, passwordResetEmail } = require('../services/emailTemplates');
const config = require('../config');
const { findDuplicateAccount } = require('../utils/identity');
const { assertRealEmail } = require('../utils/emailCheck');
const fs = require('fs');
const path = require('path');
const { uploadRoot } = require('../middlewares/upload');

/** Drop broken local avatar paths so the client stops 404-spamming. */
async function sanitizeAvatarUrl(user) {
  if (!user?.avatar_url) return user;
  const s = String(user.avatar_url);
  let rel = null;
  if (s.includes('/uploads/')) rel = s.split('/uploads/').pop();
  else if (s.startsWith('uploads/')) rel = s.slice('uploads/'.length);
  else if (!s.startsWith('http://') && !s.startsWith('https://')) rel = s.replace(/^\//, '');
  else return user; // remote URL
  if (!rel) return user;
  const safe = path.normalize(rel).replace(/^(\.\.(\/|\\|$))+/, '');
  const file = path.join(uploadRoot, safe);
  if (!file.startsWith(uploadRoot) || !fs.existsSync(file)) {
    await query('UPDATE users SET avatar_url = NULL WHERE id = ?', [user.id]).catch(() => {});
    user.avatar_url = null;
  }
  return user;
}

const registerRules = [
  body('full_name').trim().isLength({ min: 2 }).withMessage('Full name required'),
  body('phone').trim().notEmpty().isLength({ min: 8 }).withMessage('Phone number is required'),
  body('password')
    .isLength({ min: 8 })
    .withMessage('Password min 8 characters')
    .custom((v) => isStrongPassword(v))
    .withMessage(passwordPolicyMessage()),
  body('role').optional().isIn(['passenger', 'rider']),
  body('email').isEmail().withMessage('A valid email is required to verify your account'),
  body('referral_code').optional({ nullable: true }).isString(),
  body('national_id').optional({ nullable: true }).isString(),
];

const loginRules = [
  body('username').trim().notEmpty(),
  body('password').notEmpty(),
];

const forgotRules = [body('username').trim().notEmpty()];
const resetRules = [
  body('username').trim().notEmpty(),
  body('code').trim().notEmpty(),
  body('new_password')
    .isLength({ min: 8 })
    .withMessage('Password min 8 characters')
    .custom((v) => isStrongPassword(v))
    .withMessage(passwordPolicyMessage()),
];

const verifyRules = [
  body('code').trim().isLength({ min: 4, max: 10 }),
  body('email').optional({ nullable: true }).isEmail(),
  body('user_id').optional({ nullable: true }).isInt(),
];

async function sendAccountOtp(user) {
  if (!user?.email) {
    throw new Error('Email is required to send a verification code');
  }
  const code = generateConfirmationCode();
  await query(
    `UPDATE email_verifications SET used_at = NOW() WHERE user_id = ? AND used_at IS NULL`,
    [user.id]
  );
  await query(
    `INSERT INTO email_verifications (user_id, email, code, expires_at)
     VALUES (?, ?, ?, DATE_ADD(NOW(), INTERVAL 15 MINUTE))`,
    [user.id, user.email, code]
  );
  const mail = otpEmail({ name: user.full_name, code });
  await sendEmail({
    to: user.email,
    subject: mail.subject,
    html: mail.html,
    text: mail.text,
  });
  await query(
    `INSERT INTO notifications (user_id, title, body, type, data_json)
     VALUES (?, 'Verify your email', ?, 'email_verify', ?)`,
    [
      user.id,
      'Open your email and enter the 6-digit GENDA code. You can paste it here.',
      JSON.stringify({ email: user.email }),
    ]
  );
  return true;
}

function verificationPayload(user, extra = {}) {
  return {
    needs_email_verification: true,
    email: user.email,
    user_id: user.id,
    role: user.role,
    ...extra,
  };
}

async function deleteUnverifiedSignup(userId) {
  if (!userId) return;
  await query('DELETE FROM email_verifications WHERE user_id = ?', [userId]).catch(() => {});
  await query('DELETE FROM notifications WHERE user_id = ?', [userId]).catch(() => {});
  await query('DELETE FROM riders WHERE user_id = ?', [userId]).catch(() => {});
  await query(
    `DELETE FROM users WHERE id = ? AND IFNULL(email_verified, 0) = 0 AND role IN ('passenger', 'rider')`,
    [userId]
  ).catch(() => {});
}

const REAL_EMAIL_MSG =
  'This email does not look real. Provide a real email address that can receive the verification code.';
const SEND_FAILED_MSG =
  'We could not deliver the verification email. Open Spam and Promotions, then tap Send a new code. Use Gmail, Outlook, or Yahoo — not a fake address.';

async function requireOtpEmail(user) {
  try {
    await assertRealEmail(user.email);
  } catch {
    const wrapped = new Error(REAL_EMAIL_MSG);
    wrapped.code = 'BAD_EMAIL';
    throw wrapped;
  }
  try {
    await sendAccountOtp(user);
  } catch (err) {
    console.warn('OTP send failed', err.message || err);
    const wrapped = new Error(SEND_FAILED_MSG);
    wrapped.code = 'SEND_FAILED';
    throw wrapped;
  }
}

async function register(req, res) {
  let conn;
  try {
    conn = await getConnection();
    let {
      full_name,
      phone,
      password,
      email = null,
      role = 'passenger',
      referral_code = null,
      plate_number,
      moto_type = 'fuel',
      brand,
      model,
      color,
      national_id,
      license_number,
      moto_info,
    } = req.body;

    if (!['passenger', 'rider'].includes(role)) {
      return fail(res, 'Role must be passenger or rider', 400);
    }

    phone = normalizeE164(phone, req.body.country_dial);
    if (!isValidE164(phone)) {
      return fail(res, 'Valid phone required with country code (e.g. +250 793 093 612)', 400);
    }

    email = email && String(email).trim() ? String(email).trim().toLowerCase() : null;
    if (!email || !looksLikeEmail(email)) {
      return fail(res, REAL_EMAIL_MSG, 400);
    }
    try {
      await assertRealEmail(email);
    } catch {
      return fail(res, REAL_EMAIL_MSG, 400);
    }

    if (role === 'rider') {
      const nid = String(national_id || '').trim();
      if (nid.length < 5) {
        return fail(res, 'National ID number is required for moto riders.', 400);
      }
    }

    const dup = await findDuplicateAccount({
      phone,
      email,
      full_name,
      national_id: role === 'rider' ? national_id : null,
    });
    if (dup) {
      const pending =
        dup.user &&
        Number(dup.user.email_verified) === 0 &&
        ['passenger', 'rider'].includes(dup.user.role);
      if (pending && (dup.field === 'phone' || dup.field === 'email')) {
        const passwordHashRetry = await hashPassword(password);
        await query(
          `UPDATE users SET full_name = ?, email = ?, password_hash = ? WHERE id = ? AND IFNULL(email_verified, 0) = 0`,
          [full_name, email, passwordHashRetry, dup.user.id]
        );
        try {
          await requireOtpEmail({
            id: dup.user.id,
            email,
            full_name,
            role: dup.user.role,
          });
        } catch {
          return fail(res, REAL_EMAIL_MSG, 400);
        }
        return ok(
          res,
          verificationPayload(
            { id: dup.user.id, email, role: dup.user.role },
            { message: 'Enter the 6-digit code we sent to your email.' }
          ),
          'We sent a verification code to your email. Enter it to activate your account.'
        );
      }
      return fail(res, dup.message, 409);
    }

    let referredBy = null;
    if (referral_code) {
      const [refs] = await conn.execute('SELECT id FROM users WHERE referral_code = ?', [
        String(referral_code).toUpperCase(),
      ]);
      if (refs[0]) referredBy = refs[0].id;
    }

    // Rider docs are collected later in the rider portal (not at register)
    const passwordHash = await hashPassword(password);
    const myCode = generateReferralCode(full_name);
    const freeUntil = null;

    await conn.beginTransaction();

    const [userResult] = await conn.execute(
      `INSERT INTO users
       (full_name, phone, email, password_hash, role, referral_code, referred_by, free_until, subscription_plan, email_verified)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'free', 0)`,
      [full_name, phone, email, passwordHash, role, myCode, referredBy, freeUntil]
    );

    const userId = userResult.insertId;
    let riderId = null;
    let rider = null;

    if (role === 'rider') {
      const [riderResult] = await conn.execute(
        `INSERT INTO riders
         (user_id, national_id, license_number, moto_info, subscription_status, subscription_expires_at, is_verified, is_online)
         VALUES (?, ?, NULL, NULL, 'trial', NULL, 0, 0)`,
        [userId, String(national_id).trim()]
      );
      riderId = riderResult.insertId;

      const [rows] = await conn.execute(
        `SELECT r.*, NULL AS plate_number, NULL AS moto_type, NULL AS brand, NULL AS model, NULL AS color, NULL AS vehicle_id
         FROM riders r
         WHERE r.id = ?`,
        [riderId]
      );
      rider = rows[0] || null;
    }

    await conn.commit();

    if (referredBy) {
      try {
        await processReferral(referredBy, userId);
      } catch (e) {
        console.warn('referral after register', e.message);
      }
    }

    try {
      await requireOtpEmail({
        id: userId,
        email,
        full_name,
        role,
      });
    } catch (err) {
      console.warn('OTP email failed', err.message || err);
      await deleteUnverifiedSignup(userId);
      return fail(res, err.message || SEND_FAILED_MSG, err.code === 'SEND_FAILED' ? 502 : 400);
    }

    if (role === 'rider') {
      try {
        const admins = await query(
          `SELECT id FROM users WHERE role IN ('admin','manager') AND is_active = 1`
        );
        for (const a of admins) {
          await query(
            `INSERT INTO notifications (user_id, title, body, type, data_json)
             VALUES (?, 'New rider pending', ?, 'verification', ?)`,
            [
              a.id,
              `${full_name} registered as a moto rider. Waiting for documents in portal.`,
              JSON.stringify({ rider_id: riderId, user_id: userId }),
            ]
          );
        }
      } catch (e) {
        console.warn('admin notify', e.message);
      }
    }

    return ok(
      res,
      verificationPayload(
        { id: userId, email, role },
        {
          rider_id: riderId,
          message:
            role === 'rider'
              ? 'Account created. Enter the code we emailed you, then upload your licence and insurance.'
              : 'Account created. Enter the 6-digit code we sent to your email.',
        }
      ),
      'We sent a verification code to your email. Enter it to activate your account.',
      201
    );
  } catch (err) {
    try {
      if (conn) await conn.rollback();
    } catch {
      /* ignore */
    }
    console.error('register error', err);
    return fail(res, err.message || 'Registration failed', 500);
  } finally {
    if (conn) conn.release();
  }
}

async function login(req, res) {
  try {
    const { username, password } = req.body;
    const id = resolveLoginIdentifier(username);
    const [user] = await query(
      `SELECT id, full_name, phone, email, password_hash, role, referral_code,
              referral_count, referral_earnings, wallet_balance, subscription_plan,
              subscription_expires_at, free_until, is_active
       FROM users
       WHERE phone = ? OR phone = ? OR LOWER(email) = LOWER(?) OR email = ?`,
      [id.phone || id.raw, id.raw, id.email || id.raw, id.email || id.raw]
    );

    if (!user) {
      return fail(res, 'No account found with this email or phone number. Check and try again, or create an account.', 401);
    }
    try {
      const [flag] = await query('SELECT deleted_at FROM users WHERE id = ?', [user.id]);
      if (flag?.deleted_at) {
        return fail(res, 'This account was closed. Contact GENDA support — you cannot create a second account with the same details.', 403);
      }
    } catch {
      /* older databases without deleted_at */
    }
    if (!user.is_active) {
      return fail(res, 'This account is suspended. Contact GENDA support for help.', 403);
    }

    const valid = await comparePassword(password, user.password_hash);
    if (!valid) {
      return fail(res, 'Incorrect password. Please try again, or use Forgot password.', 401);
    }

    let emailVerified = 1;
    try {
      const [flag] = await query('SELECT email_verified FROM users WHERE id = ?', [user.id]);
      if (flag && flag.email_verified != null) emailVerified = Number(flag.email_verified);
    } catch {
      emailVerified = 1;
    }

    if (!emailVerified && ['passenger', 'rider'].includes(user.role)) {
      let sent = true;
      try {
        await requireOtpEmail(user);
      } catch (err) {
        sent = false;
        console.warn('OTP email failed', err.message || err);
      }
      return res.status(403).json({
        success: false,
        message: sent
          ? 'Please verify your email. We sent a 6-digit code. Open the inbox and also check Spam / Promotions.'
          : SEND_FAILED_MSG,
        data: verificationPayload(user, { email_send_failed: !sent }),
      });
    }

    let rider = null;
    if (user.role === 'rider') {
      const [r] = await query(
        `SELECT r.*, v.plate_number, v.moto_type, v.brand, v.model, v.color, v.id AS vehicle_id
         FROM riders r
         LEFT JOIN vehicles v ON v.id = (
           SELECT vv.id FROM vehicles vv
           WHERE vv.rider_id = r.id AND vv.is_active = 1
           ORDER BY vv.id DESC LIMIT 1
         )
         WHERE r.user_id = ?`,
        [user.id]
      );
      rider = r || null;
    }

    const token = generateToken({ id: user.id, role: user.role, phone: user.phone });
    delete user.password_hash;
    await sanitizeAvatarUrl(user);

    return ok(res, { token, user, rider }, 'Login successful');
  } catch (err) {
    console.error('login error', err);
    return fail(res, 'Login failed', 500);
  }
}

async function me(req, res) {
  try {
    const [user] = await query(
      `SELECT id, full_name, phone, email, role, referral_code, referral_count,
              referral_earnings, wallet_balance, subscription_plan, subscription_expires_at,
              free_until, avatar_url, created_at
       FROM users WHERE id = ?`,
      [req.user.id]
    );
    if (!user) return fail(res, 'User not found', 404);
    await sanitizeAvatarUrl(user);

    let rider = null;
    if (user.role === 'rider') {
      const [r] = await query(
        `SELECT r.*, v.plate_number, v.moto_type, v.brand, v.model, v.color, v.id AS vehicle_id
         FROM riders r
         LEFT JOIN vehicles v ON v.id = (
           SELECT vv.id FROM vehicles vv
           WHERE vv.rider_id = r.id AND vv.is_active = 1
           ORDER BY vv.id DESC LIMIT 1
         )
         WHERE r.user_id = ?`,
        [user.id]
      );
      rider = r || null;
    }

    // Sliding session: keep active riders/passengers signed in while they use the app
    const token = generateToken({ id: user.id, role: user.role });
    return ok(res, { user, rider, token });
  } catch (err) {
    return fail(res, 'Failed to load profile', 500);
  }
}

const updateMeRules = [
  body('full_name').optional({ nullable: true }).isString().isLength({ min: 2 }),
  body('phone').optional({ nullable: true }).isString().isLength({ min: 9 }),
  body('email').optional({ nullable: true }).isEmail(),
  body('current_password').optional({ nullable: true }).isString(),
  body('new_password')
    .optional({ nullable: true })
    .isLength({ min: 8 })
    .withMessage('Password min 8 characters')
    .custom((v) => !v || isStrongPassword(v))
    .withMessage(passwordPolicyMessage()),
];

async function riderCanEditIdentity(userId) {
  const [rider] = await query(
    'SELECT is_verified, profile_edit_access FROM riders WHERE user_id = ?',
    [userId]
  );
  if (!rider) return true;
  return !rider.is_verified || Number(rider.profile_edit_access) === 1;
}

async function updateMe(req, res) {
  try {
    const [user] = await query('SELECT * FROM users WHERE id = ?', [req.user.id]);
    if (!user) return fail(res, 'User not found', 404);

    let full_name = user.full_name;
    if (req.body.full_name != null) {
      const next = String(req.body.full_name).trim();
      if (next.length < 2) return fail(res, 'Full name required', 400);
      if (next !== user.full_name && user.role === 'rider') {
        const allowed = await riderCanEditIdentity(user.id);
        if (!allowed) {
          return fail(res, 'Ask admin for access to change your name.', 403);
        }
      }
      full_name = next;
    }

    let phone = user.phone;
    if (req.body.phone != null) {
      phone = normalizeE164(req.body.phone, req.body.country_dial);
      if (!isValidE164(phone)) {
        return fail(res, 'Valid phone required with country code (e.g. +250 793 093 612)', 400);
      }
    }

    let email = user.email;
    if (req.body.email != null) {
      email = String(req.body.email).trim().toLowerCase();
      if (!looksLikeEmail(email)) return fail(res, 'A valid email is required', 400);
    }

    const dup = await findDuplicateAccount({
      phone,
      email,
      full_name,
      excludeUserId: user.id,
    });
    if (dup) return fail(res, dup.message, 409);

    const updates = ['full_name = ?', 'phone = ?', 'email = ?'];
    const params = [full_name, phone, email];

    if (req.body.new_password) {
      if (!req.body.current_password) {
        return fail(res, 'Enter your current password to set a new one', 400);
      }
      const match = await comparePassword(req.body.current_password, user.password_hash);
      if (!match) return fail(res, 'Current password is incorrect', 400);
      updates.push('password_hash = ?');
      params.push(await hashPassword(String(req.body.new_password)));
    }

    params.push(user.id);
    await query(`UPDATE users SET ${updates.join(', ')} WHERE id = ?`, params);

    const [updated] = await query(
      `SELECT id, full_name, phone, email, role, referral_code, referral_count,
              referral_earnings, wallet_balance, subscription_plan, subscription_expires_at,
              free_until, avatar_url, created_at
       FROM users WHERE id = ?`,
      [user.id]
    );
    let rider = null;
    if (updated.role === 'rider') {
      const [r] = await query(
        `SELECT r.*, v.plate_number, v.moto_type, v.brand, v.model, v.color, v.id AS vehicle_id
         FROM riders r
         LEFT JOIN vehicles v ON v.id = (
           SELECT vv.id FROM vehicles vv
           WHERE vv.rider_id = r.id AND vv.is_active = 1
           ORDER BY vv.id DESC LIMIT 1
         )
         WHERE r.user_id = ?`,
        [user.id]
      );
      rider = r || null;
    }
    return ok(res, { user: updated, rider }, 'Profile updated');
  } catch (err) {
    console.error('updateMe', err);
    return fail(res, 'Failed to update profile', 500);
  }
}

async function forgotPassword(req, res) {
  try {
    const id = resolveLoginIdentifier(req.body.username);
    const [user] = await query(
      'SELECT id, phone, email FROM users WHERE phone = ? OR phone = ? OR LOWER(email) = LOWER(?) OR email = ?',
      [id.phone || id.raw, id.raw, id.email || id.raw, id.email || id.raw]
    );
    if (!user) {
      return ok(res, {}, 'If this phone is registered, a reset code was sent');
    }
    const code = String(Math.floor(100000 + Math.random() * 900000));

    await query(
      `UPDATE password_resets SET used_at = NOW() WHERE phone = ? AND used_at IS NULL`,
      [user.phone]
    );
    await query(
      `INSERT INTO password_resets (user_id, phone, code, expires_at)
       VALUES (?, ?, ?, DATE_ADD(NOW(), INTERVAL 15 MINUTE))`,
      [user.id, user.phone, code]
    );

    await query(
      `INSERT INTO notifications (user_id, title, body, type, data_json)
       VALUES (?, 'Password reset', ?, 'password_reset', ?)`,
      [user.id, `Your GENDA reset code is ${code}`, JSON.stringify({ code })]
    );

    if (user.email) {
      try {
        const mail = passwordResetEmail({ name: user.full_name, code });
        await sendEmail({
          to: user.email,
          subject: mail.subject,
          html: mail.html,
          text: mail.text,
        });
      } catch (err) {
        console.warn('Failed sending Brevo password reset email', err.message || err);
      }
    }

    return ok(
      res,
      brevoReady() && user.email ? {} : { demo_code: code },
      user.email && brevoReady()
        ? 'Reset code sent. Check your email and in-app notifications.'
        : 'Reset code generated. Check notifications (demo shows code here).'
    );
  } catch (err) {
    console.error('forgotPassword', err);
    return fail(res, 'Could not start password reset', 500);
  }
}

async function resetPassword(req, res) {
  try {
    const { username, code, new_password } = req.body;
    const id = resolveLoginIdentifier(username);
    const [entry] = await query(
      `SELECT pr.id, u.id AS user_id
       FROM password_resets pr
       JOIN users u ON u.id = pr.user_id
       WHERE pr.code = ? AND pr.used_at IS NULL AND pr.expires_at > NOW()
         AND (pr.phone = ? OR pr.phone = ? OR LOWER(u.email) = LOWER(?) OR u.email = ?)
       ORDER BY pr.id DESC LIMIT 1`,
      [code, id.phone || id.raw, id.raw, id.email || id.raw, id.email || id.raw]
    );
    if (!entry) {
      return fail(res, 'Invalid or expired reset code', 400);
    }
    const passwordHash = await hashPassword(new_password);
    await query('UPDATE users SET password_hash = ? WHERE id = ?', [passwordHash, entry.user_id]);
    await query('UPDATE password_resets SET used_at = NOW() WHERE id = ?', [entry.id]);
    return ok(res, {}, 'Password updated successfully');
  } catch (err) {
    return fail(res, 'Could not reset password', 500);
  }
}

async function verifyEmail(req, res) {
  try {
    const code = String(req.body.code || '').trim();
    const email = req.body.email ? String(req.body.email).trim().toLowerCase() : null;
    const userId = req.body.user_id || null;
    if (!code || (!email && !userId)) {
      return fail(res, 'Enter the code from your email', 400);
    }

    const params = [code];
    let sql = `SELECT ev.id, ev.user_id, u.full_name, u.phone, u.email, u.role, u.is_active
       FROM email_verifications ev
       JOIN users u ON u.id = ev.user_id
       WHERE ev.code = ? AND ev.used_at IS NULL AND ev.expires_at > NOW()`;
    if (userId) {
      sql += ' AND ev.user_id = ?';
      params.push(userId);
    }
    if (email) {
      sql += ' AND LOWER(ev.email) = ?';
      params.push(email);
    }
    sql += ' ORDER BY ev.id DESC LIMIT 1';
    const [entry] = await query(sql, params);
    if (!entry || !entry.is_active) {
      return fail(res, 'Invalid or expired verification code', 400);
    }

    await query('UPDATE users SET email_verified = 1 WHERE id = ?', [entry.user_id]);
    await query('UPDATE email_verifications SET used_at = NOW() WHERE id = ?', [entry.id]);

    let rider = null;
    if (entry.role === 'rider') {
      const [r] = await query(
        `SELECT r.*, v.plate_number, v.moto_type, v.brand, v.model, v.color, v.id AS vehicle_id
         FROM riders r
         LEFT JOIN vehicles v ON v.id = (
           SELECT vv.id FROM vehicles vv
           WHERE vv.rider_id = r.id AND vv.is_active = 1
           ORDER BY vv.id DESC LIMIT 1
         )
         WHERE r.user_id = ?`,
        [entry.user_id]
      );
      rider = r || null;
    }

    const token = generateToken({ id: entry.user_id, role: entry.role, phone: entry.phone });
    const user = {
      id: entry.user_id,
      full_name: entry.full_name,
      phone: entry.phone,
      email: entry.email,
      role: entry.role,
      email_verified: 1,
    };
    return ok(res, { token, user, rider }, 'Email verified. Welcome to GENDA.');
  } catch (err) {
    console.error('verifyEmail', err);
    return fail(res, 'Could not verify email', 500);
  }
}

async function resendOtp(req, res) {
  try {
    const email = req.body.email ? String(req.body.email).trim().toLowerCase() : null;
    const newEmail = req.body.new_email ? String(req.body.new_email).trim().toLowerCase() : null;
    const userId = req.body.user_id || null;
    const [user] = await query(
      `SELECT id, full_name, email, role, is_active, email_verified
       FROM users
       WHERE is_active = 1 AND (id = ? OR LOWER(email) = LOWER(?))
       LIMIT 1`,
      [userId || 0, email || '']
    );
    if (!user || !user.email) {
      return fail(res, REAL_EMAIL_MSG, 400);
    }
    if (Number(user.email_verified)) {
      return ok(res, { already_verified: true }, 'This account is already verified. Please sign in.');
    }
    if (newEmail && newEmail !== user.email) {
      if (!looksLikeEmail(newEmail)) return fail(res, REAL_EMAIL_MSG, 400);
      const dup = await findDuplicateAccount({ email: newEmail, excludeUserId: user.id });
      if (dup) return fail(res, dup.message, 409);
      try {
        await assertRealEmail(newEmail);
      } catch {
        return fail(res, REAL_EMAIL_MSG, 400);
      }
      await query('UPDATE users SET email = ? WHERE id = ? AND IFNULL(email_verified, 0) = 0', [
        newEmail,
        user.id,
      ]);
      user.email = newEmail;
    }
    try {
      await requireOtpEmail(user);
    } catch (err) {
      return fail(res, err.message || SEND_FAILED_MSG, err.code === 'SEND_FAILED' ? 502 : 400);
    }
    return ok(res, verificationPayload(user), 'A new verification code was sent to your email.');
  } catch (err) {
    console.error('resendOtp', err);
    return fail(res, REAL_EMAIL_MSG, 400);
  }
}

async function deleteMyAccount(req, res) {
  try {
    const [user] = await query('SELECT * FROM users WHERE id = ? AND deleted_at IS NULL', [
      req.user.id,
    ]);
    if (!user) return fail(res, 'User not found', 404);
    if (['admin', 'manager'].includes(user.role)) {
      return fail(res, 'Staff accounts cannot be deleted in the app. Contact GENDA support.', 403);
    }

    const stamp = Date.now();
    const closedPhone = `d${user.id}x${String(stamp).slice(-8)}`;
    const closedEmail = `deleted.${user.id}.${stamp}@closed.genda.invalid`;

    await query(
      `UPDATE users
       SET is_active = 0,
           deleted_at = NOW(),
           admin_free_access = 0,
           full_name = 'Deleted user',
           phone = ?,
           email = ?,
           avatar_url = NULL,
           support_doc_url = NULL,
           password_hash = ?
       WHERE id = ?`,
      [closedPhone, closedEmail, await hashPassword(`closed-${stamp}-${Math.random()}`), user.id]
    );
    await query(
      `UPDATE riders
       SET is_online = 0, is_verified = 0, admin_free_access = 0,
           national_id = NULL, license_number = NULL,
           national_id_photo_url = NULL, license_photo_url = NULL,
           insurance_doc_url = NULL, moto_doc_url = NULL, support_doc_url = NULL
       WHERE user_id = ?`,
      [user.id]
    ).catch(() => {});

    return ok(res, {}, 'Account deleted');
  } catch (err) {
    console.error('deleteMyAccount', err);
    return fail(res, 'Failed to delete account', 500);
  }
}

module.exports = {
  register,
  login,
  me,
  updateMe,
  updateMeRules,
  deleteMyAccount,
  forgotPassword,
  resetPassword,
  verifyEmail,
  resendOtp,
  registerRules,
  loginRules,
  forgotRules,
  resetRules,
  verifyRules,
};
