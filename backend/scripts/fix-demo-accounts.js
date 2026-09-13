require('dotenv').config();
const { query } = require('../src/config/db');

(async () => {
  // Ensure demo accounts have emails for email+password login
  await query(`UPDATE users SET email = 'rider@kigalimoto.rw' WHERE phone = '250780000004'`);
  await query(`UPDATE users SET email = 'rider2@kigalimoto.rw' WHERE phone = '250780000005'`);
  await query(`UPDATE users SET email = 'rider3@kigalimoto.rw' WHERE phone = '250780000006'`);
  await query(
    `UPDATE users SET email = 'passenger@kigalimoto.rw' WHERE phone = '250780000003' AND (email IS NULL OR email = '')`
  );

  // Keep verified demo riders online with Kigali location + active trial
  await query(
    `UPDATE riders
     SET is_verified = 1,
         is_online = 1,
         subscription_expires_at = DATE_ADD(NOW(), INTERVAL 30 DAY),
         current_lat = COALESCE(current_lat, -1.9441),
         current_lng = COALESCE(current_lng, 30.0619),
         last_location_at = NOW()
     WHERE user_id IN (
       SELECT id FROM users WHERE phone IN ('250780000004','250780000005','250780000006')
     )`
  );

  // Normalize a few broken phones that look like emails
  await query(
    `UPDATE users SET phone = '250780000010'
     WHERE id = 10 AND phone LIKE '%@%'`
  );

  console.log('Demo accounts fixed');
  process.exit(0);
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
