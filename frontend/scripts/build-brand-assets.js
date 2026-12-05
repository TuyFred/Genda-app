/**
 * Rasterize official GENDA SVGs into Expo icon / splash / in-app PNGs.
 * Run: node scripts/build-brand-assets.js
 */
const fs = require('fs');
const path = require('path');
const sharp = require('sharp');

const root = path.join(__dirname, '..');
const assets = path.join(root, 'assets');
const brand = path.join(assets, 'brand');
const hero = path.join(assets, 'hero');

const NAVY = { r: 6, g: 26, b: 69, alpha: 1 }; // #061A45
const WHITE = { r: 255, g: 255, b: 255, alpha: 1 };

async function writePng(buf, out, size) {
  let pipeline = sharp(buf);
  if (size) pipeline = pipeline.resize(size, size, { fit: 'contain', background: { r: 0, g: 0, b: 0, alpha: 0 } });
  await pipeline.png({ compressionLevel: 9 }).toFile(out);
  console.log('wrote', path.relative(root, out));
}

async function compressHero(file) {
  const src = path.join(hero, file);
  if (!fs.existsSync(src)) return;
  const tmp = src + '.tmp.png';
  await sharp(src)
    .rotate()
    .resize({ width: 1280, height: 1280, fit: 'inside', withoutEnlargement: true })
    .jpeg({ quality: 72, mozjpeg: true })
    .toFile(tmp.replace(/\.png$/i, '') + '.jpg');
  // Keep .png extension expected by require() — rewrite as optimized PNG
  await sharp(src)
    .rotate()
    .resize({ width: 1200, height: 1200, fit: 'inside', withoutEnlargement: true })
    .png({ compressionLevel: 9, palette: true, quality: 70 })
    .toFile(tmp);
  fs.renameSync(tmp, src);
  const kb = Math.round(fs.statSync(src).size / 1024);
  console.log('compressed hero', file, kb + 'KB');
}

async function main() {
  const markSvg = fs.readFileSync(path.join(brand, 'genda-mark.svg'));
  const wordSvg = fs.readFileSync(path.join(brand, 'genda-wordmark.svg'));

  // App store / launcher icon (full square, no rounded clip — Android applies mask)
  const iconFlat = await sharp(markSvg)
    .resize(1024, 1024)
    .png()
    .toBuffer();

  // Remove rx rounding for adaptive foreground by re-rendering square SVG variant
  const markSquare = String(markSvg).replace('rx="115"', 'rx="0"');
  await sharp(Buffer.from(markSquare)).resize(1024, 1024).png().toFile(path.join(assets, 'icon.png'));
  await sharp(Buffer.from(markSquare)).resize(1024, 1024).png().toFile(path.join(assets, 'android-icon-foreground.png'));
  await sharp({ create: { width: 1024, height: 1024, channels: 3, background: NAVY } })
    .png()
    .toFile(path.join(assets, 'android-icon-background.png'));
  await sharp(Buffer.from(markSquare))
    .resize(1024, 1024)
    .grayscale()
    .png()
    .toFile(path.join(assets, 'android-icon-monochrome.png'));

  // Splash: mark on navy
  const splashMark = await sharp(markSvg).resize(640, 640).png().toBuffer();
  await sharp({ create: { width: 1280, height: 1280, channels: 3, background: NAVY } })
    .composite([{ input: splashMark, gravity: 'centre' }])
    .png()
    .toFile(path.join(assets, 'splash-icon.png'));

  await writePng(markSvg, path.join(assets, 'app-logo.png'), 512);
  await writePng(markSvg, path.join(assets, 'favicon.png'), 192);
  await writePng(markSvg, path.join(brand, 'genda-mark.png'), 512);
  await sharp(wordSvg).resize(1800, 520, { fit: 'contain', background: WHITE }).png({ compressionLevel: 9 }).toFile(path.join(brand, 'genda-logo.png'));
  console.log('wrote brand/genda-logo.png');

  // Trim heavy hero photos for leaner APK / less OOM on low-RAM phones
  for (const f of fs.readdirSync(hero).filter((n) => /\.png$/i.test(n) && n !== 'design-ref.png')) {
    await compressHero(f);
  }

  // Shrink oversized ZADOK logo used in footer
  const zadok = path.join(brand, 'zadok-logo.png');
  if (fs.existsSync(zadok)) {
    const tmp = zadok + '.tmp';
    await sharp(zadok).resize(256, 256, { fit: 'inside' }).png({ compressionLevel: 9 }).toFile(tmp);
    fs.renameSync(tmp, zadok);
    console.log('compressed zadok-logo.png');
  }

  void iconFlat;
  console.log('brand assets ready');
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
