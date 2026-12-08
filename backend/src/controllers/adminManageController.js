const { query, getConnection } = require('../config/db');
const { ok, fail } = require('../utils/response');
const {
  hashPassword,
  generateReferralCode,
  generateTempPassword,
  normalizeE164,
  isValidE164,
  sqlDateFilter,
  isStrongPassword,
  passwordPolicyMessage,
} = require('../utils/helpers');
const { notifyUser } = require('../services/notificationService');
const { sendEmail } = require('../services/emailService');
const { adminNewPasswordEmail } = require('../services/emailTemplates');
const { publicUploadUrl } = require('../middlewares/upload');
const { findDuplicateAccount, findUserByAnyId, fileSha256, findDuplicateNidFile } = require('../utils/identity');
const fs = require('fs');

const PAGE_SIZE = 10;
const ROLES = ['passenger', 'rider', 'manager', 'admin'];

function pageParams(req, defaultLimit = PAGE_SIZE) {
  const page = Math.max(1, parseInt(req.query.page, 10) || 1);
  const limit = Math.min(50, Math.max(1, parseInt(req.query.limit, 10) || defaultLimit));
  return { page, limit, offset: (page - 1) * limit };
}

function like(q) {
  return `%${String(q).trim()}%`;
}

function limitSql(limit, offset) {
  return ` LIMIT ${Number(limit)} OFFSET ${Number(offset)}`;
}

function requiredForRole(role, body, isCreate) {
  const missing = [];
  if (!String(body.full_name || '').trim()) missing.push('full_name');
  if (!String(body.phone || '').trim()) missing.push('phone');
  if (isCreate && !String(body.password || '').trim()) missing.push('password');
  if (!String(body.email || '').trim()) missing.push('email');
  if (role === 'rider') {
    if (!String(body.national_id || '').trim()) missing.push('national_id');
    if (!String(body.license_number || '').trim()) missing.push('license_number');
    if (isCreate && !String(body.plate_number || '').trim()) missing.push('plate_number');
  }
  return missing;
}

function canManageRole(actor, targetRole, action) {
  // Only full admin may create/edit/deactivate other admins or managers.
  if (['admin', 'manager'].includes(targetRole) && action !== 'view') {
    return actor.role === 'admin';
  }
  if (actor.role === 'admin') return true;
  if (actor.role !== 'manager') return false;
  return ['view', 'create', 'edit', 'deactivate'].includes(action);
}

async function deliverNewPassword(user, password) {
  const sent = { email: false, inapp: true };
  await notifyUser(
    user.id,
    'New GENDA password',
    `An administrator reset your password. New password: ${password}. Sign in, then change it in Profile.`,
    'password_reset',
    { by_admin: 1 }
  );
  if (user.email) {
    try {
      const mail = adminNewPasswordEmail({ name: user.full_name, password });
      await sendEmail({
        to: user.email,
        subject: mail.subject,
        html: mail.html,
        text: mail.text,
      });
      sent.email = true;
    } catch (err) {
      console.warn('Admin password email failed', err.message || err);
    }
  }
  return sent;
}

async function listUsers(req, res) {
  try {
    const { page, limit, offset } = pageParams(req);
    const role = String(req.query.role || 'all');
    const q = String(req.query.q || '').trim();
    const active = req.query.active;
    const params = [];
    let where = 'u.deleted_at IS NULL';
    if (role && role !== 'all' && ROLES.includes(role)) {
      where += ' AND u.role = ?';
      params.push(role);
    }
    if (active === '1' || active === '0') {
      where += ' AND u.is_active = ?';
      params.push(Number(active));
    }
    if (q) {
      where += ` AND (
        u.full_name LIKE ? OR u.phone LIKE ? OR IFNULL(u.email,"") LIKE ?
        OR IFNULL(r.national_id,"") LIKE ? OR IFNULL(r.license_number,"") LIKE ?
        OR IFNULL(v.plate_number,"") LIKE ?
      )`;
      params.push(like(q), like(q), like(q), like(q), like(q), like(q));
    }
    const dates = sqlDateFilter(req.query, 'u.created_at');
    where += dates.sql;
    params.push(...dates.params);
    const fromSql = `FROM users u
       LEFT JOIN riders r ON r.user_id = u.id
       LEFT JOIN vehicles v ON v.rider_id = r.id AND v.is_active = 1
       WHERE ${where}`;
    const [{ total }] = await query(`SELECT COUNT(DISTINCT u.id) AS total ${fromSql}`, params);
    const users = await query(
      `SELECT u.id, u.full_name, u.phone, u.email, u.role, u.is_active, u.avatar_url, u.support_doc_url,
              u.subscription_plan, u.subscription_expires_at, u.free_until,
              u.admin_free_access, u.created_at,
              r.id AS rider_id, r.is_verified, r.is_online, r.subscription_status,
              r.subscription_expires_at AS rider_expires_at, r.admin_free_access AS rider_free,
              r.rating_avg, r.total_rides, r.national_id, r.license_number,
              r.national_id_photo_url, r.license_photo_url, r.insurance_doc_url, r.moto_doc_url,
              r.support_doc_url AS rider_support_doc_url,
              v.plate_number, v.moto_type
       ${fromSql}
       ORDER BY u.created_at DESC
       ${limitSql(limit, offset)}`,
      params
    );
    return ok(res, {
      users,
      page,
      limit,
      total: Number(total) || 0,
      pages: Math.max(1, Math.ceil((Number(total) || 0) / limit)),
    });
  } catch (err) {
    console.error('listUsers', err);
    return fail(res, 'Failed to list users', 500);
  }
}

async function getUser(req, res) {
  try {
    const [user] = await query(
      `SELECT u.*, r.id AS rider_id, r.national_id, r.license_number, r.moto_info,
              r.is_verified, r.is_online, r.subscription_status, r.subscription_expires_at AS rider_expires_at,
              r.admin_free_access AS rider_free, r.rating_avg, r.total_rides, r.total_earnings,
              r.national_id_photo_url, r.license_photo_url, r.insurance_doc_url, r.moto_doc_url,
              r.support_doc_url AS rider_support_doc_url,
              v.plate_number, v.moto_type, v.brand, v.model, v.color
       FROM users u
       LEFT JOIN riders r ON r.user_id = u.id
       LEFT JOIN vehicles v ON v.rider_id = r.id AND v.is_active = 1
       WHERE u.id = ? AND u.deleted_at IS NULL`,
      [req.params.id]
    );
    if (!user) return fail(res, 'User not found', 404);
    delete user.password_hash;
    return ok(res, { user });
  } catch (err) {
    return fail(res, 'Failed to load user', 500);
  }
}

async function createUser(req, res) {
  let conn;
  try {
    const role = String(req.body.role || 'passenger');
    if (!ROLES.includes(role)) return fail(res, 'Invalid role', 400);
    if (['admin', 'manager'].includes(role) && req.user.role !== 'admin') {
      return fail(res, 'Only an admin can create admin or manager accounts', 403);
    }
    if (!canManageRole(req.user, role, 'create')) {
      return fail(res, 'You cannot create this role', 403);
    }
    const missing = requiredForRole(role, req.body, true);
    if (missing.length) {
      return fail(res, `Missing required fields for ${role}: ${missing.join(', ')}`, 400);
    }

    const phone = normalizeE164(req.body.phone, req.body.country_dial);
    if (!isValidE164(phone)) {
      return fail(res, 'Valid phone required with country code (e.g. +250 793 093 612)', 400);
    }
    const email = req.body.email ? String(req.body.email).trim().toLowerCase() : null;
    if (!isStrongPassword(req.body.password)) {
      return fail(res, passwordPolicyMessage(), 400);
    }
    const passwordHash = await hashPassword(String(req.body.password));
    const myCode = generateReferralCode(req.body.full_name);

    const dup = await findDuplicateAccount({
      phone,
      email,
      full_name: req.body.full_name,
      national_id: role === 'rider' ? req.body.national_id : null,
    });
    if (dup) return fail(res, dup.message, 409);

    conn = await getConnection();
    await conn.beginTransaction();

    // Admin-created accounts are already email-verified — no OTP.
    const [userResult] = await conn.execute(
      `INSERT INTO users
       (full_name, phone, email, password_hash, role, referral_code, subscription_plan, is_active, admin_free_access, email_verified)
       VALUES (?, ?, ?, ?, ?, ?, 'free', 1, 0, 1)`,
      [String(req.body.full_name).trim(), phone, email, passwordHash, role, myCode]
    );
    const userId = userResult.insertId;

    if (role === 'rider') {
      const [riderResult] = await conn.execute(
        `INSERT INTO riders
         (user_id, national_id, license_number, moto_info, subscription_status, subscription_expires_at, is_verified, is_online)
         VALUES (?, ?, ?, ?, 'trial', NULL, 0, 0)`,
        [
          userId,
          String(req.body.national_id).trim(),
          String(req.body.license_number).trim(),
          req.body.moto_info || null,
        ]
      );
      const riderId = riderResult.insertId;
      const plate = String(req.body.plate_number).trim().toUpperCase();
      await conn.execute(
        `INSERT INTO vehicles (rider_id, plate_number, moto_type, brand, model, color, is_active)
         VALUES (?, ?, ?, ?, ?, ?, 1)`,
        [
          riderId,
          plate,
          req.body.moto_type || 'fuel',
          req.body.brand || null,
          req.body.model || null,
          req.body.color || null,
        ]
      );
    }

    await conn.commit();
    if (req.body.password) {
      await deliverNewPassword(
        { id: userId, full_name: String(req.body.full_name).trim(), email },
        String(req.body.password)
      );
    }
    await notifyUser(
      userId,
      'Account created',
      `An administrator created your GENDA ${role} account.`,
      'account',
      { role }
    );
    return ok(res, { id: userId, role }, 'User created', 201);
  } catch (err) {
    if (conn) {
      try {
        await conn.rollback();
      } catch {
        /* ignore */
      }
    }
    console.error('createUser', err);
    return fail(res, err.code === 'ER_DUP_ENTRY' ? 'Phone, email or plate already used' : 'Failed to create user', 500);
  } finally {
    if (conn) conn.release();
  }
}

async function updateUser(req, res) {
  try {
    const [target] = await query('SELECT * FROM users WHERE id = ? AND deleted_at IS NULL', [
      req.params.id,
    ]);
    if (!target) return fail(res, 'User not found', 404);
    if (!canManageRole(req.user, target.role, 'edit')) {
      return fail(res, 'You cannot edit this user', 403);
    }
    if (String(target.id) === String(req.user.id) && req.body.role && req.body.role !== target.role) {
      return fail(res, 'You cannot change your own role', 400);
    }
    if (req.body.role && req.body.role !== target.role) {
      if (req.user.role !== 'admin') {
        return fail(res, 'Only admin can change roles', 403);
      }
      if (['admin', 'manager'].includes(req.body.role) && req.user.role !== 'admin') {
        return fail(res, 'Only admin can assign admin or manager roles', 403);
      }
      if (!ROLES.includes(String(req.body.role))) {
        return fail(res, 'Invalid role', 400);
      }
    }

    const nextRole = req.body.role && ROLES.includes(req.body.role) ? req.body.role : target.role;
    if (!ROLES.includes(nextRole)) return fail(res, 'Invalid role', 400);

    const bodyMerged = { ...target, ...req.body, password: 'x' };
    const missing = requiredForRole(nextRole, bodyMerged, false);
    if (nextRole === 'rider') {
      const [existingRider] = await query('SELECT id FROM riders WHERE user_id = ?', [target.id]);
      let hasVehicle = false;
      if (existingRider) {
        const [veh] = await query(
          'SELECT id FROM vehicles WHERE rider_id = ? AND is_active = 1 LIMIT 1',
          [existingRider.id]
        );
        hasVehicle = !!veh;
      }
      if (!hasVehicle && !String(req.body.plate_number || '').trim()) {
        missing.push('plate_number');
      }
    }
    if (missing.length) {
      return fail(
        res,
        `Missing required fields for ${nextRole}: ${missing.join(', ')}. Fill all required info before assigning this role.`,
        400
      );
    }

    const phone = req.body.phone ? normalizeE164(req.body.phone, req.body.country_dial) : target.phone;
    if (!isValidE164(phone)) {
      return fail(res, 'Valid phone required with country code (e.g. +250 793 093 612)', 400);
    }
    const email =
      req.body.email !== undefined
        ? req.body.email
          ? String(req.body.email).trim().toLowerCase()
          : null
        : target.email;
    const fullName = req.body.full_name ? String(req.body.full_name).trim() : target.full_name;
    const dup = await findDuplicateAccount({
      phone,
      email,
      full_name: fullName,
      national_id: nextRole === 'rider' ? req.body.national_id : null,
      excludeUserId: target.id,
    });
    if (dup) return fail(res, dup.message, 409);

    const sets = ['full_name = ?', 'phone = ?', 'email = ?', 'role = ?'];
    const params = [fullName, phone, email, nextRole];
    let newPassword = null;
    if (req.body.password && String(req.body.password).length >= 6) {
      newPassword = String(req.body.password);
      if (!isStrongPassword(newPassword)) {
        return fail(res, passwordPolicyMessage(), 400);
      }
      sets.push('password_hash = ?');
      params.push(await hashPassword(newPassword));
    }
    params.push(target.id);
    await query(`UPDATE users SET ${sets.join(', ')} WHERE id = ?`, params);

    if (nextRole === 'rider') {
      const [rider] = await query('SELECT * FROM riders WHERE user_id = ?', [target.id]);
      if (rider) {
        await query(
          `UPDATE riders SET national_id = ?, license_number = ?, moto_info = ? WHERE id = ?`,
          [
            req.body.national_id ?? rider.national_id,
            req.body.license_number ?? rider.license_number,
            req.body.moto_info ?? rider.moto_info,
            rider.id,
          ]
        );
        const [veh] = await query(
          'SELECT * FROM vehicles WHERE rider_id = ? AND is_active = 1 LIMIT 1',
          [rider.id]
        );
        const plate = req.body.plate_number
          ? String(req.body.plate_number).trim().toUpperCase()
          : veh?.plate_number || null;
        if (veh) {
          await query(
            `UPDATE vehicles SET plate_number = ?, moto_type = ?, brand = ?, model = ?, color = ? WHERE id = ?`,
            [
              plate || veh.plate_number,
              req.body.moto_type || veh.moto_type,
              req.body.brand ?? veh.brand,
              req.body.model ?? veh.model,
              req.body.color ?? veh.color,
              veh.id,
            ]
          );
        } else if (plate) {
          await query(
            `INSERT INTO vehicles (rider_id, plate_number, moto_type, brand, model, color, is_active)
             VALUES (?, ?, ?, ?, ?, ?, 1)`,
            [
              rider.id,
              plate,
              req.body.moto_type || 'fuel',
              req.body.brand || null,
              req.body.model || null,
              req.body.color || null,
            ]
          );
        }
      } else if (target.role !== 'rider') {
        const riderResult = await query(
          `INSERT INTO riders (user_id, national_id, license_number, moto_info, subscription_status, is_verified, is_online)
           VALUES (?, ?, ?, ?, 'trial', 0, 0)`,
          [
            target.id,
            req.body.national_id || null,
            req.body.license_number || null,
            req.body.moto_info || null,
          ]
        );
        if (req.body.plate_number) {
          await query(
            `INSERT INTO vehicles (rider_id, plate_number, moto_type, brand, model, color, is_active)
             VALUES (?, ?, ?, ?, ?, ?, 1)`,
            [
              riderResult.insertId,
              String(req.body.plate_number).trim().toUpperCase(),
              req.body.moto_type || 'fuel',
              req.body.brand || null,
              req.body.model || null,
              req.body.color || null,
            ]
          );
        }
      }
    }

    // Admin can edit/save rider subscription (status, expiry, free access) from Edit User.
    if (nextRole === 'rider') {
      const [riderRow] = await query('SELECT id FROM riders WHERE user_id = ?', [target.id]);
      if (riderRow) {
        const riderSets = [];
        const riderParams = [];
        if (req.body.subscription_status != null && String(req.body.subscription_status).trim()) {
          const st = String(req.body.subscription_status).trim().toLowerCase();
          if (['active', 'trial', 'expired', 'blocked', 'cancelled'].includes(st)) {
            riderSets.push('subscription_status = ?');
            riderParams.push(st);
          }
        }
        if (
          req.body.subscription_expires_at != null &&
          String(req.body.subscription_expires_at).trim() !== ''
        ) {
          const d = new Date(req.body.subscription_expires_at);
          if (!Number.isNaN(d.getTime())) {
            riderSets.push('subscription_expires_at = ?');
            riderParams.push(d);
          }
        }
        if (req.body.admin_free_access != null && req.body.admin_free_access !== '') {
          const free =
            req.body.admin_free_access === true ||
            req.body.admin_free_access === 1 ||
            req.body.admin_free_access === '1' ||
            req.body.admin_free_access === 'true';
          riderSets.push('admin_free_access = ?');
          riderParams.push(free ? 1 : 0);
          if (free) {
            const until =
              req.body.subscription_expires_at && !Number.isNaN(new Date(req.body.subscription_expires_at).getTime())
                ? new Date(req.body.subscription_expires_at)
                : new Date(Date.now() + 30 * 24 * 60 * 60 * 1000);
            await query(`UPDATE users SET admin_free_access = 1, free_until = ? WHERE id = ?`, [
              until,
              target.id,
            ]);
          } else {
            await query(`UPDATE users SET admin_free_access = 0 WHERE id = ?`, [target.id]);
          }
        }
        if (riderSets.length) {
          riderParams.push(target.id);
          await query(`UPDATE riders SET ${riderSets.join(', ')} WHERE user_id = ?`, riderParams);
        }
      }
    }

    if (newPassword) {
      await deliverNewPassword({ id: target.id, full_name: fullName, email }, newPassword);
    }

    if (nextRole !== target.role) {
      await notifyUser(
        target.id,
        'GENDA role updated',
        `An administrator changed your role from ${target.role} to ${nextRole}. Sign out and sign in again if the app does not update.`,
        'role_change',
        { from: target.role, to: nextRole }
      );
    }

    return ok(
      res,
      { password_sent: !!newPassword, role: nextRole, previous_role: target.role },
      nextRole !== target.role ? `Role changed to ${nextRole}` : 'User updated'
    );
  } catch (err) {
    console.error('updateUser', err);
    return fail(res, 'Failed to update user', 500);
  }
}

async function resetUserPassword(req, res) {
  try {
    const [target] = await query(
      'SELECT id, full_name, phone, email, role FROM users WHERE id = ? AND deleted_at IS NULL',
      [req.params.id]
    );
    if (!target) return fail(res, 'User not found', 404);
    if (!canManageRole(req.user, target.role, 'edit')) {
      return fail(res, 'You cannot reset this password', 403);
    }
    const password =
      req.body.password && String(req.body.password).trim()
        ? String(req.body.password)
        : generateTempPassword();
    if (!isStrongPassword(password)) {
      return fail(res, passwordPolicyMessage(), 400);
    }
    await query('UPDATE users SET password_hash = ? WHERE id = ?', [
      await hashPassword(password),
      target.id,
    ]);
    const sent = await deliverNewPassword(target, password);
    return ok(
      res,
      {
        temporary_password: password,
        sent_email: sent.email,
        phone: target.phone,
        email: target.email,
      },
      sent.email
        ? 'New password saved and emailed to the user'
        : 'New password saved. Email was not sent — share it with the user now.'
    );
  } catch (err) {
    console.error('resetUserPassword', err);
    return fail(res, 'Failed to reset password', 500);
  }
}

async function setUserActive(req, res) {
  try {
    const [target] = await query('SELECT * FROM users WHERE id = ? AND deleted_at IS NULL', [
      req.params.id,
    ]);
    if (!target) return fail(res, 'User not found', 404);
    if (String(target.id) === String(req.user.id)) {
      return fail(res, 'You cannot deactivate your own account', 400);
    }
    if (!canManageRole(req.user, target.role, 'deactivate')) {
      return fail(res, 'You cannot change this account', 403);
    }
    const is_active = req.body.is_active ? 1 : 0;
    await query('UPDATE users SET is_active = ? WHERE id = ?', [is_active, target.id]);
    if (!is_active) {
      await query('UPDATE riders SET is_online = 0 WHERE user_id = ?', [target.id]);
    }
    return ok(res, {}, is_active ? 'User activated' : 'User deactivated');
  } catch (err) {
    return fail(res, 'Failed to update user', 500);
  }
}

async function deleteUser(req, res) {
  try {
    if (req.user.role !== 'admin') return fail(res, 'Only admin can delete users', 403);
    const [target] = await query('SELECT * FROM users WHERE id = ? AND deleted_at IS NULL', [
      req.params.id,
    ]);
    if (!target) return fail(res, 'User not found', 404);
    if (String(target.id) === String(req.user.id)) {
      return fail(res, 'You cannot delete your own account', 400);
    }
    await query(
      `UPDATE users
       SET is_active = 0, deleted_at = NOW(), admin_free_access = 0
       WHERE id = ?`,
      [target.id]
    );
    await query('UPDATE riders SET is_online = 0, admin_free_access = 0 WHERE user_id = ?', [
      target.id,
    ]);
    return ok(res, {}, 'User deleted. Trip history is kept.');
  } catch (err) {
    console.error('deleteUser', err);
    return fail(res, 'Failed to delete user', 500);
  }
}

async function setFreeAccess(req, res) {
  try {
    if (!['admin', 'manager'].includes(req.user.role)) {
      return fail(res, 'Only admin or manager can grant free access', 403);
    }
    const enabled = !!req.body.enabled;
    const unit = String(req.body.unit || 'days').toLowerCase();
    const amount = Math.max(1, parseInt(req.body.amount, 10) || parseInt(req.body.days, 10) || 1);
    const multipliers = { days: 1, day: 1, weeks: 7, week: 7, months: 30, month: 30 };
    const days = Math.max(1, amount * (multipliers[unit] || 1));
    const rawId = req.params.id || req.body.user_id || req.body.rider_id;
    if (!rawId) return fail(res, 'User id required', 400);
    const target = await findUserByAnyId(rawId);
    if (!target) return fail(res, 'User not found', 404);
    if (target.deleted_at) return fail(res, 'This account was closed', 400);

    if (enabled) {
      const until = new Date();
      until.setDate(until.getDate() + days);
      await query(
        `UPDATE users SET admin_free_access = 1, free_until = ?, expiry_notified_at = NULL WHERE id = ?`,
        [until, target.id]
      ).catch(async () => {
        await query(`UPDATE users SET admin_free_access = 1, free_until = ? WHERE id = ?`, [
          until,
          target.id,
        ]);
      });
      if (target.role === 'rider') {
        await query(
          `UPDATE riders
           SET admin_free_access = 1, subscription_status = 'active', subscription_expires_at = ?,
               expiry_notified_at = NULL
           WHERE user_id = ?`,
          [until, target.id]
        ).catch(async () => {
          await query(
            `UPDATE riders
             SET admin_free_access = 1, subscription_status = 'active', subscription_expires_at = ?
             WHERE user_id = ?`,
            [until, target.id]
          );
        });
      }
      // Prefer is_comp; fall back if live DB not migrated yet
      try {
        await query(
          `INSERT INTO subscriptions (user_id, plan_type, amount, starts_at, ends_at, status, is_comp)
           VALUES (?, ?, 0, NOW(), ?, 'active', 1)`,
          [target.id, target.role === 'rider' ? 'rider_monthly' : 'passenger_premium', until]
        );
      } catch (insertErr) {
        console.warn('setFreeAccess subscription insert with is_comp failed', insertErr?.code || insertErr?.message);
        await query(
          `INSERT INTO subscriptions (user_id, plan_type, amount, starts_at, ends_at, status)
           VALUES (?, ?, 0, NOW(), ?, 'active')`,
          [target.id, target.role === 'rider' ? 'rider_monthly' : 'passenger_premium', until]
        );
      }
      try {
        await notifyUser(
          target.id,
          'Free access granted',
          `You received complimentary GENDA access for ${amount} ${unit} (until ${until.toISOString().slice(0, 10)}). You will get a notification when it ends.`,
          'subscription',
          { free: true, amount, unit, days }
        );
      } catch (notifyErr) {
        console.warn('setFreeAccess notify', notifyErr?.message || notifyErr);
      }
      return ok(
        res,
        { until, days, amount, unit, user_id: target.id },
        `Free access granted until ${until.toISOString().slice(0, 10)}`
      );
    }

    await query(`UPDATE users SET admin_free_access = 0 WHERE id = ?`, [target.id]);
    await query(`UPDATE riders SET admin_free_access = 0 WHERE user_id = ?`, [target.id]);
    try {
      await query(
        `UPDATE subscriptions SET status = 'cancelled' WHERE user_id = ? AND is_comp = 1 AND status = 'active'`,
        [target.id]
      );
    } catch {
      await query(
        `UPDATE subscriptions SET status = 'cancelled' WHERE user_id = ? AND amount = 0 AND status = 'active'`,
        [target.id]
      ).catch(() => {});
    }
    try {
      await notifyUser(target.id, 'Free access removed', 'Your complimentary access was removed.', 'subscription', {
        free: false,
      });
    } catch {
      /* non-fatal */
    }
    return ok(res, {}, 'Free access removed');
  } catch (err) {
    console.error('setFreeAccess', err);
    const detail = err?.sqlMessage || err?.message;
    return fail(res, detail ? `Failed to update free access: ${detail}` : 'Failed to update free access', 500);
  }
}

async function listRiders(req, res) {
  try {
    const { page, limit, offset } = pageParams(req);
    const q = String(req.query.q || '').trim();
    const verified = req.query.verified;
    const online = req.query.online;
    const params = [];
    let where = 'u.deleted_at IS NULL';
    if (q) {
      where += ` AND (
        u.full_name LIKE ? OR u.phone LIKE ? OR IFNULL(u.email,"") LIKE ?
        OR IFNULL(v.plate_number,"") LIKE ? OR IFNULL(r.national_id,"") LIKE ?
        OR IFNULL(r.license_number,"") LIKE ?
      )`;
      params.push(like(q), like(q), like(q), like(q), like(q), like(q));
    }
    const dates = sqlDateFilter(req.query, 'r.updated_at');
    where += dates.sql;
    params.push(...dates.params);
    if (verified === '1' || verified === '0') {
      where += ' AND r.is_verified = ?';
      params.push(Number(verified));
    }
    if (online === '1' || online === '0') {
      where += ' AND r.is_online = ?';
      params.push(Number(online));
    }
    if (req.query.edit_requested === '1') {
      where += ' AND r.profile_edit_requested_at IS NOT NULL AND IFNULL(r.profile_edit_access,0) = 0';
    }
    const [{ total }] = await query(
      `SELECT COUNT(DISTINCT r.id) AS total
       FROM riders r
       JOIN users u ON u.id = r.user_id
       LEFT JOIN vehicles v ON v.rider_id = r.id AND v.is_active = 1
       WHERE ${where}`,
      params
    );
    const riders = await query(
      `SELECT r.*, u.full_name, u.phone, u.email, u.is_active, u.avatar_url, u.admin_free_access AS user_free,
              v.plate_number, v.moto_type, v.brand, v.model, v.color
       FROM riders r
       JOIN users u ON u.id = r.user_id
       LEFT JOIN vehicles v ON v.rider_id = r.id AND v.is_active = 1
       WHERE ${where}
       ORDER BY r.is_verified ASC, r.updated_at DESC
       ${limitSql(limit, offset)}`,
      params
    );
    return ok(res, {
      riders,
      page,
      limit,
      total: Number(total) || 0,
      pages: Math.max(1, Math.ceil((Number(total) || 0) / limit)),
    });
  } catch (err) {
    console.error('listRiders', err);
    return fail(res, 'Failed to list riders', 500);
  }
}

async function listRides(req, res) {
  try {
    const { page, limit, offset } = pageParams(req);
    const status = String(req.query.status || 'all');
    const q = String(req.query.q || '').trim();
    const passengerId = req.query.passenger_id;
    const riderId = req.query.rider_id;
    const userId = req.query.user_id;
    const params = [];
    let where = '1=1';
    const STATUSES = [
      'requested',
      'accepted',
      'rider_arrived',
      'in_progress',
      'completed',
      'cancelled',
      'no_rider',
    ];
    if (status === 'live') {
      where += ` AND ri.status IN ('requested','accepted','rider_arrived','in_progress')`;
    } else if (status === 'incomplete' || status === 'folder_incomplete') {
      where += ` AND ri.status IN ('cancelled','no_rider')`;
    } else if (status === 'folder_completed') {
      where += ` AND ri.status = 'completed'`;
    } else if (STATUSES.includes(status)) {
      where += ' AND ri.status = ?';
      params.push(status);
    }
    if (passengerId) {
      where += ' AND ri.passenger_id = ?';
      params.push(passengerId);
    }
    if (riderId) {
      where += ' AND ri.rider_id = ?';
      params.push(riderId);
    }
    if (userId) {
      where += ' AND (ri.passenger_id = ? OR rd.user_id = ?)';
      params.push(userId, userId);
    }
    if (q) {
      where += ` AND (pu.full_name LIKE ? OR ru.full_name LIKE ? OR pu.phone LIKE ? OR IFNULL(ru.phone,"") LIKE ?
                 OR IFNULL(ri.pickup_address,"") LIKE ? OR IFNULL(ri.dropoff_address,"") LIKE ?
                 OR CAST(ri.id AS CHAR) LIKE ?)`;
      params.push(like(q), like(q), like(q), like(q), like(q), like(q), like(q));
    }
    const dates = sqlDateFilter(req.query, 'ri.created_at');
    where += dates.sql;
    params.push(...dates.params);
    const [{ total }] = await query(
      `SELECT COUNT(*) AS total
       FROM rides ri
       JOIN users pu ON pu.id = ri.passenger_id
       LEFT JOIN riders rd ON rd.id = ri.rider_id
       LEFT JOIN users ru ON ru.id = rd.user_id
       WHERE ${where}`,
      params
    );

    let folderWhere = '1=1';
    const folderParams = [];
    if (q) {
      folderWhere += ` AND (pu.full_name LIKE ? OR ru.full_name LIKE ? OR pu.phone LIKE ? OR IFNULL(ru.phone,"") LIKE ?
                 OR IFNULL(ri.pickup_address,"") LIKE ? OR IFNULL(ri.dropoff_address,"") LIKE ?
                 OR CAST(ri.id AS CHAR) LIKE ?)`;
      folderParams.push(like(q), like(q), like(q), like(q), like(q), like(q), like(q));
    }
    folderWhere += dates.sql;
    folderParams.push(...dates.params);
    const [folderCounts] = await query(
      `SELECT
         SUM(ri.status = 'completed') AS completed,
         SUM(ri.status IN ('cancelled','no_rider')) AS incomplete,
         COUNT(*) AS all_trips
       FROM rides ri
       JOIN users pu ON pu.id = ri.passenger_id
       LEFT JOIN riders rd ON rd.id = ri.rider_id
       LEFT JOIN users ru ON ru.id = rd.user_id
       WHERE ${folderWhere}`,
      folderParams
    );
    const rides = await query(
      `SELECT ri.*, pu.full_name AS passenger_name, pu.phone AS passenger_phone,
              ru.full_name AS rider_name, ru.phone AS rider_phone, rd.user_id AS rider_user_id,
              v.plate_number, v.moto_type, v.brand, v.model, v.color,
              (SELECT COUNT(*) FROM ride_locations rl WHERE rl.ride_id = ri.id) AS movement_count,
              (SELECT COUNT(*) FROM ratings rt WHERE rt.ride_id = ri.id) AS review_count,
              (SELECT AVG(score) FROM ratings rt WHERE rt.ride_id = ri.id) AS review_avg
       FROM rides ri
       JOIN users pu ON pu.id = ri.passenger_id
       LEFT JOIN riders rd ON rd.id = ri.rider_id
       LEFT JOIN users ru ON ru.id = rd.user_id
       LEFT JOIN vehicles v ON v.id = ri.vehicle_id
       WHERE ${where}
       ORDER BY ri.created_at DESC
       ${limitSql(limit, offset)}`,
      params
    );
    return ok(res, {
      rides,
      page,
      limit,
      total: Number(total) || 0,
      pages: Math.max(1, Math.ceil((Number(total) || 0) / limit)),
      folders: {
        completed: Number(folderCounts?.completed || 0),
        incomplete: Number(folderCounts?.incomplete || 0),
        all: Number(folderCounts?.all_trips || 0),
      },
    });
  } catch (err) {
    console.error('listRides', err);
    return fail(res, 'Failed to list rides', 500);
  }
}

async function getRideDetail(req, res) {
  try {
    const [ride] = await query(
      `SELECT ri.*, pu.full_name AS passenger_name, pu.phone AS passenger_phone, pu.id AS passenger_user_id,
              ru.full_name AS rider_name, ru.phone AS rider_phone, rd.user_id AS rider_user_id,
              v.plate_number, v.moto_type, v.brand, v.model, v.color
       FROM rides ri
       JOIN users pu ON pu.id = ri.passenger_id
       LEFT JOIN riders rd ON rd.id = ri.rider_id
       LEFT JOIN users ru ON ru.id = rd.user_id
       LEFT JOIN vehicles v ON v.id = ri.vehicle_id
       WHERE ri.id = ?`,
      [req.params.id]
    );
    if (!ride) return fail(res, 'Trip not found', 404);
    const reviews = await query(
      `SELECT rt.*, fu.full_name AS from_name, tu.full_name AS to_name
       FROM ratings rt
       JOIN users fu ON fu.id = rt.from_user_id
       JOIN users tu ON tu.id = rt.to_user_id
       WHERE rt.ride_id = ?
       ORDER BY rt.created_at DESC`,
      [ride.id]
    );
    const movements = await query(
      `SELECT id, lat, lng, speed_kmh, heading, recorded_at
       FROM ride_locations WHERE ride_id = ? ORDER BY recorded_at ASC LIMIT 800`,
      [ride.id]
    );
    let route_coordinates = [];
    try {
      const raw = ride.route_coordinates;
      if (Array.isArray(raw)) route_coordinates = raw;
      else if (typeof raw === 'string' && raw.trim()) route_coordinates = JSON.parse(raw);
    } catch {
      route_coordinates = [];
    }
    return ok(res, { ride, reviews, movements, route_coordinates });
  } catch (err) {
    console.error('getRideDetail', err);
    return fail(res, 'Failed to load trip', 500);
  }
}

async function userHistory(req, res) {
  try {
    const [user] = await query(
      `SELECT id, full_name, phone, email, role, is_active, admin_free_access, free_until, created_at
       FROM users WHERE id = ? AND deleted_at IS NULL`,
      [req.params.id]
    );
    if (!user) return fail(res, 'User not found', 404);
    const { page, limit, offset } = pageParams(req);
    const status = String(req.query.status || 'all');
    const q = String(req.query.q || '').trim();
    req.query.user_id = user.id;
    req.query.status = status;
    req.query.page = page;
    req.query.limit = limit;

    let rideWhere = '';
    const rideParams = [user.id, user.id];
    if (status === 'incomplete') {
      rideWhere = ` AND ri.status IN ('cancelled','no_rider')`;
    } else if (status && status !== 'all') {
      rideWhere = ' AND ri.status = ?';
      rideParams.push(status);
    }
    if (q) {
      rideParams.push(like(q), like(q), like(q), like(q));
    }
    const dates = sqlDateFilter(req.query, 'ri.created_at');
    rideParams.push(...dates.params);
    const searchSql = q
      ? ` AND (pu.full_name LIKE ? OR ru.full_name LIKE ? OR IFNULL(ri.pickup_address,"") LIKE ? OR IFNULL(ri.dropoff_address,"") LIKE ?)`
      : '';
    const [{ total }] = await query(
      `SELECT COUNT(*) AS total FROM rides ri
       JOIN users pu ON pu.id = ri.passenger_id
       LEFT JOIN riders rd ON rd.id = ri.rider_id
       LEFT JOIN users ru ON ru.id = rd.user_id
       WHERE (ri.passenger_id = ? OR rd.user_id = ?) ${rideWhere}${searchSql}${dates.sql}`,
      rideParams
    );
    const trips = await query(
      `SELECT ri.id, ri.status, ri.pickup_address, ri.dropoff_address, ri.estimated_price, ri.final_price,
              ri.distance_km, ri.created_at, ri.started_at, ri.completed_at, ri.route_coordinates,
              pu.full_name AS passenger_name, ru.full_name AS rider_name,
              (SELECT COUNT(*) FROM ride_locations rl WHERE rl.ride_id = ri.id) AS movement_count,
              (SELECT AVG(score) FROM ratings rt WHERE rt.ride_id = ri.id) AS review_avg
       FROM rides ri
       JOIN users pu ON pu.id = ri.passenger_id
       LEFT JOIN riders rd ON rd.id = ri.rider_id
       LEFT JOIN users ru ON ru.id = rd.user_id
       WHERE (ri.passenger_id = ? OR rd.user_id = ?) ${rideWhere}${searchSql}${dates.sql}
       ORDER BY ri.created_at DESC
       ${limitSql(limit, offset)}`,
      rideParams
    );
    const reviews = await query(
      `SELECT rt.*, fu.full_name AS from_name, tu.full_name AS to_name, ri.status AS ride_status
       FROM ratings rt
       JOIN users fu ON fu.id = rt.from_user_id
       JOIN users tu ON tu.id = rt.to_user_id
       LEFT JOIN rides ri ON ri.id = rt.ride_id
       WHERE rt.from_user_id = ? OR rt.to_user_id = ?
       ORDER BY rt.created_at DESC LIMIT 20`,
      [user.id, user.id]
    );
    return ok(res, {
      user,
      trips,
      reviews,
      page,
      limit,
      total: Number(total) || 0,
      pages: Math.max(1, Math.ceil((Number(total) || 0) / limit)),
    });
  } catch (err) {
    console.error('userHistory', err);
    return fail(res, 'Failed to load history', 500);
  }
}

async function listReviews(req, res) {
  try {
    const { page, limit, offset } = pageParams(req);
    const q = String(req.query.q || '').trim();
    const params = [];
    let where = '1=1';
    if (q) {
      where += ' AND (fu.full_name LIKE ? OR tu.full_name LIKE ? OR IFNULL(rt.comment,"") LIKE ?)';
      params.push(like(q), like(q), like(q));
    }
    const dates = sqlDateFilter(req.query, 'rt.created_at');
    where += dates.sql;
    params.push(...dates.params);
    const [{ total }] = await query(
      `SELECT COUNT(*) AS total
       FROM ratings rt
       JOIN users fu ON fu.id = rt.from_user_id
       JOIN users tu ON tu.id = rt.to_user_id
       WHERE ${where}`,
      params
    );
    const reviews = await query(
      `SELECT rt.*, fu.full_name AS from_name, fu.role AS from_role,
              tu.full_name AS to_name, tu.role AS to_role,
              ri.status AS ride_status, ri.pickup_address, ri.dropoff_address
       FROM ratings rt
       JOIN users fu ON fu.id = rt.from_user_id
       JOIN users tu ON tu.id = rt.to_user_id
       LEFT JOIN rides ri ON ri.id = rt.ride_id
       WHERE ${where}
       ORDER BY rt.created_at DESC
       ${limitSql(limit, offset)}`,
      params
    );
    return ok(res, {
      reviews,
      page,
      limit,
      total: Number(total) || 0,
      pages: Math.max(1, Math.ceil((Number(total) || 0) / limit)),
    });
  } catch (err) {
    console.error('listReviews', err);
    return fail(res, 'Failed to list reviews', 500);
  }
}

async function listPlans(req, res) {
  try {
    const { page, limit, offset } = pageParams(req);
    const q = String(req.query.q || '').trim();
    let where = '1=1';
    const params = [];
    if (q) {
      where += ' AND (name LIKE ? OR IFNULL(description,"") LIKE ?)';
      params.push(like(q), like(q));
    }
    const [{ total }] = await query(
      `SELECT COUNT(*) AS total FROM subscription_plans WHERE ${where}`,
      params
    );
    const plans = await query(
      `SELECT * FROM subscription_plans WHERE ${where} ORDER BY is_active DESC, id DESC ${limitSql(limit, offset)}`,
      params
    );
    return ok(res, {
      plans,
      page,
      limit,
      total: Number(total) || 0,
      pages: Math.max(1, Math.ceil((Number(total) || 0) / limit)),
    });
  } catch (err) {
    return fail(res, 'Failed to list plans', 500);
  }
}

async function createPlan(req, res) {
  try {
    if (req.user.role !== 'admin') return fail(res, 'Only admin can create plans', 403);
    const name = String(req.body.name || '').trim();
    const amount = Number(req.body.amount);
    const duration_days = parseInt(req.body.duration_days, 10) || 30;
    const audience = ['rider', 'passenger', 'manager', 'all'].includes(req.body.audience)
      ? req.body.audience
      : 'rider';
    if (!name) return fail(res, 'Plan name is required', 400);
    if (!Number.isFinite(amount) || amount < 0) return fail(res, 'Amount is required', 400);
    const result = await query(
      `INSERT INTO subscription_plans (name, audience, amount, duration_days, description, is_active)
       VALUES (?, ?, ?, ?, ?, 1)`,
      [name, audience, amount, duration_days, req.body.description || null]
    );
    return ok(res, { id: result.insertId }, 'Plan created', 201);
  } catch (err) {
    console.error('createPlan', err);
    return fail(res, 'Failed to create plan', 500);
  }
}

async function updatePlan(req, res) {
  try {
    if (req.user.role !== 'admin') return fail(res, 'Only admin can edit plans', 403);
    const [plan] = await query('SELECT * FROM subscription_plans WHERE id = ?', [req.params.id]);
    if (!plan) return fail(res, 'Plan not found', 404);
    await query(
      `UPDATE subscription_plans
       SET name = ?, audience = ?, amount = ?, duration_days = ?, description = ?, is_active = ?
       WHERE id = ?`,
      [
        req.body.name ?? plan.name,
        req.body.audience ?? plan.audience,
        req.body.amount != null ? Number(req.body.amount) : plan.amount,
        req.body.duration_days != null ? parseInt(req.body.duration_days, 10) : plan.duration_days,
        req.body.description ?? plan.description,
        req.body.is_active == null ? plan.is_active : req.body.is_active ? 1 : 0,
        plan.id,
      ]
    );
    return ok(res, {}, 'Plan updated');
  } catch (err) {
    return fail(res, 'Failed to update plan', 500);
  }
}

async function deletePlan(req, res) {
  try {
    if (req.user.role !== 'admin') return fail(res, 'Only admin can delete plans', 403);
    await query('UPDATE subscription_plans SET is_active = 0 WHERE id = ?', [req.params.id]);
    return ok(res, {}, 'Plan deactivated');
  } catch (err) {
    return fail(res, 'Failed to delete plan', 500);
  }
}

async function assignPlan(req, res) {
  try {
    if (req.user.role !== 'admin') return fail(res, 'Only admin can assign plans', 403);
    const [user] = await query('SELECT * FROM users WHERE id = ? AND deleted_at IS NULL', [
      req.params.id,
    ]);
    if (!user) return fail(res, 'User not found', 404);
    const [plan] = await query('SELECT * FROM subscription_plans WHERE id = ? AND is_active = 1', [
      req.body.plan_id,
    ]);
    if (!plan) return fail(res, 'Plan not found', 404);
    const free = !!req.body.free;
    const startsAt = new Date();
    const endsAt = new Date();
    endsAt.setDate(endsAt.getDate() + Number(plan.duration_days || 30));
    const planType = plan.audience === 'passenger' ? 'passenger_premium' : 'rider_monthly';
    try {
      await query(
        `INSERT INTO subscriptions (user_id, plan_type, amount, starts_at, ends_at, status, plan_id, is_comp)
         VALUES (?, ?, ?, ?, ?, 'active', ?, ?)`,
        [user.id, planType, free ? 0 : plan.amount, startsAt, endsAt, plan.id, free ? 1 : 0]
      );
    } catch {
      await query(
        `INSERT INTO subscriptions (user_id, plan_type, amount, starts_at, ends_at, status)
         VALUES (?, ?, ?, ?, ?, 'active')`,
        [user.id, planType, free ? 0 : plan.amount, startsAt, endsAt]
      );
    }
    if (user.role === 'rider') {
      await query(
        `UPDATE riders SET subscription_status = 'active', subscription_expires_at = ?, admin_free_access = ?
         WHERE user_id = ?`,
        [endsAt, free ? 1 : 0, user.id]
      );
    }
    if (free) {
      await query('UPDATE users SET admin_free_access = 1, free_until = ? WHERE id = ?', [
        endsAt,
        user.id,
      ]);
    }
    await notifyUser(
      user.id,
      free ? 'Free plan assigned' : 'Subscription plan assigned',
      `${plan.name} is active until ${endsAt.toISOString().slice(0, 10)}.`,
      'subscription',
      { plan_id: plan.id }
    );
    return ok(res, { ends_at: endsAt }, 'Plan assigned');
  } catch (err) {
    console.error('assignPlan', err);
    return fail(res, 'Failed to assign plan', 500);
  }
}

async function listPayments(req, res) {
  try {
    const { page, limit, offset } = pageParams(req);
    const status = req.query.status || 'all';
    const q = String(req.query.q || '').trim();
    const params = [status, status];
    let extra = '';
    if (q) {
      extra += ' AND (u.full_name LIKE ? OR u.phone LIKE ? OR IFNULL(u.email,"") LIKE ?)';
      params.push(like(q), like(q), like(q));
    }
    const dates = sqlDateFilter(req.query, 'p.created_at');
    extra += dates.sql;
    params.push(...dates.params);
    const [{ total }] = await query(
      `SELECT COUNT(*) AS total FROM payments p
       JOIN users u ON u.id = p.user_id
       WHERE p.purpose = 'rider_subscription' AND (? = 'all' OR p.status = ?)${extra}`,
      params
    );
    const payments = await query(
      `SELECT p.*, u.full_name, u.phone, u.email,
              r.id AS rider_id, r.is_verified, r.subscription_status, r.subscription_expires_at
       FROM payments p
       JOIN users u ON u.id = p.user_id
       LEFT JOIN riders r ON r.user_id = p.user_id
       WHERE p.purpose = 'rider_subscription' AND (? = 'all' OR p.status = ?)${extra}
       ORDER BY CASE WHEN p.status = 'pending' THEN 0 ELSE 1 END, p.created_at DESC
       ${limitSql(limit, offset)}`,
      params
    );
    return ok(res, {
      payments,
      page,
      limit,
      total: Number(total) || 0,
      pages: Math.max(1, Math.ceil((Number(total) || 0) / limit)),
    });
  } catch (err) {
    return fail(res, 'Failed to list payments', 500);
  }
}

const ADMIN_DOC_FIELDS = {
  avatar: { table: 'users', column: 'avatar_url' },
  national_id: { table: 'riders', column: 'national_id_photo_url' },
  license: { table: 'riders', column: 'license_photo_url' },
  insurance: { table: 'riders', column: 'insurance_doc_url' },
  moto: { table: 'riders', column: 'moto_doc_url' },
  support: { table: 'riders', column: 'support_doc_url' },
};

async function uploadUserDocument(req, res) {
  try {
    const userId = Number(req.params.id);
    const kind = String(req.body.kind || req.query.kind || '').toLowerCase();
    if (!req.file) return fail(res, 'No document selected', 400);
    const spec = ADMIN_DOC_FIELDS[kind];
    if (!spec) {
      return fail(res, 'kind must be avatar, national_id, license, insurance, moto, or support', 400);
    }

    const [target] = await query('SELECT id, role FROM users WHERE id = ? AND deleted_at IS NULL', [userId]);
    if (!target) return fail(res, 'User not found', 404);
    if (kind !== 'avatar' && target.role !== 'rider') {
      return fail(res, 'These documents are for moto riders', 400);
    }
    if (!canManageRole(req.user, target.role, 'edit')) {
      return fail(res, 'You cannot edit this user', 403);
    }

    const url = publicUploadUrl(req.file.filename);
    if (spec.table === 'users') {
      await query(`UPDATE users SET ${spec.column} = ? WHERE id = ?`, [url, userId]);
    } else {
      const [rider] = await query('SELECT id, national_id FROM riders WHERE user_id = ?', [userId]);
      if (!rider) return fail(res, 'Rider profile not found', 404);
      if (kind === 'national_id') {
        if (!String(rider.national_id || '').trim()) {
          try {
            fs.unlinkSync(req.file.path);
          } catch {
            /* ignore */
          }
          return fail(res, 'Type the national ID number first, then upload the ID photo.', 400);
        }
        const hash = fileSha256(req.file.path);
        const dupFile = await findDuplicateNidFile(hash, userId);
        if (dupFile) {
          try {
            fs.unlinkSync(req.file.path);
          } catch {
            /* ignore */
          }
          return fail(res, dupFile.message, 409);
        }
        try {
          await query(`UPDATE riders SET ${spec.column} = ?, national_id_file_hash = ? WHERE id = ?`, [
            url,
            hash,
            rider.id,
          ]);
        } catch {
          await query(`UPDATE riders SET ${spec.column} = ? WHERE id = ?`, [url, rider.id]);
        }
      } else {
        await query(`UPDATE riders SET ${spec.column} = ? WHERE id = ?`, [url, rider.id]);
      }
      if (kind === 'support') {
        await query('UPDATE users SET support_doc_url = ? WHERE id = ?', [url, userId]);
      }
    }
    return ok(res, { url, kind }, 'Document uploaded');
  } catch (err) {
    console.error('uploadUserDocument', err);
    return fail(res, err.message || 'Upload failed', 500);
  }
}

module.exports = {
  listUsers,
  getUser,
  createUser,
  uploadUserDocument,
  updateUser,
  resetUserPassword,
  setUserActive,
  deleteUser,
  setFreeAccess,
  listRiders,
  listRides,
  getRideDetail,
  userHistory,
  listReviews,
  listPlans,
  createPlan,
  updatePlan,
  deletePlan,
  assignPlan,
  listPayments,
  PAGE_SIZE,
};
