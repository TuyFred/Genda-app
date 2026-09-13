const fs = require('fs');
const crypto = require('crypto');
const { query } = require('../config/db');
const { normalizeRwandaPhone } = require('./helpers');

function normalizeName(value) {
  return String(value || '')
    .trim()
    .replace(/\s+/g, ' ')
    .toLowerCase();
}

function normalizeNid(value) {
  return String(value || '')
    .replace(/[^a-zA-Z0-9]/g, '')
    .toUpperCase();
}

/**
 * Block a second account for the same person — including unused/inactive/deleted rows.
 */
async function findDuplicateAccount({ phone, email, full_name, national_id, excludeUserId } = {}) {
  const exclude = excludeUserId ? Number(excludeUserId) : 0;
  const phoneNorm = phone ? normalizeRwandaPhone(phone) : null;
  const emailNorm = email ? String(email).trim().toLowerCase() : null;
  const nameNorm = full_name ? normalizeName(full_name) : '';
  const nidNorm = national_id ? normalizeNid(national_id) : '';

  if (phoneNorm) {
    const rows = await query(
      `SELECT id, full_name, phone, email, role, is_active, IFNULL(email_verified, 1) AS email_verified
       FROM users WHERE (phone = ? OR phone = ?) AND id <> ? LIMIT 1`,
      [phoneNorm, String(phone).trim(), exclude]
    );
    if (rows[0]) {
      return {
        user: rows[0],
        field: 'phone',
        message: 'This phone number already has a GENDA account. Sign in instead — even unused accounts stay registered.',
      };
    }
  }

  if (emailNorm) {
    const rows = await query(
      `SELECT id, full_name, phone, email, role, is_active, IFNULL(email_verified, 1) AS email_verified
       FROM users WHERE email IS NOT NULL AND LOWER(email) = ? AND id <> ? LIMIT 1`,
      [emailNorm, exclude]
    );
    if (rows[0]) {
      return {
        user: rows[0],
        field: 'email',
        message: 'This email already has a GENDA account. Sign in instead — even unused accounts stay registered.',
      };
    }
  }

  const nameWords = nameNorm.split(' ').filter(Boolean);
  if (nameWords.length >= 2) {
    const rows = await query(
      `SELECT id, full_name, phone, email, role, is_active, IFNULL(email_verified, 1) AS email_verified
       FROM users WHERE LOWER(TRIM(full_name)) = ? AND id <> ? LIMIT 1`,
      [nameNorm, exclude]
    );
    if (rows[0]) {
      return {
        user: rows[0],
        field: 'full_name',
        message: 'This full name already has a GENDA account. Sign in instead — one person may only have one account.',
      };
    }
  }

  if (nidNorm.length >= 5) {
    const rows = await query(
      `SELECT u.id, u.full_name, u.phone, u.email, u.role, u.is_active, r.national_id
       FROM riders r
       JOIN users u ON u.id = r.user_id
       WHERE REPLACE(REPLACE(REPLACE(REPLACE(UPPER(IFNULL(r.national_id,'')), ' ', ''), '-', ''), '.', ''), '/', '') = ?
         AND u.id <> ?
       LIMIT 1`,
      [nidNorm, exclude]
    );
    if (rows[0]) {
      return {
        user: rows[0],
        field: 'national_id',
        message: 'This national ID is already registered to another rider. Each ID number can be used once.',
      };
    }
  }

  return null;
}

async function findUserByAnyId(id) {
  const n = Number(id);
  if (!n) return null;
  const rows = await query(
    `SELECT u.*
     FROM users u
     LEFT JOIN riders r ON r.user_id = u.id
     WHERE u.id = ? OR r.id = ? OR r.user_id = ?
     LIMIT 1`,
    [n, n, n]
  );
  return rows[0] || null;
}

function fileSha256(filePath) {
  const buf = fs.readFileSync(filePath);
  return crypto.createHash('sha256').update(buf).digest('hex');
}

async function findDuplicateNidFile(hash, excludeUserId) {
  if (!hash) return null;
  const exclude = excludeUserId ? Number(excludeUserId) : 0;
  try {
    const rows = await query(
      `SELECT u.id, u.full_name, r.id AS rider_id
       FROM riders r
       JOIN users u ON u.id = r.user_id
       WHERE r.national_id_file_hash = ?
         AND u.id <> ?
       LIMIT 1`,
      [hash, exclude]
    );
    if (rows[0]) {
      return {
        user: rows[0],
        field: 'national_id_file',
        message:
          'This national ID document is already used on another account. Each ID file can be uploaded once.',
      };
    }
  } catch {
    /* older databases without national_id_file_hash */
  }
  return null;
}

module.exports = {
  normalizeName,
  normalizeNid,
  findDuplicateAccount,
  findUserByAnyId,
  fileSha256,
  findDuplicateNidFile,
};
