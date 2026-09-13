const fs = require('fs');
const path = require('path');
const config = require('../config');

function logoUrl() {
  const base = (config.publicUrl || 'https://api.gnitafrica.com').replace(/\/$/, '');
  // Official ZADOK DIGITAL SOLUTIONS company logo (served from /brand)
  return `${base}/brand/zadok-logo-email.png`;
}

function appFooterLine() {
  return 'Open the <strong>GENDA</strong> app on your phone · Motorcycle rides across Rwanda · rw.genda.app';
}

function escapeHtml(value) {
  return String(value || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function brandedEmail({ title, preheader, heading, bodyHtml, ctaLabel, ctaUrl }) {
  const logo = logoUrl();
  const year = new Date().getFullYear();
  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>${escapeHtml(title)}</title>
</head>
<body style="margin:0;padding:0;background:#F4F6F5;font-family:Segoe UI,Roboto,Helvetica,Arial,sans-serif;color:#1A1D26;">
  <div style="display:none;max-height:0;overflow:hidden;">${escapeHtml(preheader)}</div>
  <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="background:#F4F6F5;padding:28px 12px;">
    <tr>
      <td align="center">
        <table role="presentation" width="600" cellspacing="0" cellpadding="0" style="max-width:600px;width:100%;background:#ffffff;border-radius:16px;overflow:hidden;">
          <tr>
            <td style="background:linear-gradient(160deg,#0B1F3A 0%,#163A66 55%,#0B1F3A 100%);padding:28px 32px 24px 32px;text-align:center;">
              <img src="${logo}" alt="ZADOK DIGITAL SOLUTIONS" width="120" height="120" style="display:block;margin:0 auto 14px auto;border:0;outline:none;background:#ffffff;border-radius:50%;" />
              <div style="font-size:11px;font-weight:700;letter-spacing:1.2px;color:#C9A227;text-transform:uppercase;">ZADOK DIGITAL SOLUTIONS</div>
              <div style="margin-top:10px;font-size:28px;font-weight:800;letter-spacing:2px;color:#ffffff;">GENDA</div>
              <div style="margin-top:6px;font-size:13px;font-weight:700;color:#FFB800;letter-spacing:0.8px;">SAFE · FAST · NEARBY</div>
            </td>
          </tr>
          <tr>
            <td style="padding:32px 32px 12px 32px;">
              <h1 style="margin:0 0 16px 0;font-size:22px;line-height:1.35;color:#163A66;">${escapeHtml(heading)}</h1>
              ${bodyHtml}
            </td>
          </tr>
          ${
            ctaLabel && ctaUrl
              ? `<tr>
            <td style="padding:8px 32px 28px 32px;" align="center">
              <a href="${ctaUrl}" style="display:inline-block;background:#163A66;color:#ffffff;text-decoration:none;font-weight:700;padding:14px 28px;border-radius:10px;">${escapeHtml(ctaLabel)}</a>
            </td>
          </tr>`
              : ''
          }
          <tr>
            <td style="padding:20px 32px 28px 32px;border-top:1px solid #E8EAF0;text-align:center;">
              <img src="${logo}" alt="ZADOK DIGITAL SOLUTIONS" width="56" height="56" style="display:block;margin:0 auto 10px auto;border:0;background:#fff;border-radius:50%;" />
              <p style="margin:0;font-size:12px;line-height:1.6;color:#8A8F9C;">
                © ${year} GENDA · <strong style="color:#163A66;">ZADOK DIGITAL SOLUTIONS</strong><br />
                ${appFooterLine()}<br />
                Gutwara moto mu Rwanda hose · Ishyura umutwara mu buryo butaziguye.
              </p>
            </td>
          </tr>
        </table>
      </td>
    </tr>
  </table>
</body>
</html>`;
}

function riderVerifiedEmail({ name, trialEnd, fee = 2000 }) {
  const safeName = escapeHtml(name || 'Rider');
  const date = trialEnd
    ? new Date(trialEnd).toLocaleDateString('en-GB', {
        day: 'numeric',
        month: 'long',
        year: 'numeric',
      })
    : '';
  const subject = 'Your GENDA rider account is verified';
  const html = brandedEmail({
    title: subject,
    preheader: 'You are verified. You can start working freely on GENDA.',
    heading: `Dear ${safeName}, you are verified`,
    bodyHtml: `
      <p style="margin:0 0 14px 0;font-size:15px;line-height:1.65;color:#1A1D26;">
        An administrator has approved your rider documents. Welcome to GENDA.
      </p>
      <p style="margin:0 0 14px 0;font-size:15px;line-height:1.65;color:#1A1D26;">
        You may now go on duty and receive trip requests from passengers nearby.
      </p>
      <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="margin:18px 0;background:#F0F7F3;border-radius:12px;">
        <tr>
          <td style="padding:16px 18px;">
            <p style="margin:0 0 8px 0;font-size:13px;font-weight:800;color:#006B3F;letter-spacing:0.4px;">FREE WORK PERIOD</p>
            <p style="margin:0;font-size:15px;line-height:1.6;color:#1A1D26;">
              You can work freely until <strong>${escapeHtml(date)}</strong>.
              After this period, renew your rider subscription (${fee.toLocaleString()} RWF / month) to stay on duty.
            </p>
          </td>
        </tr>
      </table>
      <p style="margin:0 0 8px 0;font-size:15px;line-height:1.65;color:#1A1D26;">
        Open the GENDA app, go on duty, and start receiving trips.
      </p>
    `,
  });
  const text = [
    `Dear ${name || 'Rider'},`,
    '',
    'An administrator has approved your rider documents. You are verified on GENDA.',
    `You can work freely until ${date}.`,
    `After that, renew your rider subscription (${fee} RWF / month) to stay on duty.`,
    '',
    'GENDA — Move Freely',
  ].join('\n');
  return { subject, html, text };
}

function otpEmail({ name, code, purpose = 'verify your GENDA account' }) {
  const digits = String(code || '')
    .replace(/\D/g, '')
    .slice(0, 6)
    .padStart(6, '0');
  const boxes = digits
    .split('')
    .map(
      (d) =>
        `<td style="padding:4px;"><div style="width:42px;height:52px;line-height:52px;text-align:center;font-size:28px;font-weight:800;color:#5B45D6;background:#ffffff;border:2px solid #7B61FF;border-radius:10px;">${escapeHtml(
          d
        )}</div></td>`
    )
    .join('');
  const subject = `GENDA code: ${digits}`;
  const html = brandedEmail({
    title: subject,
    preheader: `Your GENDA code is ${digits}. It expires in 15 minutes. Check Spam if you do not see this.`,
    heading: name ? `Hello ${escapeHtml(name)}` : 'Your GENDA code',
    bodyHtml: `
      <p style="margin:0 0 8px 0;font-size:16px;line-height:1.65;color:#1A1D26;">
        Use this 6-digit code to ${escapeHtml(purpose)}.
      </p>
      <p style="margin:0 0 16px 0;font-size:15px;line-height:1.65;color:#1A1D26;">
        <strong>Ikinyarwanda:</strong> Koresha iyi kode y’imibare 6 kugira ngo wemeze konti ya GENDA.
      </p>
      <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="margin:8px 0 18px 0;background:#F0ECFF;border-radius:16px;">
        <tr>
          <td style="padding:22px 12px;text-align:center;">
            <div style="font-size:12px;font-weight:800;letter-spacing:1px;color:#7B61FF;margin-bottom:12px;">YOUR CODE · KODE YAWE</div>
            <table role="presentation" cellspacing="0" cellpadding="0" align="center"><tr>${boxes}</tr></table>
            <p style="margin:14px 0 0 0;font-size:22px;font-weight:800;letter-spacing:6px;color:#5B45D6;">${escapeHtml(
              digits
            )}</p>
            <p style="margin:8px 0 0 0;font-size:13px;color:#8A8F9C;">Expires in 15 minutes · Izarangira mu minota 15</p>
          </td>
        </tr>
      </table>
      <p style="margin:0;font-size:14px;line-height:1.7;color:#5B6170;">
        Open GENDA, paste this code, and tap Verify.<br />
        If you do not see this mail, check <strong>Spam</strong> and <strong>Promotions</strong>, then mark it as not spam.<br />
        Niba utayibona, reba Spam. Niba utasabye konti, irengeye iyi meri.
      </p>
    `,
  });
  const text = [
    `Your GENDA verification code is ${digits}.`,
    'It expires in 15 minutes.',
    '',
    `Kode yawe ya GENDA ni ${digits}. Izarangira mu minota 15.`,
    '',
    'If you do not see this email, check Spam / Promotions.',
  ].join('\n');
  return { subject, html, text };
}

function adminNewPasswordEmail({ name, password }) {
  const subject = 'Your new GENDA password';
  const html = brandedEmail({
    title: subject,
    preheader: 'An administrator set a new password for your GENDA account.',
    heading: `Hello ${escapeHtml(name || '')}`,
    bodyHtml: `
      <p style="margin:0 0 14px 0;font-size:15px;line-height:1.65;color:#1A1D26;">
        An administrator reset your GENDA password. Sign in with this temporary password, then change it in Profile.
      </p>
      <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="margin:18px 0;background:#F0F7F3;border-radius:12px;">
        <tr>
          <td style="padding:20px;text-align:center;">
            <div style="font-size:13px;font-weight:700;color:#8A8F9C;margin-bottom:8px;">New password</div>
            <div style="font-size:26px;letter-spacing:2px;font-weight:800;color:#006B3F;">${escapeHtml(password)}</div>
          </td>
        </tr>
      </table>
      <p style="margin:0;font-size:14px;line-height:1.65;color:#5B6170;">
        If you did not ask for this, contact GENDA support.
      </p>
    `,
  });
  const text = `Your new GENDA password is ${password}. Sign in, then change it in Profile.`;
  return { subject, html, text };
}

function passwordResetEmail({ name, code }) {
  const subject = 'Your GENDA password reset code';
  const html = brandedEmail({
    title: subject,
    preheader: `Your reset code is ${code}. It expires in 15 minutes.`,
    heading: `Hello ${escapeHtml(name || '')}`,
    bodyHtml: `
      <p style="margin:0 0 14px 0;font-size:15px;line-height:1.65;color:#1A1D26;">
        Use this code to set a new password for your GENDA account.
      </p>
      <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="margin:18px 0;background:#F0F7F3;border-radius:12px;">
        <tr>
          <td style="padding:20px;text-align:center;">
            <div style="font-size:32px;letter-spacing:8px;font-weight:800;color:#006B3F;">${escapeHtml(code)}</div>
            <p style="margin:10px 0 0 0;font-size:13px;color:#8A8F9C;">Expires in 15 minutes</p>
          </td>
        </tr>
      </table>
      <p style="margin:0;font-size:14px;line-height:1.65;color:#5B6170;">
        If you did not ask for a reset, you can ignore this email.
      </p>
    `,
  });
  const text = `Your GENDA password reset code is ${code}. It expires in 15 minutes.`;
  return { subject, html, text };
}

function riderArrivedEmail({ name, riderName, pickup }) {
  const subject = 'GENDA — your rider has arrived';
  const html = brandedEmail({
    title: subject,
    preheader: `${riderName || 'Your rider'} is at pickup.`,
    heading: 'Your rider is here',
    bodyHtml: `
      <p style="margin:0 0 14px 0;font-size:15px;line-height:1.65;color:#1A1D26;">
        Hello ${escapeHtml(name || '')}, ${escapeHtml(riderName || 'your rider')} is at the pickup point.
      </p>
      <p style="margin:0;font-size:15px;line-height:1.65;color:#1A1D26;">
        Pickup: ${escapeHtml(pickup || '—')}
      </p>
    `,
  });
  const text = `${riderName || 'Your rider'} has arrived at pickup. Open GENDA to start the trip.`;
  return { subject, html, text };
}

function tripStartedEmail({ name }) {
  const subject = 'GENDA — your trip has started';
  const html = brandedEmail({
    title: subject,
    preheader: 'Follow your moto live on the map.',
    heading: 'Enjoy your ride',
    bodyHtml: `
      <p style="margin:0 0 14px 0;font-size:15px;line-height:1.65;color:#1A1D26;">
        Hello ${escapeHtml(name || '')}, your trip is underway. Open GENDA to follow the moto live on Google Maps.
      </p>
    `,
  });
  const text = 'Your GENDA trip has started. Follow the rider live on the map.';
  return { subject, html, text };
}

function tripCompletedEmail({ name, fare, forRider = false }) {
  const subject = 'GENDA — trip completed';
  const html = brandedEmail({
    title: subject,
    preheader: forRider
      ? `Passenger should pay you ${fare} RWF directly (cash, MoMo, or other).`
      : `Pay the rider ${fare} RWF directly (cash, MoMo, or other).`,
    heading: 'Trip completed',
    bodyHtml: `
      <p style="margin:0 0 14px 0;font-size:15px;line-height:1.65;color:#1A1D26;">
        Hello ${escapeHtml(name || '')}, this GENDA trip is complete.
      </p>
      <p style="margin:0;font-size:15px;line-height:1.65;color:#1A1D26;">
        ${
          forRider
            ? `The passenger should pay you <strong>${escapeHtml(String(fare || 0))} RWF</strong> directly (cash, MoMo, or other).`
            : `Please pay the rider <strong>${escapeHtml(String(fare || 0))} RWF</strong> directly (cash, MoMo, or other).`
        }
      </p>
      <p style="margin:18px 0 0 0;font-size:14px;line-height:1.65;color:#1A1D26;">
        <strong>Ikinyarwanda:</strong>
        ${
          forRider
            ? `Urugendo rwarangiye. Umugenzi agomba kukwishyura ${escapeHtml(String(fare || 0))} RWF mu mafaranga y’amaboko.`
            : `Urugendo rwarangiye. Ishyura umutwara ${escapeHtml(String(fare || 0))} RWF mu mafaranga y’amaboko.`
        }
      </p>
    `,
  });
  const text = forRider
    ? `Trip completed. Passenger should pay you ${fare} RWF directly (cash, MoMo, or other).`
    : `Trip completed. Pay the rider ${fare} RWF directly (cash, MoMo, or other).`;
  return { subject, html, text };
}

function tripCancelledEmail({ name }) {
  const subject = 'GENDA — trip cancelled';
  const html = brandedEmail({
    title: subject,
    preheader: 'This trip was cancelled.',
    heading: 'Trip cancelled',
    bodyHtml: `
      <p style="margin:0;font-size:15px;line-height:1.65;color:#1A1D26;">
        Hello ${escapeHtml(name || '')}, this GENDA trip was cancelled. You can book again any time.
      </p>
    `,
  });
  const text = 'This GENDA trip was cancelled.';
  return { subject, html, text };
}

function rideRequestedEmail({ name, pickup, dropoff, fare }) {
  const subject = 'GENDA — we received your moto request';
  const html = brandedEmail({
    title: subject,
    preheader: 'Nearby riders have been notified. You will get another email when a rider confirms.',
    heading: `Thank you, ${escapeHtml(name || '')}`,
    bodyHtml: `
      <p style="margin:0 0 14px 0;font-size:15px;line-height:1.65;color:#1A1D26;">
        Your moto request is in. We are notifying nearby riders now.
      </p>
      <p style="margin:0 0 8px 0;font-size:15px;line-height:1.65;color:#1A1D26;">
        <strong>Pickup:</strong> ${escapeHtml(pickup || '—')}<br/>
        <strong>Destination:</strong> ${escapeHtml(dropoff || '—')}<br/>
        <strong>Fare to pay the rider:</strong> ${escapeHtml(String(fare || 0))} RWF (cash, MoMo, or other)
      </p>
      <p style="margin:16px 0 0 0;font-size:15px;line-height:1.65;color:#1A1D26;">
        Stay in the app. You will see a message and receive an email as soon as a rider confirms.
      </p>
      <p style="margin:18px 0 0 0;font-size:14px;line-height:1.65;color:#1A1D26;">
        <strong>Ikinyarwanda:</strong> Twakiriye icyifuzo cyawe cya moto. Turamenyesha abatwara bari hafi.
        Uzabona ubutumwa n’imeri iyo umutwara yemeye. Igiciro: ${escapeHtml(String(fare || 0))} RWF (amafaranga y’amaboko).
      </p>
    `,
  });
  const text = `We received your GENDA moto request. Fare to pay the rider: ${fare} RWF. You will get another email when a rider confirms.`;
  return { subject, html, text };
}

function rideAcceptedEmail({ name, riderName, riderPhone, plate, motoType, brand, model, color, fare, pickup }) {
  const subject = 'GENDA — a rider confirmed your trip';
  const motoLine = [color, brand, model, motoType].filter(Boolean).join(' · ');
  const html = brandedEmail({
    title: subject,
    preheader: `${riderName || 'Your rider'} is on the way.`,
    heading: 'Your rider confirmed',
    bodyHtml: `
      <p style="margin:0 0 14px 0;font-size:15px;line-height:1.65;color:#1A1D26;">
        Hello ${escapeHtml(name || '')}, a moto rider has accepted your request and is coming to pick you up.
      </p>
      <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="margin:18px 0;background:#F0F7F3;border-radius:12px;">
        <tr>
          <td style="padding:16px 18px;">
            <p style="margin:0 0 8px 0;font-size:13px;font-weight:800;color:#006B3F;">WHO WILL CARRY YOU</p>
            <p style="margin:0;font-size:15px;line-height:1.7;color:#1A1D26;">
              <strong>${escapeHtml(riderName || 'Rider')}</strong><br/>
              Phone: ${escapeHtml(riderPhone || '—')}<br/>
              ${plate ? `Plate: ${escapeHtml(plate)}<br/>` : ''}
              ${motoLine ? `${escapeHtml(motoLine)}<br/>` : ''}
              Pickup: ${escapeHtml(pickup || '—')}<br/>
              Fare to pay directly: <strong>${escapeHtml(String(fare || 0))} RWF</strong> (cash, MoMo, or other)
            </p>
          </td>
        </tr>
      </table>
      <p style="margin:0;font-size:15px;line-height:1.65;color:#1A1D26;">
        Open GENDA to follow the rider live on the map. Call the rider if you need to.
      </p>
      <p style="margin:18px 0 0 0;font-size:14px;line-height:1.65;color:#1A1D26;">
        <strong>Ikinyarwanda:</strong> ${escapeHtml(riderName || 'Umutwara')} yemeye kandi araje.
        Hamagara: ${escapeHtml(riderPhone || '—')}.
        ${plate ? `Nimero ya plaque: ${escapeHtml(plate)}. ` : ''}
        Ishyura ${escapeHtml(String(fare || 0))} RWF mu mafaranga y’amaboko.
      </p>
    `,
  });
  const text = `${riderName || 'A rider'} confirmed your GENDA trip. Call ${riderPhone || ''}. ${
    plate ? `Plate ${plate}. ` : ''
  }Fare to pay directly: ${fare} RWF (cash, MoMo, or other).`;
  return { subject, html, text };
}

function hasLogoFile() {
  return fs.existsSync(path.join(__dirname, '../../public/brand/logo.png'));
}

module.exports = {
  brandedEmail,
  riderVerifiedEmail,
  otpEmail,
  passwordResetEmail,
  adminNewPasswordEmail,
  rideRequestedEmail,
  rideAcceptedEmail,
  riderArrivedEmail,
  tripStartedEmail,
  tripCompletedEmail,
  tripCancelledEmail,
  logoUrl,
  hasLogoFile,
};
