const { pool, query } = require('./db');

async function columnExists(table, column) {
  const rows = await query(
    `SELECT COUNT(*) AS c FROM information_schema.COLUMNS
     WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = ? AND COLUMN_NAME = ?`,
    [table, column]
  );
  return Number(rows[0]?.c) > 0;
}

async function addColumnIfMissing(table, column, definition) {
  if (!(await columnExists(table, column))) {
    await query(`ALTER TABLE ${table} ADD COLUMN ${column} ${definition}`);
    console.log(`Added column ${table}.${column}`);
  }
}

/**
 * Verify MySQL is reachable and apply additive schema for Kigali Motors PRD.
 */
async function ensureDb() {
  const conn = await pool.getConnection();
  try {
    await conn.ping();
  } finally {
    conn.release();
  }

  await query(`
    CREATE TABLE IF NOT EXISTS password_resets (
      id INT AUTO_INCREMENT PRIMARY KEY,
      user_id INT NOT NULL,
      phone VARCHAR(20) NOT NULL,
      code VARCHAR(10) NOT NULL,
      expires_at DATETIME NOT NULL,
      used_at DATETIME NULL,
      created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
      FOREIGN KEY (user_id) REFERENCES users(id),
      INDEX idx_password_resets_phone (phone, used_at)
    ) ENGINE=InnoDB
  `);

  await query(`
    CREATE TABLE IF NOT EXISTS emergency_alerts (
      id INT AUTO_INCREMENT PRIMARY KEY,
      ride_id INT NOT NULL,
      user_id INT NOT NULL,
      role ENUM('passenger', 'rider') NOT NULL,
      lat DECIMAL(10,7) NULL,
      lng DECIMAL(10,7) NULL,
      note VARCHAR(500) NULL,
      created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
      FOREIGN KEY (ride_id) REFERENCES rides(id),
      FOREIGN KEY (user_id) REFERENCES users(id),
      INDEX idx_emergency_ride (ride_id)
    ) ENGINE=InnoDB
  `);

  await query(`
    CREATE TABLE IF NOT EXISTS complaints (
      id INT AUTO_INCREMENT PRIMARY KEY,
      user_id INT NOT NULL,
      ride_id INT NULL,
      subject VARCHAR(200) NOT NULL,
      body TEXT NOT NULL,
      status ENUM('open','reviewing','resolved','closed') NOT NULL DEFAULT 'open',
      admin_note VARCHAR(500) NULL,
      created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
      resolved_at DATETIME NULL,
      FOREIGN KEY (user_id) REFERENCES users(id),
      INDEX idx_complaints_status (status)
    ) ENGINE=InnoDB
  `);

  await addColumnIfMissing('pricing_config', 'per_minute', 'DECIMAL(10,2) NOT NULL DEFAULT 0');
  await addColumnIfMissing('pricing_config', 'minimum_fare', 'DECIMAL(10,2) NOT NULL DEFAULT 500');
  await addColumnIfMissing('pricing_config', 'max_fare', 'DECIMAL(10,2) NOT NULL DEFAULT 4000');
  await addColumnIfMissing('pricing_config', 'night_start_hour', 'INT NOT NULL DEFAULT 1');
  await addColumnIfMissing('pricing_config', 'night_end_hour', 'INT NOT NULL DEFAULT 5');
  await addColumnIfMissing('pricing_config', 'per_km_intercity', 'DECIMAL(10,2) NULL DEFAULT 41.58');
  await addColumnIfMissing('pricing_config', 'short_trip_km', 'DECIMAL(10,2) NULL DEFAULT 2');
  await addColumnIfMissing('pricing_config', 'short_trip_fare', 'DECIMAL(10,2) NULL DEFAULT 500');
  const activePricing = await query('SELECT id, base_fare, per_km FROM pricing_config WHERE is_active = 1 LIMIT 1');
  if (!activePricing.length) {
    // RURA City of Kigali 59.28 Frw/km (from 6 Apr 2026); short trips floored at 500 RWF
    await query(
      `INSERT INTO pricing_config
       (name, base_fare, per_km, per_minute, minimum_fare, max_fare, night_fee_percent, night_start_hour, night_end_hour, is_active)
       VALUES ('rura_kigali_2026', 0, 59.28, 0, 500, 8000, 5, 1, 5, 1)`
    );
  } else {
    // Soft-upgrade older GENDA / 117–130 Frw/km era → RURA April 2026 Kigali rate
    await query(
      `UPDATE pricing_config
       SET base_fare = 0, per_km = 59.28, minimum_fare = 500,
           max_fare = GREATEST(IFNULL(max_fare, 4000), 8000),
           name = CASE WHEN IFNULL(name, '') IN ('', 'default_kigali') THEN 'rura_kigali_2026' ELSE name END
       WHERE is_active = 1
         AND IFNULL(base_fare, 500) IN (0, 400, 500)
         AND per_km IN (100, 117, 120, 125, 130, 150, 200)`
    );
  }

  await addColumnIfMissing('rides', 'route_coordinates', 'JSON NULL');
  await addColumnIfMissing('rides', 'planned_route_coordinates', 'JSON NULL');
  await addColumnIfMissing('rides', 'estimated_duration_seconds', 'INT NULL');
  await addColumnIfMissing('rides', 'actual_duration_seconds', 'INT NULL');
  await addColumnIfMissing('rides', 'accepted_at', 'DATETIME NULL');
  await addColumnIfMissing('rides', 'started_at', 'DATETIME NULL');
  await addColumnIfMissing('rides', 'completed_at', 'DATETIME NULL');

  await addColumnIfMissing('riders', 'license_photo_url', 'VARCHAR(500) NULL');
  await addColumnIfMissing('riders', 'national_id_photo_url', 'VARCHAR(500) NULL');
  await addColumnIfMissing('riders', 'moto_doc_url', 'VARCHAR(500) NULL');
  await addColumnIfMissing('riders', 'insurance_doc_url', 'VARCHAR(500) NULL');
  await addColumnIfMissing('riders', 'support_doc_url', 'VARCHAR(500) NULL');
  await addColumnIfMissing('riders', 'moto_info', 'VARCHAR(255) NULL');
  await addColumnIfMissing('riders', 'verification_note', 'VARCHAR(255) NULL');
  await addColumnIfMissing('users', 'support_doc_url', 'VARCHAR(500) NULL');
  await addColumnIfMissing('payments', 'proof_url', 'VARCHAR(500) NULL');
  await addColumnIfMissing('payments', 'note', 'VARCHAR(255) NULL');
  await addColumnIfMissing('payments', 'reviewed_by', 'INT NULL');
  await addColumnIfMissing('payments', 'reviewed_at', 'DATETIME NULL');
  await addColumnIfMissing('payments', 'admin_note', 'VARCHAR(255) NULL');
  await addColumnIfMissing('users', 'deleted_at', 'DATETIME NULL');
  await addColumnIfMissing('users', 'admin_free_access', 'TINYINT(1) NOT NULL DEFAULT 0');
  await addColumnIfMissing('riders', 'admin_free_access', 'TINYINT(1) NOT NULL DEFAULT 0');
  await addColumnIfMissing('users', 'email_verified', 'TINYINT(1) NOT NULL DEFAULT 1');
  await query(`UPDATE users SET email_verified = 1 WHERE role IN ('admin', 'manager')`);

  await query(`
    CREATE TABLE IF NOT EXISTS email_verifications (
      id INT AUTO_INCREMENT PRIMARY KEY,
      user_id INT NOT NULL,
      email VARCHAR(120) NOT NULL,
      code VARCHAR(10) NOT NULL,
      expires_at DATETIME NOT NULL,
      used_at DATETIME NULL,
      created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
      INDEX idx_email_verifications_user (user_id, used_at)
    ) ENGINE=InnoDB
  `);

  await query(`
    CREATE TABLE IF NOT EXISTS subscription_plans (
      id INT AUTO_INCREMENT PRIMARY KEY,
      name VARCHAR(80) NOT NULL,
      audience ENUM('rider','passenger','manager','all') NOT NULL DEFAULT 'rider',
      amount DECIMAL(10,2) NOT NULL DEFAULT 0,
      duration_days INT NOT NULL DEFAULT 30,
      description VARCHAR(255) NULL,
      is_active TINYINT(1) NOT NULL DEFAULT 1,
      created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
      updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
    ) ENGINE=InnoDB
  `);

  const planCount = await query('SELECT COUNT(*) AS c FROM subscription_plans');
  if (!Number(planCount[0]?.c)) {
    await query(
      `INSERT INTO subscription_plans (name, audience, amount, duration_days, description)
       VALUES
        ('Rider monthly', 'rider', 2000, 30, 'Monthly moto rider subscription'),
        ('Passenger premium', 'passenger', 500, 30, 'Optional passenger premium'),
        ('Manager access', 'manager', 0, 365, 'Operations manager access')`
    );
  }

  await addColumnIfMissing('riders', 'expiry_notified_at', 'DATETIME NULL');
  await addColumnIfMissing('users', 'expiry_notified_at', 'DATETIME NULL');
  await addColumnIfMissing('riders', 'national_id_file_hash', 'VARCHAR(64) NULL');
  await addColumnIfMissing('rides', 'passenger_lat', 'DECIMAL(10,7) NULL');
  await addColumnIfMissing('rides', 'passenger_lng', 'DECIMAL(10,7) NULL');
  await addColumnIfMissing('rides', 'passenger_location_at', 'DATETIME NULL');
  await addColumnIfMissing('rides', 'pickup_place', 'JSON NULL');
  await addColumnIfMissing('rides', 'dropoff_place', 'JSON NULL');
  await addColumnIfMissing('rides', 'arrived_confirmed', 'TINYINT(1) NULL');
  await addColumnIfMissing('rides', 'arrived_at', 'DATETIME NULL');
  await addColumnIfMissing('rides', 'arrived_lat', 'DECIMAL(10,7) NULL');
  await addColumnIfMissing('rides', 'arrived_lng', 'DECIMAL(10,7) NULL');
  await addColumnIfMissing('rides', 'excluded_rider_ids', 'JSON NULL');
  await addColumnIfMissing('rides', 'offer_expires_at', 'DATETIME NULL');
  await addColumnIfMissing('rides', 'search_expires_at', 'DATETIME NULL');
  await addColumnIfMissing('rides', 'offer_status', "VARCHAR(32) NULL");
  await addColumnIfMissing('riders', 'profile_edit_access', 'TINYINT(1) NOT NULL DEFAULT 0');
  await addColumnIfMissing('riders', 'profile_edit_requested_at', 'DATETIME NULL');
  await addColumnIfMissing('riders', 'profile_edit_note', 'VARCHAR(255) NULL');
  await addColumnIfMissing('users', 'free_until', 'DATETIME NULL');
  await addColumnIfMissing('subscriptions', 'is_comp', 'TINYINT(1) NOT NULL DEFAULT 0');
  await addColumnIfMissing('subscriptions', 'plan_id', 'INT NULL');

  await query(`
    CREATE TABLE IF NOT EXISTS trip_gps (
      id BIGINT AUTO_INCREMENT PRIMARY KEY,
      ride_id INT NOT NULL,
      role ENUM('passenger','rider') NOT NULL DEFAULT 'passenger',
      lat DECIMAL(10,7) NOT NULL,
      lng DECIMAL(10,7) NOT NULL,
      recorded_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
      INDEX idx_trip_gps_ride (ride_id, recorded_at)
    ) ENGINE=InnoDB
  `);
  try {
    await query(`UPDATE riders SET national_id = NULL WHERE national_id IS NOT NULL AND TRIM(national_id) = ''`);
  } catch {
    /* ignore */
  }
  try {
    await query('CREATE UNIQUE INDEX idx_riders_national_id ON riders (national_id)');
  } catch {
    /* duplicates already exist or index present */
  }

  try {
    await query('ALTER TABLE notifications MODIFY COLUMN body TEXT NOT NULL');
  } catch {
    /* already TEXT or table missing */
  }

  await query(`
    CREATE TABLE IF NOT EXISTS admin_broadcasts (
      id INT AUTO_INCREMENT PRIMARY KEY,
      from_user_id INT NOT NULL,
      audience ENUM('riders','passengers','user') NOT NULL,
      target_user_id INT NULL,
      send_inapp TINYINT(1) NOT NULL DEFAULT 1,
      send_email TINYINT(1) NOT NULL DEFAULT 0,
      allow_reply TINYINT(1) NOT NULL DEFAULT 0,
      title VARCHAR(150) NOT NULL,
      body TEXT NOT NULL,
      created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
      INDEX idx_admin_broadcasts_created (created_at)
    ) ENGINE=InnoDB
  `);

  await query(`
    CREATE TABLE IF NOT EXISTS admin_message_replies (
      id INT AUTO_INCREMENT PRIMARY KEY,
      broadcast_id INT NOT NULL,
      user_id INT NOT NULL,
      body TEXT NOT NULL,
      from_staff TINYINT(1) NOT NULL DEFAULT 0,
      created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
      INDEX idx_admin_replies_broadcast (broadcast_id)
    ) ENGINE=InnoDB
  `);

  await query(`
    CREATE TABLE IF NOT EXISTS app_settings (
      setting_key VARCHAR(64) PRIMARY KEY,
      setting_value TEXT NULL,
      updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
    ) ENGINE=InnoDB
  `);

  const tables = await query('SHOW TABLES');
  const names = tables.map((r) => Object.values(r)[0]);
  const required = [
    'users',
    'riders',
    'vehicles',
    'rides',
    'ride_locations',
    'ratings',
    'notifications',
    'pricing_config',
    'password_resets',
    'emergency_alerts',
  ];
  const missing = required.filter((t) => !names.includes(t));
  if (missing.length) {
    throw new Error(
      `Database missing tables: ${missing.join(', ')}. Import backend/sql/schema.sql first.`
    );
  }

  console.log(`MySQL OK — Kigali Motors database connected (${names.length} tables)`);
}

module.exports = { ensureDb };
