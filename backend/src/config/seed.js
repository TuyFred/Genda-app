/**
 * Seed demo users for KigaliMoto
 * Run: npm run seed  (after importing schema.sql)
 */
require('dotenv').config();
const { query, pool } = require('./db');
const { hashPassword, generateReferralCode } = require('../utils/helpers');

async function seedIfEmpty() {
  const [admin] = await query('SELECT id FROM users WHERE role = ? LIMIT 1', ['admin']);
  if (admin) {
    console.log('Seed skipped — users already exist');
    return false;
  }
  await seedData();
  return true;
}

async function seedData() {
  console.log('Seeding KigaliMoto...');

  const password = await hashPassword('password123');
  const freeUntil = new Date();
  freeUntil.setDate(freeUntil.getDate() + 14);

  // Admin
  await query(
    `INSERT IGNORE INTO users (id, full_name, phone, email, password_hash, role, referral_code, free_until)
     VALUES (1, 'System Admin', '250780000001', 'admin@kigalimoto.rw', ?, 'admin', 'ADMIN001', ?)`,
    [password, freeUntil]
  );

  // Manager
  await query(
    `INSERT IGNORE INTO users (id, full_name, phone, email, password_hash, role, referral_code, free_until)
     VALUES (2, 'Ops Manager', '250780000002', 'manager@kigalimoto.rw', ?, 'manager', 'MGR0001', ?)`,
    [password, freeUntil]
  );

  // Passenger
  await query(
    `INSERT IGNORE INTO users (id, full_name, phone, email, password_hash, role, referral_code, free_until)
     VALUES (3, 'Jean Passenger', '250780000003', 'passenger@kigalimoto.rw', ?, 'passenger', 'PASS001', ?)`,
    [password, freeUntil]
  );

  // Riders around Kigali (Kimironko / Remera area approx)
  const riders = [
    { id: 4, name: 'Eric Motari', phone: '250780000004', lat: -1.9441, lng: 30.1300, plate: 'RAD001A', type: 'fuel' },
    { id: 5, name: 'Alice Moto', phone: '250780000005', lat: -1.9500, lng: 30.1250, plate: 'RAD002B', type: 'electric' },
    { id: 6, name: 'Patrick Ride', phone: '250780000006', lat: -1.9480, lng: 30.1350, plate: 'RAD003C', type: 'new' },
  ];

  for (const r of riders) {
    await query(
      `INSERT IGNORE INTO users (id, full_name, phone, password_hash, role, referral_code, free_until)
       VALUES (?, ?, ?, ?, 'rider', ?, ?)`,
      [r.id, r.name, r.phone, password, generateReferralCode(r.name), freeUntil]
    );

    const trialEnd = new Date();
    trialEnd.setDate(trialEnd.getDate() + 14);

    await query(
      `INSERT IGNORE INTO riders (user_id, is_online, is_verified, subscription_status, subscription_expires_at, current_lat, current_lng, last_location_at)
       VALUES (?, 1, 1, 'trial', ?, ?, ?, NOW())`,
      [r.id, trialEnd, r.lat, r.lng]
    );

    const [rider] = await query('SELECT id FROM riders WHERE user_id = ?', [r.id]);
    if (rider) {
      await query(
        `INSERT IGNORE INTO vehicles (rider_id, plate_number, moto_type, brand, model, color)
         VALUES (?, ?, ?, 'TVS', 'HLX', 'Red')`,
        [rider.id, r.plate, r.type]
      );
    }
  }

  console.log('Seed complete.');
  console.log('Demo logins (password: password123):');
  console.log('  Admin:     250780000001');
  console.log('  Manager:   250780000002');
  console.log('  Passenger: 250780000003');
  console.log('  Rider:     250780000004 / 005 / 006');
}

async function seed() {
  await seedData();
  await pool.end();
}

if (require.main === module) {
  seed().catch((err) => {
    console.error(err);
    process.exit(1);
  });
}

module.exports = { seedIfEmpty, seedData };
