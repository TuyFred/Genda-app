const fs = require('fs');
const path = require('path');

const url = process.argv[2] || 'exp://192.168.1.65:8081';
const outDir = path.join(__dirname, '..', '..', 'deploy');

async function main() {
  let qr;
  try {
    qr = require('qrcode');
  } catch {
    console.log('qrcode not installed — writing HTML only');
  }

  if (qr) {
    await qr.toFile(path.join(outDir, 'expo-go-qr.png'), url, { width: 512, margin: 2 });
  }

  const html = `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>GENDA — Expo Go</title>
  <style>
    body {
      margin: 0; min-height: 100vh; display: flex; flex-direction: column;
      align-items: center; justify-content: center; font-family: system-ui, sans-serif;
      background: #F4F8FD; color: #1A3A6B; padding: 24px; text-align: center;
    }
    h1 { font-size: 1.35rem; margin: 0 0 8px; }
    p { opacity: 0.85; margin: 0 0 16px; max-width: 340px; line-height: 1.45; }
    .card { background: #fff; border-radius: 16px; padding: 20px; box-shadow: 0 10px 28px rgba(26,58,107,.12); }
    img { width: 260px; height: 260px; display: block; }
    code {
      display: block; margin-top: 14px; background: #E8F1FC; padding: 10px 14px;
      border-radius: 10px; font-size: 14px; word-break: break-all; color: #2F6AB8;
    }
  </style>
</head>
<body>
  <h1>GENDA · Expo Go</h1>
  <p>Phone + PC on the same Wi‑Fi · Expo SDK 58 · API live at api.gnitafrica.com</p>
  <div class="card">
    <img src="expo-go-qr.png" alt="Expo Go QR" />
  </div>
  <code>${url}</code>
  <p>Open Expo Go → Enter URL manually if QR fails</p>
</body>
</html>
`;
  fs.writeFileSync(path.join(outDir, 'EXPO-GO-QR.html'), html);
  fs.writeFileSync(path.join(__dirname, '..', 'expo-go-qr.html'), html);
  console.log('ready', url);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
