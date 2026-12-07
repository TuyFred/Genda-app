const { query } = require('../config/db');
const { ok, fail } = require('../utils/response');
const { publicUploadUrl } = require('../middlewares/upload');
const { notifyUser } = require('../services/notificationService');
const { fileSha256, findDuplicateNidFile } = require('../utils/identity');
const fs = require('fs');

async function uploadAvatar(req, res) {
  try {
    if (!req.file) return fail(res, 'No image selected', 400);
    const mime = String(req.file.mimetype || '');
    if (!/^image\//i.test(mime)) {
      try {
        fs.unlinkSync(req.file.path);
      } catch {
        /* ignore */
      }
      return fail(res, 'Profile photo must be an image (JPG, PNG, or WEBP)', 400);
    }
    const url = publicUploadUrl(req.file.filename);
    await query('UPDATE users SET avatar_url = ? WHERE id = ?', [url, req.user.id]);
    const [user] = await query(
      'SELECT id, full_name, phone, email, role, avatar_url, support_doc_url FROM users WHERE id = ?',
      [req.user.id]
    );
    return ok(res, { url, user }, 'Profile photo updated');
  } catch (err) {
    console.error('uploadAvatar', err);
    return fail(res, err.message || 'Upload failed', 500);
  }
}

async function uploadSupportDoc(req, res) {
  try {
    if (!req.file) return fail(res, 'No document selected', 400);
    const url = publicUploadUrl(req.file.filename);
    await query('UPDATE users SET support_doc_url = ? WHERE id = ?', [url, req.user.id]);

    if (req.user.role === 'rider') {
      await query('UPDATE riders SET support_doc_url = ? WHERE user_id = ?', [url, req.user.id]);
    }

    const admins = await query(`SELECT id FROM users WHERE role IN ('admin','manager') AND is_active = 1`);
    for (const a of admins) {
      await notifyUser(
        a.id,
        'Support document uploaded',
        `User #${req.user.id} uploaded a support document.`,
        'support_doc',
        { user_id: req.user.id, url }
      );
    }

    return ok(res, { url }, 'Support document uploaded');
  } catch (err) {
    console.error('uploadSupportDoc', err);
    return fail(res, err.message || 'Upload failed', 500);
  }
}

const RIDER_DOC_FIELDS = {
  national_id: 'national_id_photo_url',
  license: 'license_photo_url',
  insurance: 'insurance_doc_url',
  moto: 'moto_doc_url',
  support: 'support_doc_url',
};

async function uploadRiderDocument(req, res) {
  try {
    if (req.user.role !== 'rider') return fail(res, 'Riders only', 403);
    if (!req.file) return fail(res, 'No document selected', 400);

    const kind = String(req.body.kind || req.query.kind || '').toLowerCase();
    const column = RIDER_DOC_FIELDS[kind];
    if (!column) {
      return fail(res, 'kind must be national_id, license, insurance, moto, or support', 400);
    }

    let rider;
    try {
      [rider] = await query(
        'SELECT id, is_verified, profile_edit_access FROM riders WHERE user_id = ?',
        [req.user.id]
      );
    } catch {
      [rider] = await query('SELECT id, is_verified FROM riders WHERE user_id = ?', [req.user.id]);
    }
    if (!rider) return fail(res, 'Rider profile not found', 404);

    const canEditDocs = !rider.is_verified || Number(rider.profile_edit_access) === 1;
    if (!canEditDocs && kind !== 'support') {
      return fail(res, 'Ask admin for access to change licence, ID or moto documents.', 403);
    }

    const url = publicUploadUrl(req.file.filename);
    if (kind === 'national_id') {
      const [profile] = await query('SELECT national_id FROM riders WHERE id = ?', [rider.id]);
      if (!String(profile?.national_id || '').trim()) {
        try {
          fs.unlinkSync(req.file.path);
        } catch {
          /* ignore */
        }
        return fail(res, 'Type and save your national ID number first, then upload the ID photo.', 400);
      }
      const hash = fileSha256(req.file.path);
      const dupFile = await findDuplicateNidFile(hash, req.user.id);
      if (dupFile) {
        try {
          fs.unlinkSync(req.file.path);
        } catch {
          /* ignore */
        }
        return fail(res, dupFile.message, 409);
      }
      try {
        await query(`UPDATE riders SET ${column} = ?, national_id_file_hash = ? WHERE id = ?`, [
          url,
          hash,
          rider.id,
        ]);
      } catch {
        await query(`UPDATE riders SET ${column} = ? WHERE id = ?`, [url, rider.id]);
      }
    } else {
      await query(`UPDATE riders SET ${column} = ? WHERE id = ?`, [url, rider.id]);
    }

    if (kind === 'support') {
      await query('UPDATE users SET support_doc_url = ? WHERE id = ?', [url, req.user.id]);
    }

    await query(
      `UPDATE riders SET verification_note = COALESCE(verification_note, '') WHERE id = ?`,
      [rider.id]
    );

    const admins = await query(`SELECT id FROM users WHERE role IN ('admin','manager') AND is_active = 1`);
    for (const a of admins) {
      await notifyUser(
        a.id,
        'Rider document uploaded',
        `Rider #${req.user.id} uploaded ${kind.replace('_', ' ')} document.`,
        'rider_doc',
        { rider_id: rider.id, kind, url }
      );
    }

    // Changing required docs after verify → re-approval (keep force-duty offline until re-approved)
    if (rider.is_verified && kind !== 'support') {
      try {
        await query(
          `UPDATE riders
           SET is_verified = 0, is_online = 0, admin_force_duty = 0, profile_edit_access = 0,
               profile_edit_requested_at = NULL,
               verification_note = 'Document updated — awaiting admin re-approval'
           WHERE id = ?`,
          [rider.id]
        );
      } catch {
        try {
          await query(
            `UPDATE riders
             SET is_verified = 0, is_online = 0, profile_edit_access = 0,
                 profile_edit_requested_at = NULL,
                 verification_note = 'Document updated — awaiting admin re-approval'
             WHERE id = ?`,
            [rider.id]
          );
        } catch {
          /* older databases */
        }
      }
    }

    // Fresh rider row AFTER status updates (client must not see stale verified/online)
    let updated;
    try {
      const [row] = await query(
        `SELECT r.*, v.plate_number, v.moto_type, v.id AS vehicle_id
         FROM riders r
         LEFT JOIN vehicles v ON v.rider_id = r.id AND v.is_active = 1
         WHERE r.id = ?`,
        [rider.id]
      );
      updated = row;
    } catch {
      const [row] = await query('SELECT * FROM riders WHERE id = ?', [rider.id]);
      updated = row;
    }

    // If already verified (or force-duty) and docs now complete → auto On duty when GPS known
    try {
      const { docsReady } = require('../services/riderEligibilityService');
      const { tryAutoOnlineRider } = require('../services/riderOnlineService');
      if (
        updated &&
        (Number(updated.is_verified) === 1 || Number(updated.admin_force_duty) === 1) &&
        docsReady(updated, { plate_number: updated.plate_number })
      ) {
        const auto = await tryAutoOnlineRider(rider.id, {
          io: req.app.get('io'),
          requireGps: false,
        });
        if (auto?.ok && auto.rider) {
          updated = { ...updated, ...auto.rider, is_online: 1 };
        }
      }
    } catch (autoErr) {
      console.warn('uploadRiderDocument auto-online', autoErr?.message || autoErr);
    }

    return ok(res, { url, kind, rider: updated }, 'Document uploaded');
  } catch (err) {
    console.error('uploadRiderDocument', err);
    return fail(res, err.message || 'Upload failed', 500);
  }
}

async function getMyDocuments(req, res) {
  try {
    const [user] = await query(
      'SELECT id, full_name, phone, email, role, avatar_url, support_doc_url FROM users WHERE id = ?',
      [req.user.id]
    );
    let riderDocs = null;
    if (user.role === 'rider') {
      try {
        const [r] = await query(
          `SELECT r.id, r.national_id, r.license_number, r.national_id_photo_url, r.license_photo_url,
                  r.moto_doc_url, r.insurance_doc_url, r.support_doc_url, r.is_verified, r.verification_note, r.moto_info,
                  r.subscription_status, r.subscription_expires_at, r.is_online,
                  r.profile_edit_access, r.profile_edit_requested_at, r.profile_edit_note,
                  v.plate_number, v.moto_type, v.id AS vehicle_id
           FROM riders r
           LEFT JOIN vehicles v ON v.rider_id = r.id AND v.is_active = 1
           WHERE r.user_id = ?`,
          [req.user.id]
        );
        riderDocs = r || null;
      } catch {
        const [r] = await query(
          `SELECT r.id, r.national_id, r.license_number, r.national_id_photo_url, r.license_photo_url,
                  r.moto_doc_url, r.support_doc_url, r.is_verified, r.verification_note, r.moto_info,
                  r.subscription_status, r.subscription_expires_at, r.is_online,
                  v.plate_number, v.moto_type, v.id AS vehicle_id
           FROM riders r
           LEFT JOIN vehicles v ON v.rider_id = r.id AND v.is_active = 1
           WHERE r.user_id = ?`,
          [req.user.id]
        );
        riderDocs = r || null;
      }
    }
    return ok(res, { user, rider: riderDocs });
  } catch (err) {
    return fail(res, 'Failed to load documents', 500);
  }
}

module.exports = {
  uploadAvatar,
  uploadSupportDoc,
  uploadRiderDocument,
  getMyDocuments,
};
