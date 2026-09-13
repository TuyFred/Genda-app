const { query } = require('../config/db');
const { ok, fail } = require('../utils/response');
const config = require('../config');

/** Passenger premium: 500 RWF/month for more features after free month */
async function subscribePassengerPremium(req, res) {
  return fail(res, 'Passengers use GENDA free. No subscription is required.', 400);
}

async function referralStats(req, res) {
  try {
    const [user] = await query(
      `SELECT referral_code, referral_count, referral_earnings, wallet_balance
       FROM users WHERE id = ?`,
      [req.user.id]
    );
    const referrals = await query(
      `SELECT r.*, u.full_name, u.phone, u.created_at AS joined_at
       FROM referrals r
       JOIN users u ON u.id = r.referred_id
       WHERE r.referrer_id = ?
       ORDER BY r.created_at DESC`,
      [req.user.id]
    );

    const remaining = Math.max(0, config.pricing.referralMinUsers - (user?.referral_count || 0));

    return ok(res, {
      referral_code: user.referral_code,
      referral_count: user.referral_count,
      referral_earnings: user.referral_earnings,
      wallet_balance: user.wallet_balance,
      reward_per_user: config.pricing.referralRewardPerUser,
      min_users_to_earn: config.pricing.referralMinUsers,
      remaining_to_unlock: remaining,
      note:
        remaining > 0
          ? `Invite ${remaining} more people to unlock referral payout (100 RWF each, min 10 = 1000 RWF).`
          : 'Referral payout unlocked. Earnings credited to wallet.',
      referrals,
    });
  } catch (err) {
    return fail(res, 'Failed to load referral stats', 500);
  }
}

module.exports = { subscribePassengerPremium, referralStats };
