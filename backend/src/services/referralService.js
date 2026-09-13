const { query, getConnection } = require('../config/db');
const config = require('../config');

/**
 * Referral rules:
 * - Each referred user = 100 RWF
 * - Payout starts when referrer reaches 10 people (= 1000 RWF)
 */
async function processReferral(referrerId, referredId) {
  const reward = config.pricing.referralRewardPerUser;
  const minUsers = config.pricing.referralMinUsers;

  await query(
    `INSERT INTO referrals (referrer_id, referred_id, reward_amount, status)
     VALUES (?, ?, ?, 'pending')`,
    [referrerId, referredId, reward]
  );

  await query(
    `UPDATE users SET referral_count = referral_count + 1 WHERE id = ?`,
    [referrerId]
  );

  const [user] = await query('SELECT referral_count, referral_earnings FROM users WHERE id = ?', [
    referrerId,
  ]);

  if (user && user.referral_count >= minUsers) {
    // Qualify all pending referrals and credit wallet once threshold is hit
    const pending = await query(
      `SELECT id, reward_amount FROM referrals
       WHERE referrer_id = ? AND status = 'pending'`,
      [referrerId]
    );

    if (pending.length) {
      const total = pending.reduce((sum, r) => sum + Number(r.reward_amount), 0);
      const conn = await getConnection();
      try {
        await conn.beginTransaction();
        await conn.execute(
          `UPDATE referrals SET status = 'qualified' WHERE referrer_id = ? AND status = 'pending'`,
          [referrerId]
        );
        await conn.execute(
          `UPDATE users
           SET referral_earnings = referral_earnings + ?, wallet_balance = wallet_balance + ?
           WHERE id = ?`,
          [total, total, referrerId]
        );
        await conn.execute(
          `UPDATE referrals SET status = 'paid' WHERE referrer_id = ? AND status = 'qualified'`,
          [referrerId]
        );
        await conn.commit();
      } catch (err) {
        await conn.rollback();
        throw err;
      } finally {
        conn.release();
      }
    }
  }
}

module.exports = { processReferral };
