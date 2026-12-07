const express = require('express');
const { authenticate } = require('../middlewares/auth');
const { query } = require('../config/db');
const { ok, fail } = require('../utils/response');
const { userReply } = require('../controllers/adminMessagesController');

const router = express.Router();

router.get('/', authenticate, async (req, res) => {
  try {
    const rows = await query(
      `SELECT * FROM notifications WHERE user_id = ? ORDER BY created_at DESC LIMIT 50`,
      [req.user.id]
    );
    return ok(res, { notifications: rows });
  } catch (err) {
    return fail(res, 'Failed to load notifications', 500);
  }
});

router.get('/unread-count', authenticate, async (req, res) => {
  try {
    const [row] = await query(
      `SELECT COUNT(*) AS unread FROM notifications WHERE user_id = ? AND is_read = 0`,
      [req.user.id]
    );
    return ok(res, { unread: row?.unread || 0 });
  } catch (err) {
    return fail(res, 'Failed to load unread count', 500);
  }
});

router.patch('/read-all', authenticate, async (req, res) => {
  try {
    await query(`UPDATE notifications SET is_read = 1 WHERE user_id = ?`, [req.user.id]);
    return ok(res, {}, 'Marked as read');
  } catch (err) {
    return fail(res, 'Failed to update', 500);
  }
});

router.delete('/:id', authenticate, async (req, res) => {
  try {
    await query(`DELETE FROM notifications WHERE id = ? AND user_id = ?`, [req.params.id, req.user.id]);
    return ok(res, {}, 'Notification removed');
  } catch (err) {
    return fail(res, 'Failed to delete notification', 500);
  }
});

router.post('/reply', authenticate, userReply);

module.exports = router;
