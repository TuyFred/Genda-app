const { query } = require('../config/db');
const { ok, fail } = require('../utils/response');
const { notifyUser } = require('../services/notificationService');

function parseJson(value) {
  if (!value) return {};
  if (typeof value === 'object') return value;
  try {
    return JSON.parse(value);
  } catch {
    return {};
  }
}

async function recipientUsers(audience, targetUserId) {
  if (audience === 'user') {
    const rows = await query(
      `SELECT id, full_name, email, role FROM users WHERE id = ? AND deleted_at IS NULL AND is_active = 1`,
      [targetUserId]
    );
    return rows;
  }
  const role = audience === 'passengers' ? 'passenger' : 'rider';
  return query(
    `SELECT id, full_name, email, role FROM users
     WHERE role = ? AND deleted_at IS NULL AND is_active = 1`,
    [role]
  );
}

async function sendBroadcast(req, res) {
  try {
    const audience = String(req.body.audience || '').toLowerCase();
    const title = String(req.body.title || '').trim();
    const body = String(req.body.body || '').trim();
    const sendInapp = req.body.send_inapp !== false && req.body.send_inapp !== 0;
    const sendEmail = !!req.body.send_email;
    const targetUserId = req.body.user_id ? Number(req.body.user_id) : null;

    if (!['riders', 'passengers', 'user'].includes(audience)) {
      return fail(res, 'Choose riders, passengers, or one user', 400);
    }
    if (audience === 'user' && !targetUserId) return fail(res, 'Select a user', 400);
    if (!title || !body) return fail(res, 'Title and message are required', 400);
    if (!sendInapp && !sendEmail) return fail(res, 'Choose in-app message, email, or both', 400);

    const recipients = await recipientUsers(audience, targetUserId);
    if (!recipients.length) return fail(res, 'No recipients found', 404);

    const allowReply =
      audience === 'riders' || (audience === 'user' && recipients[0]?.role === 'rider');

    const result = await query(
      `INSERT INTO admin_broadcasts
       (from_user_id, audience, target_user_id, send_inapp, send_email, allow_reply, title, body)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        req.user.id,
        audience,
        audience === 'user' ? targetUserId : null,
        sendInapp ? 1 : 0,
        sendEmail ? 1 : 0,
        allowReply ? 1 : 0,
        title.slice(0, 150),
        body,
      ]
    );
    const broadcastId = result.insertId;

    let sent = 0;
    for (const u of recipients) {
      await notifyUser(
        u.id,
        title.slice(0, 150),
        body.slice(0, 2000),
        'admin_message',
        { broadcast_id: broadcastId, allow_reply: allowReply },
        undefined,
        { inapp: sendInapp, email: sendEmail }
      );
      sent += 1;
    }

    return ok(
      res,
      { id: broadcastId, sent, allow_reply: allowReply },
      `Sent to ${sent} ${audience === 'user' ? 'person' : audience}`
    );
  } catch (err) {
    console.error('sendBroadcast', err);
    return fail(res, err.message || 'Failed to send message', 500);
  }
}

async function listBroadcasts(req, res) {
  try {
    const rows = await query(
      `SELECT b.*, u.full_name AS from_name,
              (SELECT COUNT(*) FROM admin_message_replies r WHERE r.broadcast_id = b.id) AS reply_count
       FROM admin_broadcasts b
       LEFT JOIN users u ON u.id = b.from_user_id
       ORDER BY b.created_at DESC
       LIMIT 50`
    );
    return ok(res, { messages: rows });
  } catch (err) {
    return fail(res, 'Failed to load messages', 500);
  }
}

async function getBroadcast(req, res) {
  try {
    const [broadcast] = await query(
      `SELECT b.*, u.full_name AS from_name FROM admin_broadcasts b
       LEFT JOIN users u ON u.id = b.from_user_id
       WHERE b.id = ?`,
      [req.params.id]
    );
    if (!broadcast) return fail(res, 'Message not found', 404);
    const replies = await query(
      `SELECT r.*, u.full_name, u.phone, u.role
       FROM admin_message_replies r
       JOIN users u ON u.id = r.user_id
       WHERE r.broadcast_id = ?
       ORDER BY r.created_at ASC`,
      [req.params.id]
    );
    return ok(res, { message: broadcast, replies });
  } catch (err) {
    return fail(res, 'Failed to load thread', 500);
  }
}

async function staffReply(req, res) {
  try {
    const body = String(req.body.body || '').trim();
    const userId = Number(req.body.user_id);
    if (!body || !userId) return fail(res, 'Reply text and user are required', 400);
    const [broadcast] = await query('SELECT * FROM admin_broadcasts WHERE id = ?', [req.params.id]);
    if (!broadcast) return fail(res, 'Message not found', 404);
    if (!broadcast.allow_reply) return fail(res, 'This message does not accept replies', 400);

    await query(
      `INSERT INTO admin_message_replies (broadcast_id, user_id, body, from_staff)
       VALUES (?, ?, ?, 1)`,
      [broadcast.id, req.user.id, body]
    );
    await notifyUser(
      userId,
      `GENDA: ${broadcast.title}`,
      body.slice(0, 2000),
      'admin_message',
      { broadcast_id: broadcast.id, allow_reply: true },
      undefined,
      { inapp: true, email: true }
    );
    return ok(res, {}, 'Reply sent');
  } catch (err) {
    return fail(res, 'Failed to reply', 500);
  }
}

async function userReply(req, res) {
  try {
    if (req.user.role !== 'rider') {
      return fail(res, 'Only moto riders can reply to admin messages', 403);
    }
    const body = String(req.body.body || '').trim();
    const broadcastId = Number(req.body.broadcast_id);
    if (!body || !broadcastId) return fail(res, 'Reply text is required', 400);
    const [broadcast] = await query('SELECT * FROM admin_broadcasts WHERE id = ?', [broadcastId]);
    if (!broadcast || !broadcast.allow_reply) {
      return fail(res, 'This message cannot be answered', 400);
    }

    await query(
      `INSERT INTO admin_message_replies (broadcast_id, user_id, body, from_staff)
       VALUES (?, ?, ?, 0)`,
      [broadcastId, req.user.id, body]
    );

    const [me] = await query('SELECT full_name FROM users WHERE id = ?', [req.user.id]);
    const staff = await query(`SELECT id FROM users WHERE role IN ('admin','manager') AND is_active = 1 AND deleted_at IS NULL`);
    for (const s of staff) {
      await notifyUser(
        s.id,
        `Reply from ${me?.full_name || 'rider'}`,
        body.slice(0, 2000),
        'admin_reply',
        { broadcast_id: broadcastId, from_user_id: req.user.id },
        undefined,
        { inapp: true, email: true }
      );
    }
    return ok(res, {}, 'Reply sent to GENDA admin');
  } catch (err) {
    return fail(res, 'Failed to send reply', 500);
  }
}

module.exports = { sendBroadcast, listBroadcasts, getBroadcast, staffReply, userReply, parseJson };
