const axios = require('axios');
const config = require('../config');

function isConfigured() {
  return Boolean(String(config.brevoApiKey || '').trim());
}

function recipients(to) {
  const list = Array.isArray(to) ? to : [to];
  return list
    .map((item) => {
      if (!item) return null;
      if (typeof item === 'string') return { email: item };
      if (item.email) return { email: item.email, name: item.name || undefined };
      return null;
    })
    .filter(Boolean);
}

async function sendEmail({ to, subject, html, text }) {
  if (!isConfigured()) {
    throw new Error('Brevo API key is required');
  }

  const payload = {
    sender: {
      email: config.brevoSenderEmail,
      name: config.brevoSenderName || 'GENDA',
    },
    replyTo: {
      email: config.brevoSenderEmail,
      name: config.brevoSenderName || 'GENDA',
    },
    to: recipients(to),
    subject,
    htmlContent: html,
    textContent: text,
    tags: ['genda', 'otp'],
  };

  if (!payload.to.length) {
    throw new Error('No email recipient');
  }

  try {
    await axios.post('https://api.brevo.com/v3/smtp/email', payload, {
      headers: {
        'Content-Type': 'application/json',
        accept: 'application/json',
        'api-key': config.brevoApiKey,
      },
      timeout: 15000,
    });
  } catch (err) {
    const detail =
      err.response?.data?.message ||
      err.response?.data?.error ||
      (Array.isArray(err.response?.data?.code) ? JSON.stringify(err.response.data) : null) ||
      err.message;
    console.warn('Brevo send failed:', detail);
    throw new Error(detail);
  }
}

module.exports = { sendEmail, isConfigured };
