const { query } = require('../config/db');
const config = require('../config');

const DEFAULTS = {
  payment_momo_number: config.payment.momoNumber,
  payment_momo_code: '',
  payment_momo_name: config.payment.momoName,
  payment_bank_account: '',
  payment_bank_name: '',
  payment_instructions: config.payment.instructions,
};

async function getRawSettings() {
  let rows = [];
  try {
    rows = await query(
      `SELECT setting_key, setting_value FROM app_settings WHERE setting_key LIKE 'payment_%'`
    );
  } catch {
    return { ...DEFAULTS };
  }
  const map = { ...DEFAULTS };
  for (const row of rows) {
    if (row?.setting_key) map[row.setting_key] = row.setting_value ?? '';
  }
  return map;
}

function toPublicInstructions(raw) {
  return {
    momoNumber: String(raw.payment_momo_number || DEFAULTS.payment_momo_number).trim(),
    momoCode: String(raw.payment_momo_code || '').trim(),
    momoName: String(raw.payment_momo_name || DEFAULTS.payment_momo_name).trim(),
    bankAccount: String(raw.payment_bank_account || '').trim(),
    bankName: String(raw.payment_bank_name || '').trim(),
    instructions: String(raw.payment_instructions || DEFAULTS.payment_instructions).trim(),
  };
}

async function getPaymentInstructions() {
  return toPublicInstructions(await getRawSettings());
}

async function updatePaymentSettings(payload = {}) {
  const fieldMap = {
    momoNumber: 'payment_momo_number',
    momoCode: 'payment_momo_code',
    momoName: 'payment_momo_name',
    bankAccount: 'payment_bank_account',
    bankName: 'payment_bank_name',
    instructions: 'payment_instructions',
  };

  for (const [key, dbKey] of Object.entries(fieldMap)) {
    if (payload[key] === undefined) continue;
    const value = String(payload[key] ?? '').trim();
    await query(
      `INSERT INTO app_settings (setting_key, setting_value)
       VALUES (?, ?)
       ON DUPLICATE KEY UPDATE setting_value = VALUES(setting_value)`,
      [dbKey, value]
    );
  }

  return getPaymentInstructions();
}

module.exports = {
  getPaymentInstructions,
  updatePaymentSettings,
  toPublicInstructions,
};
