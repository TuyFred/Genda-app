function page(title, body) {
  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>${title} · GENDA</title>
  <style>
    body { font-family: system-ui, Segoe UI, sans-serif; max-width: 760px; margin: 40px auto; padding: 0 20px; color: #1A1D26; line-height: 1.55; }
    h1 { color: #5B45D6; }
    h2 { margin-top: 28px; }
    a { color: #7B61FF; }
  </style>
</head>
<body>
  <h1>GENDA</h1>
  <p>Move Freely · Genda nta mbogamizi · moto rides across Rwanda</p>
  ${body}
  <p><a href="/privacy">Privacy / Ibanga</a> · <a href="/terms">Terms / Amabwiriza</a> · <a href="/health">API status</a></p>
</body>
</html>`;
}

const privacyHtml = page(
  'Privacy Policy / Politiki y’ibanga',
  `
  <h2>Privacy Policy (English)</h2>
  <p>Last updated: 21 August 2026</p>
  <p>GENDA is operated by ZADOK DIGITAL SOLUTIONS. This policy explains what we collect, why, and how you can delete your account. It is the Google Play privacy policy URL for the GENDA Android app (<code>rw.genda.app</code>).</p>
  <h2>Data we collect</h2>
  <ul>
    <li><strong>Account:</strong> full name, phone number, email, hashed password, profile photo.</li>
    <li><strong>Location:</strong> precise GPS while you book, track, or complete a trip, and while a rider is on duty with a visible live-location notification. We use it to match nearby motos and show the trip on the map. We do not collect location in the background without that on-screen notification.</li>
    <li><strong>Rider documents:</strong> national ID number and photo, driving licence, insurance, plate and moto details for admin verification.</li>
    <li><strong>Payments:</strong> MoMo payment-proof images for the rider monthly subscription. Trip fares are cash to the rider. GENDA does not process card payments and does not sell in-app digital goods.</li>
    <li><strong>Usage:</strong> trip history, GPS trail during a trip, ratings, support messages, SOS alerts.</li>
  </ul>
  <h2>How we use data</h2>
  <ul>
    <li>Create and secure your account</li>
    <li>Match passengers with verified nearby riders</li>
    <li>Show live trip tracking</li>
    <li>Verify riders and rider subscriptions</li>
    <li>Safety (SOS) and customer support</li>
  </ul>
  <h2>Sharing</h2>
  <p>We share only what an active trip needs: the passenger sees the rider name, phone, plate and live location; the rider sees the passenger name, phone and pickup. Administrators see documents and payment proofs. We do not sell personal data. We do not use advertising IDs.</p>
  <h2>Children</h2>
  <p>GENDA is for people 18 years and older. We do not knowingly collect data from children.</p>
  <h2>Retention</h2>
  <p>Account and trip records are kept while the account is open, and as needed for safety and Rwandan legal duties. After you delete your account we remove or anonymise your name, phone, email, photo and rider documents. Trip rows may remain without your identity.</p>
  <h2>Delete your account</h2>
  <p>In the GENDA app open <strong>Profile → Delete my account</strong>. You can also email or WhatsApp support. Deletion signs you out and closes the account.</p>
  <h2>Contact</h2>
  <p>ZADOK DIGITAL SOLUTIONS · GENDA Support · WhatsApp / phone <a href="https://wa.me/250793093612">079 309 3612</a> · <a href="mailto:zadokdigitalsolution@gmail.com">zadokdigitalsolution@gmail.com</a></p>

  <h2>Politiki y’ibanga (Ikinyarwanda)</h2>
  <p>Yavuguruwe: 21 Kanama 2026</p>
  <p>GENDA ni serivisi yo gutwara moto mu Rwanda. Dukusanya amazina, telefoni, imeri, ifoto, GPS mu ngendo, n’inyandiko z’abatwara. Ntitugurisha amakuru. Siba konti: <strong>Umwirondoro → Siba konti yanjye</strong>. Ubufasha: 079 309 3612.</p>
`
);

const termsHtml = page(
  'Terms of Service / Amabwiriza',
  `
  <h2>Terms of Service (English)</h2>
  <p>Last updated: 21 August 2026</p>
  <p>By using GENDA you agree to these terms.</p>
  <h2>Service</h2>
  <p>GENDA connects passengers with independent moto riders in Rwanda. Riders are not GENDA employees. Trip fare is paid in cash directly to the rider. GENDA does not take a cut of the trip fare.</p>
  <h2>Accounts</h2>
  <ul>
    <li>You must be 18 or older and give true information, including a Rwandan mobile number.</li>
    <li>Passengers use GENDA free.</li>
    <li>Riders get 14 days free after admin approval, then pay a monthly MoMo subscription outside the Play Store.</li>
    <li>A rider goes on duty only after documents are approved and the trial or subscription is valid.</li>
    <li>You may delete your account in Profile. GENDA may suspend accounts for fraud, safety, or unpaid rider subscription.</li>
  </ul>
  <h2>Safety</h2>
  <p>Follow traffic laws. Use SOS in an emergency. GENDA is a matching and tracking platform and is not liable for accidents, delays, or disputes between passenger and rider beyond storing trip records and offering support.</p>
  <h2>App permissions</h2>
  <p>Location is used to find motos and track trips. Camera and photos are used to upload rider documents and payment proof. Phone and WhatsApp links are used to call your rider or support.</p>

  <h2>Amabwiriza yo gukoresha (Ikinyarwanda)</h2>
  <p>Yavuguruwe: 21 Kanama 2026</p>
  <p>Iyo ukoresheje GENDA wemera aya mabwiriza. GENDA ihuza abagenzi n’abatwara moto. Igiciro cy’urugendo gihishyurwa umutwara mu mafaranga. Abagenzi bakoresha ubuntu. Abatwara bishyura ukwezi kuri MoMo nyuma y’iminsi 14. Siba konti mu mwirondoro.</p>
`
);

module.exports = { privacyHtml, termsHtml };
