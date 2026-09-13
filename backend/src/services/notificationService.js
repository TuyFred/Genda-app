const { query } = require('../config/db');
const { sendEmail } = require('./emailService');
const { brandedEmail } = require('./emailTemplates');

function escapeHtml(value) {
  return String(value || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

async function createNotification(userId, title, body, type, data = {}) {
  await query(
    `INSERT INTO notifications (user_id, title, body, type, data_json) VALUES (?, ?, ?, ?, ?)`,
    [userId, title, body, type, JSON.stringify(data)]
  );
}

async function notifyUser(userId, title, body, type, data = {}, html, options = {}) {
  const inapp = options.inapp !== false;
  const email = options.email !== false;
  if (inapp) {
    await createNotification(userId, title, body, type, data);
  }
  if (!email) return;
  const [user] = await query('SELECT email, full_name FROM users WHERE id = ?', [userId]);
  if (user?.email) {
    try {
      await sendEmail({
        to: user.email,
        subject: title,
        html:
          html ||
          brandedEmail({
            title,
            preheader: body,
            heading: title,
            bodyHtml: `<p style="margin:0;font-size:15px;line-height:1.65;color:#1A1D26;">${escapeHtml(body)}</p>`,
          }),
        text: body,
      });
    } catch (err) {
      console.warn('Brevo notification email failed', err.message || err);
    }
  }
}

module.exports = { createNotification, notifyUser };
