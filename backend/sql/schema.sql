-- KigaliMoto - Complete MySQL Schema
-- Smart Ride & Delivery Platform for Kigali, Rwanda

CREATE DATABASE IF NOT EXISTS kigalimoto CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
USE kigalimoto;

-- ============================================================
-- USERS (passengers, customers, admins, managers)
-- ============================================================
CREATE TABLE users (
  id INT AUTO_INCREMENT PRIMARY KEY,
  full_name VARCHAR(120) NOT NULL,
  phone VARCHAR(20) NOT NULL UNIQUE,
  email VARCHAR(120) UNIQUE,
  password_hash VARCHAR(255) NOT NULL,
  role ENUM('passenger', 'rider', 'manager', 'admin') NOT NULL DEFAULT 'passenger',
  referral_code VARCHAR(20) UNIQUE,
  referred_by INT NULL,
  referral_count INT NOT NULL DEFAULT 0,
  referral_earnings DECIMAL(12,2) NOT NULL DEFAULT 0,
  wallet_balance DECIMAL(12,2) NOT NULL DEFAULT 0,
  subscription_plan ENUM('free', 'premium') NOT NULL DEFAULT 'free',
  subscription_expires_at DATETIME NULL,
  -- First month free; after that passenger can pay 500 RWF/month for premium features
  free_until DATETIME NULL,
  avatar_url VARCHAR(500) NULL,
  is_active TINYINT(1) NOT NULL DEFAULT 1,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  FOREIGN KEY (referred_by) REFERENCES users(id) ON DELETE SET NULL,
  INDEX idx_users_phone (phone),
  INDEX idx_users_role (role),
  INDEX idx_users_referral (referral_code)
) ENGINE=InnoDB;

-- ============================================================
-- RIDERS (moto rider profiles linked to users)
-- ============================================================
CREATE TABLE riders (
  id INT AUTO_INCREMENT PRIMARY KEY,
  user_id INT NOT NULL UNIQUE,
  national_id VARCHAR(50) NULL,
  license_number VARCHAR(50) NULL,
  is_online TINYINT(1) NOT NULL DEFAULT 0,
  is_verified TINYINT(1) NOT NULL DEFAULT 0,
  -- Rider subscription: 2000 RWF / month
  subscription_status ENUM('trial', 'active', 'expired') NOT NULL DEFAULT 'trial',
  subscription_expires_at DATETIME NULL,
  current_lat DECIMAL(10,7) NULL,
  current_lng DECIMAL(10,7) NULL,
  last_location_at DATETIME NULL,
  rating_avg DECIMAL(3,2) NOT NULL DEFAULT 5.00,
  total_rides INT NOT NULL DEFAULT 0,
  total_earnings DECIMAL(14,2) NOT NULL DEFAULT 0,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
  INDEX idx_riders_online (is_online),
  INDEX idx_riders_location (current_lat, current_lng)
) ENGINE=InnoDB;

-- ============================================================
-- VEHICLES (moto categories: electric, new, fuel)
-- ============================================================
CREATE TABLE vehicles (
  id INT AUTO_INCREMENT PRIMARY KEY,
  rider_id INT NOT NULL,
  plate_number VARCHAR(30) NOT NULL UNIQUE,
  moto_type ENUM('electric', 'new', 'fuel') NOT NULL DEFAULT 'fuel',
  brand VARCHAR(80) NULL,
  model VARCHAR(80) NULL,
  color VARCHAR(40) NULL,
  year_made YEAR NULL,
  photo_url VARCHAR(500) NULL,
  is_active TINYINT(1) NOT NULL DEFAULT 1,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (rider_id) REFERENCES riders(id) ON DELETE CASCADE,
  INDEX idx_vehicles_type (moto_type)
) ENGINE=InnoDB;

-- ============================================================
-- PRICING CONFIG
-- ============================================================
CREATE TABLE pricing_config (
  id INT AUTO_INCREMENT PRIMARY KEY,
  name VARCHAR(80) NOT NULL,
  base_fare DECIMAL(10,2) NOT NULL DEFAULT 0,
    per_km DECIMAL(10,2) NOT NULL DEFAULT 150,
  per_minute DECIMAL(10,2) NOT NULL DEFAULT 0,
  minimum_fare DECIMAL(10,2) NOT NULL DEFAULT 500,  -- small trips never below 500
  max_fare DECIMAL(10,2) NOT NULL DEFAULT 4000,     -- RWF cap so no one is overcharged
  night_fee_percent DECIMAL(5,2) NOT NULL DEFAULT 5,
  night_start_hour INT NOT NULL DEFAULT 1,
  night_end_hour INT NOT NULL DEFAULT 5,
  delivery_base DECIMAL(10,2) NOT NULL DEFAULT 800,
  delivery_per_kg DECIMAL(10,2) NOT NULL DEFAULT 100,
  rider_monthly_fee DECIMAL(10,2) NOT NULL DEFAULT 2000,
  passenger_premium_fee DECIMAL(10,2) NOT NULL DEFAULT 500,
  referral_reward_per_user DECIMAL(10,2) NOT NULL DEFAULT 100,
  referral_min_users INT NOT NULL DEFAULT 10,
  is_active TINYINT(1) NOT NULL DEFAULT 1,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
) ENGINE=InnoDB;

-- ============================================================
-- RIDES
-- ============================================================
CREATE TABLE rides (
  id INT AUTO_INCREMENT PRIMARY KEY,
  passenger_id INT NOT NULL,
  rider_id INT NULL,
  vehicle_id INT NULL,
  pickup_address VARCHAR(255) NULL,
  pickup_lat DECIMAL(10,7) NOT NULL,
  pickup_lng DECIMAL(10,7) NOT NULL,
  dropoff_address VARCHAR(255) NULL,
  dropoff_lat DECIMAL(10,7) NOT NULL,
  dropoff_lng DECIMAL(10,7) NOT NULL,
  distance_km DECIMAL(8,2) NULL,
  estimated_price DECIMAL(12,2) NULL,
  final_price DECIMAL(12,2) NULL,
  eta_seconds INT NULL,
  estimated_duration_seconds INT NULL,
  actual_duration_seconds INT NULL,
  route_coordinates JSON NULL,
  status ENUM(
    'requested',
    'accepted',
    'rider_arrived',
    'in_progress',
    'completed',
    'cancelled',
    'no_rider'
  ) NOT NULL DEFAULT 'requested',
  payment_method ENUM('cash', 'mobile_money', 'wallet') NOT NULL DEFAULT 'cash',
  payment_status ENUM('pending', 'paid', 'failed') NOT NULL DEFAULT 'pending',
  cancelled_by ENUM('passenger', 'rider', 'system') NULL,
  cancel_reason VARCHAR(255) NULL,
  started_at DATETIME NULL,
  completed_at DATETIME NULL,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  FOREIGN KEY (passenger_id) REFERENCES users(id),
  FOREIGN KEY (rider_id) REFERENCES riders(id),
  FOREIGN KEY (vehicle_id) REFERENCES vehicles(id),
  INDEX idx_rides_status (status),
  INDEX idx_rides_passenger (passenger_id),
  INDEX idx_rides_rider (rider_id)
) ENGINE=InnoDB;

-- ============================================================
-- DELIVERIES
-- ============================================================
CREATE TABLE deliveries (
  id INT AUTO_INCREMENT PRIMARY KEY,
  customer_id INT NOT NULL,
  rider_id INT NULL,
  pickup_address VARCHAR(255) NOT NULL,
  pickup_lat DECIMAL(10,7) NOT NULL,
  pickup_lng DECIMAL(10,7) NOT NULL,
  dropoff_address VARCHAR(255) NOT NULL,
  dropoff_lat DECIMAL(10,7) NOT NULL,
  dropoff_lng DECIMAL(10,7) NOT NULL,
  recipient_name VARCHAR(120) NOT NULL,
  recipient_phone VARCHAR(20) NOT NULL,
  package_description VARCHAR(500) NULL,
  package_weight_kg DECIMAL(6,2) NOT NULL DEFAULT 1,
  distance_km DECIMAL(8,2) NULL,
  estimated_price DECIMAL(12,2) NULL,
  final_price DECIMAL(12,2) NULL,
  confirmation_code VARCHAR(10) NULL,
  proof_photo_url VARCHAR(500) NULL,
  status ENUM(
    'requested',
    'accepted',
    'picked_up',
    'in_transit',
    'delivered',
    'cancelled'
  ) NOT NULL DEFAULT 'requested',
  payment_method ENUM('cash', 'mobile_money', 'wallet') NOT NULL DEFAULT 'cash',
  payment_status ENUM('pending', 'paid', 'failed') NOT NULL DEFAULT 'pending',
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  FOREIGN KEY (customer_id) REFERENCES users(id),
  FOREIGN KEY (rider_id) REFERENCES riders(id),
  INDEX idx_deliveries_status (status)
) ENGINE=InnoDB;

-- ============================================================
-- LIVE GPS TRACKING
-- ============================================================
CREATE TABLE ride_locations (
  id BIGINT AUTO_INCREMENT PRIMARY KEY,
  ride_id INT NULL,
  delivery_id INT NULL,
  rider_id INT NOT NULL,
  lat DECIMAL(10,7) NOT NULL,
  lng DECIMAL(10,7) NOT NULL,
  speed_kmh DECIMAL(6,2) NULL,
  heading DECIMAL(6,2) NULL,
  recorded_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (ride_id) REFERENCES rides(id) ON DELETE CASCADE,
  FOREIGN KEY (delivery_id) REFERENCES deliveries(id) ON DELETE CASCADE,
  FOREIGN KEY (rider_id) REFERENCES riders(id) ON DELETE CASCADE,
  INDEX idx_ride_locations_ride (ride_id, recorded_at),
  INDEX idx_ride_locations_delivery (delivery_id, recorded_at)
) ENGINE=InnoDB;

-- ============================================================
-- PAYMENTS
-- ============================================================
CREATE TABLE payments (
  id INT AUTO_INCREMENT PRIMARY KEY,
  user_id INT NOT NULL,
  ride_id INT NULL,
  delivery_id INT NULL,
  amount DECIMAL(12,2) NOT NULL,
  currency CHAR(3) NOT NULL DEFAULT 'RWF',
  method ENUM('cash', 'mobile_money', 'wallet', 'subscription') NOT NULL,
  provider ENUM('mtn', 'airtel', 'cash', 'system') NULL,
  external_ref VARCHAR(120) NULL,
  purpose ENUM('ride', 'delivery', 'rider_subscription', 'passenger_premium', 'referral_payout') NOT NULL,
  status ENUM('pending', 'completed', 'failed', 'refunded') NOT NULL DEFAULT 'pending',
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (user_id) REFERENCES users(id),
  FOREIGN KEY (ride_id) REFERENCES rides(id),
  FOREIGN KEY (delivery_id) REFERENCES deliveries(id),
  INDEX idx_payments_user (user_id)
) ENGINE=InnoDB;

-- ============================================================
-- SUBSCRIPTIONS history
-- ============================================================
CREATE TABLE subscriptions (
  id INT AUTO_INCREMENT PRIMARY KEY,
  user_id INT NOT NULL,
  plan_type ENUM('rider_monthly', 'passenger_premium') NOT NULL,
  amount DECIMAL(10,2) NOT NULL,
  starts_at DATETIME NOT NULL,
  ends_at DATETIME NOT NULL,
  status ENUM('active', 'expired', 'cancelled') NOT NULL DEFAULT 'active',
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (user_id) REFERENCES users(id)
) ENGINE=InnoDB;

-- ============================================================
-- REFERRALS
-- ============================================================
CREATE TABLE referrals (
  id INT AUTO_INCREMENT PRIMARY KEY,
  referrer_id INT NOT NULL,
  referred_id INT NOT NULL UNIQUE,
  reward_amount DECIMAL(10,2) NOT NULL DEFAULT 100,
  status ENUM('pending', 'qualified', 'paid') NOT NULL DEFAULT 'pending',
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (referrer_id) REFERENCES users(id),
  FOREIGN KEY (referred_id) REFERENCES users(id)
) ENGINE=InnoDB;

-- ============================================================
-- RATINGS
-- ============================================================
CREATE TABLE ratings (
  id INT AUTO_INCREMENT PRIMARY KEY,
  ride_id INT NULL,
  delivery_id INT NULL,
  from_user_id INT NOT NULL,
  to_user_id INT NOT NULL,
  score TINYINT NOT NULL CHECK (score BETWEEN 1 AND 5),
  comment VARCHAR(500) NULL,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (ride_id) REFERENCES rides(id),
  FOREIGN KEY (delivery_id) REFERENCES deliveries(id),
  FOREIGN KEY (from_user_id) REFERENCES users(id),
  FOREIGN KEY (to_user_id) REFERENCES users(id)
) ENGINE=InnoDB;

-- ============================================================
-- NOTIFICATIONS
-- ============================================================
CREATE TABLE notifications (
  id INT AUTO_INCREMENT PRIMARY KEY,
  user_id INT NOT NULL,
  title VARCHAR(150) NOT NULL,
  body VARCHAR(500) NOT NULL,
  type VARCHAR(50) NOT NULL,
  data_json JSON NULL,
  is_read TINYINT(1) NOT NULL DEFAULT 0,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (user_id) REFERENCES users(id),
  INDEX idx_notifications_user (user_id, is_read)
) ENGINE=InnoDB;

-- ============================================================
-- PASSWORD RESETS (persisted, not in-memory)
-- ============================================================
CREATE TABLE password_resets (
  id INT AUTO_INCREMENT PRIMARY KEY,
  user_id INT NOT NULL,
  phone VARCHAR(20) NOT NULL,
  code VARCHAR(10) NOT NULL,
  expires_at DATETIME NOT NULL,
  used_at DATETIME NULL,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (user_id) REFERENCES users(id),
  INDEX idx_password_resets_phone (phone, used_at)
) ENGINE=InnoDB;

-- Default pricing
INSERT INTO pricing_config (name, base_fare, per_km, per_minute, minimum_fare, max_fare, night_fee_percent, delivery_base, delivery_per_kg)
VALUES ('default_kigali', 0, 150, 0, 500, 4000, 5, 800, 100);
