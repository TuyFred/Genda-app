require('dotenv').config();

module.exports = {
  port: process.env.PORT || 4000,
  host: process.env.HOST || '0.0.0.0',
  nodeEnv: process.env.NODE_ENV || 'development',
  publicUrl: (process.env.PUBLIC_URL || '').replace(/\/$/, ''),
  seedOnStart: process.env.SEED_ON_START === '1',
  db: {
    host: process.env.DB_HOST || '127.0.0.1',
    port: Number(process.env.DB_PORT || 3306),
    user: process.env.DB_USER || 'root',
    password: process.env.DB_PASSWORD || '',
    database: process.env.DB_NAME || 'kigalimoto',
  },
  jwt: {
    secret: process.env.JWT_SECRET || 'kigalimoto_dev_secret',
    expiresIn: process.env.JWT_EXPIRES_IN || '7d',
  },
  // Maps: OpenStreetMap + OSRM + device GPS + Socket.IO — no Google Maps API key
  brevoApiKey: process.env.BREVO_API_KEY || '',
  brevoSenderEmail: process.env.BREVO_SENDER_EMAIL || 'fredtuyishime24@gmail.com',
  brevoSenderName: process.env.BREVO_SENDER_NAME || 'Genda',
  corsOrigin: process.env.CORS_ORIGIN || '*',
  pricing: {
    // RURA transport tariffs (effective 6 April 2026) adapted for GENDA moto cash:
    // City of Kigali: 59.28 Frw / passenger / km · Intercity: 41.58 Frw / km
    // Short trips (≤2 km, City of Kigali): flat 500 RWF only
    // fare = max(500, km × rate) → round to nearest 10
    baseFare: 0,
    perKm: 59.28,
    perKmIntercity: 41.58,
    perMinute: 0,
    minimumFare: 500,
    shortTripKm: 2,
    shortTripFare: 500,
    maxFare: 8000,
    maxBillableKm: 40,
    nightFeePercent: 5,
    nightStartHour: 1,
    nightEndHour: 5,
    // Packages: higher base + weight so riders prefer carrying parcels
    deliveryBase: 700,
    deliveryPerKm: 140,
    deliveryPerKg: 150,
    deliveryMinimum: 800,
    riderMonthlyFee: 2000,
    passengerPremiumFee: 500,
    referralRewardPerUser: 100,
    referralMinUsers: 10,
  },
  payment: {
    momoNumber: process.env.PAYMENT_MOMO_NUMBER || '0780000000',
    momoName: process.env.PAYMENT_MOMO_NAME || 'GENDA Subscriptions',
    instructions:
      process.env.PAYMENT_INSTRUCTIONS ||
      'Pay 2000 RWF via MTN/Airtel MoMo, then upload the payment screenshot for admin confirmation.',
  },
};
