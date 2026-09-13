require('dotenv').config();
const { query } = require('../src/config/db');

(async () => {
  const users = await query(
    'SELECT id, full_name, phone, email, role FROM users ORDER BY id'
  );
  const riders = await query(
    `SELECT id, user_id, is_verified, is_online, subscription_expires_at,
            current_lat, current_lng FROM riders`
  );
  console.log('USERS', JSON.stringify(users, null, 2));
  console.log('RIDERS', JSON.stringify(riders, null, 2));
  process.exit(0);
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
