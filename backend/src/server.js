require('dotenv').config({ path: require('path').join(__dirname, '..', '.env') });
const fs = require('fs');
const path = require('path');
const express = require('express');
const http = require('http');
const cors = require('cors');
const { Server } = require('socket.io');
const config = require('./config');
const { ensureDb } = require('./config/ensureDb');
const { query } = require('./config/db');
const { initSockets } = require('./sockets');
const { uploadRoot } = require('./middlewares/upload');
const { suspendExpiredRiders } = require('./services/riderEligibilityService');
const { notifyExpiredAccess } = require('./services/expiryNotifyService');
const { privacyHtml, termsHtml } = require('./legalPages');
const { seedIfEmpty } = require('./config/seed');
const { isConfigured: brevoReady } = require('./services/emailService');

const API_VERSION = '1.5.38';
const { fail } = require('./utils/response');

process.on('unhandledRejection', (reason) => {
  console.error('[GENDA] unhandledRejection', reason?.message || reason);
});
process.on('uncaughtException', (err) => {
  console.error('[GENDA] uncaughtException', err?.message || err);
  // Keep Passenger/cPanel process alive in production so /health stays up
  if (process.env.NODE_ENV !== 'production') {
    process.exit(1);
  }
});
const appRoot = path.join(__dirname, '..');
const publicRoot = path.join(appRoot, 'public');
const webCandidates = [
  path.join(publicRoot, 'index.html'),
  path.join(publicRoot, 'web', 'index.html'),
  path.join(appRoot, 'index.html'), // if web zip was extracted next to app.js by mistake
];
const webIndex = webCandidates.find((p) => fs.existsSync(p)) || null;
const hasWebApp = !!webIndex;
const webRoot = webIndex ? path.dirname(webIndex) : publicRoot;
const flatBundle = [
  path.join(publicRoot, 'genda-app.js'),
  path.join(webRoot, 'genda-app.js'),
  path.join(appRoot, 'genda-app.js'),
].find((p) => fs.existsSync(p)) || null;

/** Places we look for /expo/... assets (common cPanel mis-upload layouts) */
const assetRoots = [
  webRoot,
  publicRoot,
  appRoot,
  path.join(publicRoot, 'genda-web-public'),
  path.join(publicRoot, 'web-public'),
  path.join(appRoot, 'genda-web-public'),
  path.join(appRoot, 'web-public'),
].filter((p, i, arr) => p && arr.indexOf(p) === i);

const WEB_MIME = {
  '.html': 'text/html; charset=UTF-8',
  '.js': 'application/javascript; charset=UTF-8',
  '.css': 'text/css; charset=UTF-8',
  '.json': 'application/json; charset=UTF-8',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.gif': 'image/gif',
  '.svg': 'image/svg+xml',
  '.ico': 'image/x-icon',
  '.ttf': 'font/ttf',
  '.otf': 'font/otf',
  '.woff': 'font/woff',
  '.woff2': 'font/woff2',
  '.map': 'application/json',
  '.txt': 'text/plain; charset=UTF-8',
};

function resolvePublicFile(urlPath) {
  if (!hasWebApp && !flatBundle) return null;
  let decoded = urlPath || '';
  try {
    decoded = decodeURIComponent(decoded.split('?')[0]);
  } catch {
    return null;
  }
  const rel = decoded.replace(/^\/+/, '');
  if (!rel || rel.includes('\0') || rel.includes('..')) return null;

  // Flat cPanel-safe bundle (no nested expo/ folders required)
  if (
    rel === 'genda-app.js' ||
    /^expo\/static\/js\/web\/.+\.js$/i.test(rel) ||
    /^_expo\/static\/js\/web\/.+\.js$/i.test(rel)
  ) {
    if (flatBundle) return flatBundle;
  }

  // Flat fonts: deep Expo paths → public/fonts/<filename>.ttf
  const fontName = (rel.match(/Fonts\/([^/]+\.(?:ttf|otf|woff2?))$/i) ||
    rel.match(/^fonts\/([^/]+\.(?:ttf|otf|woff2?))$/i) ||
    [])[1];
  if (fontName) {
    for (const root of [publicRoot, webRoot, appRoot]) {
      const flat = path.join(root, 'fonts', fontName);
      if (fs.existsSync(flat)) return flat;
    }
  }

  // Flat images: Expo /assets/assets/... (and deep node_modules paths)
  // → public/images/<filename>  (cPanel-safe; nested folders often missing after zip upload)
  const imageName = (rel.match(/([^/]+\.(?:png|jpe?g|webp|gif|svg|ico))$/i) || [])[1];
  if (imageName && (rel.startsWith('assets/') || rel.startsWith('images/'))) {
    for (const root of [publicRoot, webRoot, appRoot]) {
      const flat = path.join(root, 'images', imageName);
      if (fs.existsSync(flat)) return flat;
    }
  }

  for (const root of assetRoots) {
    const abs = path.resolve(root, rel);
    const rootAbs = path.resolve(root);
    if (abs !== rootAbs && !abs.startsWith(rootAbs + path.sep)) continue;
    try {
      if (fs.existsSync(abs) && fs.statSync(abs).isFile()) return abs;
    } catch {
      /* try next */
    }
  }
  return null;
}

function findJsBundleDir() {
  if (flatBundle) return path.dirname(flatBundle);
  const dirs = [];
  for (const root of assetRoots) {
    dirs.push(path.join(root, 'expo', 'static', 'js', 'web'));
    dirs.push(path.join(root, '_expo', 'static', 'js', 'web'));
  }
  for (const dir of dirs) {
    try {
      if (fs.existsSync(dir) && fs.readdirSync(dir).some((f) => f.endsWith('.js'))) {
        return dir;
      }
    } catch {
      /* next */
    }
  }
  return null;
}

function webBundleReady() {
  return !!(flatBundle || findJsBundleDir());
}

function webDebugInfo() {
  const rel = (p) => path.relative(appRoot, p).split(path.sep).join('/');
  return {
    app_folder: path.basename(appRoot),
    index: webIndex ? rel(webIndex) : null,
    flat_bundle: flatBundle ? rel(flatBundle) : null,
    js_dir: (() => {
      const d = findJsBundleDir();
      return d ? rel(d) : null;
    })(),
    checks: [
      'public/genda-app.js',
      'public/fonts',
      'public/images',
      'public/index.html',
      'public/assets',
      'public/expo/static/js/web',
    ].map((r) => ({
      path: r,
      exists: fs.existsSync(path.join(appRoot, r)),
    })),
  };
}

const authRoutes = require('./routes/authRoutes');
const rideRoutes = require('./routes/rideRoutes');
const riderRoutes = require('./routes/riderRoutes');
const deliveryRoutes = require('./routes/deliveryRoutes');
const subscriptionRoutes = require('./routes/subscriptionRoutes');
const adminRoutes = require('./routes/adminRoutes');
const mapsRoutes = require('./routes/mapsRoutes');
const uploadRoutes = require('./routes/uploadRoutes');

const app = express();
const server = http.createServer(app);

const io = new Server(server, {
  cors: {
    origin: config.corsOrigin === '*' ? '*' : config.corsOrigin.split(','),
    methods: ['GET', 'POST', 'PATCH', 'PUT', 'DELETE'],
  },
  // cPanel / multi-worker Node: sticky sessions are unreliable.
  // Polling-only avoids WSS upgrade failures and sid 400 storms.
  transports: ['polling'],
  allowUpgrades: false,
  pingInterval: 25000,
  pingTimeout: 20000,
});

app.set('io', io);
initSockets(io);

app.set('trust proxy', 1);
app.use((req, res, next) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  res.setHeader('X-Frame-Options', 'DENY');
  res.setHeader('X-XSS-Protection', '0');
  res.setHeader('Permissions-Policy', 'geolocation=(self), camera=(self), microphone=()');
  res.setHeader('Cross-Origin-Resource-Policy', 'same-site');
  if (config.nodeEnv === 'production') {
    res.setHeader('Strict-Transport-Security', 'max-age=15552000; includeSubDomains');
  }
  next();
});
app.use(
  cors({
    origin: config.corsOrigin === '*' ? '*' : config.corsOrigin.split(',').map((s) => s.trim()),
  })
);
app.use(express.json({ limit: '2mb' }));
app.use(express.urlencoded({ extended: true }));

/**
 * GPS heartbeat — respond 200 FIRST, persist in background.
 * Must stay ahead of /api/riders routes so cPanel never returns 500 for GPS pings.
 */
app.post('/api/riders/location', (req, res) => {
  const lat = Number(req.body?.lat);
  const lng = Number(req.body?.lng);
  const okCoords =
    Number.isFinite(lat) &&
    Number.isFinite(lng) &&
    Math.abs(lat) <= 90 &&
    Math.abs(lng) <= 180;

  res.status(200).json({
    success: true,
    message: 'OK',
    data: {
      updated: okCoords,
      soft: true,
      api: API_VERSION,
      hotfix: 'location-early-1.5.29',
    },
  });

  if (!okCoords) return;

  setImmediate(() => {
    (async () => {
      try {
        const header = req.headers.authorization || '';
        const token = header.startsWith('Bearer ') ? header.slice(7) : null;
        if (!token) return;
        const { verifyToken } = require('./utils/helpers');
        let user;
        try {
          user = verifyToken(token);
        } catch {
          return;
        }
        if (!user?.id || (user.role && user.role !== 'rider')) return;
        const [rider] = await query('SELECT id, is_online FROM riders WHERE user_id = ? LIMIT 1', [
          user.id,
        ]);
        if (!rider?.id) return;
        await query(
          `UPDATE riders
           SET current_lat = ?, current_lng = ?, last_location_at = NOW()
           WHERE id = ?`,
          [lat, lng, rider.id]
        ).catch(() => {});
        try {
          const socketIo = app.get('io');
          if (socketIo) {
            const online = Number(rider.is_online) === 1;
            const payload = {
              rider_id: rider.id,
              lat,
              lng,
              is_online: online,
              at: new Date().toISOString(),
            };
            if (online) socketIo.to('map:nearby').emit('rider:location', payload);
            socketIo.to('staff').emit('rider:location', payload);
          }
        } catch {
          /* ignore emit */
        }
      } catch (err) {
        console.warn('[GENDA] location bg', err?.message || err);
      }
    })();
  });
});

app.use('/uploads', express.static(uploadRoot));
app.use('/brand', express.static(path.join(__dirname, '../public/brand')));

const qrPage = path.join(__dirname, '../public/qr.html');
app.get(['/qr', '/qr.html'], (_req, res) => {
  if (fs.existsSync(qrPage)) return res.sendFile(qrPage);
  return res.redirect('/');
});

app.get('/privacy', (_req, res) => res.type('html').send(privacyHtml));
app.get('/terms', (_req, res) => res.type('html').send(termsHtml));

app.get('/health', async (_req, res) => {
  let database = 'down';
  try {
    await query('SELECT 1 AS ok');
    database = 'up';
  } catch {
    database = 'down';
  }
  res.status(database === 'up' ? 200 : 503).json({
    success: database === 'up',
    service: 'GENDA API',
    version: API_VERSION,
    database,
    web_app: hasWebApp,
    web_js: webBundleReady(),
    web: webDebugInfo(),
    google_maps: false,
    openstreetmap: true,
    live_gps_map: true,
    live_socket: true,
    brevo: brevoReady(),
    time: new Date().toISOString(),
  });
});

app.get('/health/web', (_req, res) => {
  res.json({ success: true, ...webDebugInfo(), web_js: webBundleReady() });
});

app.use('/api/auth', authRoutes);
app.use('/api/rides', rideRoutes);
try {
  require('./hotfix-online-riders').install(app);
} catch (err) {
  console.warn('[GENDA] hotfix-online-riders not loaded:', err.message);
}
app.use('/api/riders', riderRoutes);
app.use('/api/deliveries', deliveryRoutes);
app.use('/api/subscriptions', subscriptionRoutes);
app.use('/api/admin', adminRoutes);
app.use('/api/internal', require('./routes/internalDeploy'));
app.use('/api/maps', mapsRoutes);
app.use('/api/notifications', require('./routes/notificationRoutes'));
app.use('/api/uploads', uploadRoutes);

/** Unknown API routes → JSON (never HTML/SPA 404 for /api/* clients). */
app.use('/api', (req, res) => fail(res, 'Not found', 404));

/**
 * Serve Expo web assets + SPA fallback.
 * Avoid Express app.get('*') — it breaks on newer path-to-regexp (cPanel 500 JSON on .js files).
 */
app.use((req, res, next) => {
  if (!hasWebApp) return next();
  if (req.method !== 'GET' && req.method !== 'HEAD') return next();

  const p = req.path || '/';
  if (
    p.startsWith('/api') ||
    p.startsWith('/uploads') ||
    p.startsWith('/brand') ||
    p.startsWith('/socket.io') ||
    p.startsWith('/health') ||
    p === '/privacy' ||
    p === '/terms' ||
    p === '/qr' ||
    p === '/qr.html'
  ) {
    return next();
  }

  if (p === '/' || p === '') {
    res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate');
    res.setHeader('Pragma', 'no-cache');
    return res.sendFile(webIndex, (err) => {
      if (err) {
        console.error('send index', err.message);
        if (!res.headersSent) res.status(500).type('text').send('Web index missing');
      }
    });
  }

  const file = resolvePublicFile(p);
  if (file) {
    const ext = path.extname(file).toLowerCase();
    const base = path.basename(file).toLowerCase();
    if (WEB_MIME[ext]) res.type(WEB_MIME[ext]);
    // Flat genda-app.js is NOT content-hashed — never mark it immutable or browsers pin old builds.
    const isFlatEntry =
      base === 'genda-app.js' ||
      base === 'index.html' ||
      ext === '.html' ||
      base === 'sw.js' ||
      base === 'service-worker.js';
    const looksContentHashed = /\.[a-f0-9]{8,}\.(js|css|map)$/i.test(base);
    if (isFlatEntry || ext === '.html') {
      res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate');
      res.setHeader('Pragma', 'no-cache');
    } else if (config.nodeEnv === 'production' && looksContentHashed) {
      res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
    } else if (config.nodeEnv === 'production' && (ext === '.js' || ext === '.css')) {
      res.setHeader('Cache-Control', 'public, max-age=60, must-revalidate');
    } else if (config.nodeEnv === 'production') {
      res.setHeader('Cache-Control', 'public, max-age=86400');
    }
    return res.sendFile(file, (err) => {
      if (err) {
        console.error('sendFile', file, err.message);
        if (!res.headersSent) res.status(404).type('text').send('Not found');
      }
    });
  }

  // Client-side routes (no file extension) → index.html
  if (!path.extname(p)) {
    res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate');
    res.setHeader('Pragma', 'no-cache');
    return res.sendFile(webIndex, (err) => {
      if (err && !res.headersSent) res.status(500).type('text').send('Web index missing');
    });
  }

  return res.status(404).type('text').send('Not found');
});

// API-only landing when public/index.html is not uploaded yet
app.get('/', (_req, res) => {
  res.type('html').send(
    `<!DOCTYPE html><html><head><meta charset="utf-8"><title>GENDA API</title></head>
     <body style="font-family:system-ui;padding:40px">
     <h1>GENDA API</h1>
     <p>Genda nta mbogamizi · Move Freely</p>
     <p><a href="/privacy">Privacy</a> · <a href="/terms">Terms</a> · <a href="/health">Health</a> · <a href="/qr">QR</a></p>
     <p style="color:#666;font-size:14px">Upload the web build into the <code>public</code> folder.</p>
     </body></html>`
  );
});

app.use((err, req, res, _next) => {
  console.error('[GENDA] express error', err?.message || err);
  const p = req.path || '';
  if (p.startsWith('/_expo') || /\.(js|css|map|png|jpg|svg|ttf|woff2?)$/i.test(p)) {
    if (!res.headersSent) res.status(500).type('text').send('Server error');
    return;
  }
  if (!res.headersSent) {
    const status = Number(err?.status || err?.statusCode) || 500;
    const message =
      status >= 500
        ? 'Internal server error'
        : err?.message || 'Request failed';
    res.status(status).json({ success: false, message });
  }
});

async function start() {
  if (config.nodeEnv === 'production') {
    const secret = process.env.JWT_SECRET || '';
    if (!secret || /dev_secret|change_me|change_to|kigalimoto_dev/i.test(secret) || secret.length < 24) {
      console.error(
        '[GENDA] WARNING: JWT_SECRET is weak or missing. Set a long random secret before going public.'
      );
    }
    if (config.corsOrigin === '*') {
      console.warn('[GENDA] CORS_ORIGIN=* — prefer https://api.gnitafrica.com in production.');
    }
  }

  try {
    await ensureDb();
    try {
      const { ensureRiderForceDutyColumn } = require('./utils/ensureRiderForceDutyColumn');
      await ensureRiderForceDutyColumn();
    } catch (colErr) {
      console.warn('[GENDA] admin_force_duty ensure:', colErr.message);
    }
  } catch (err) {
    console.error('Database not ready:', err.message);
    // On cPanel, keep the process alive so /health can still respond
    if (config.nodeEnv !== 'production') {
      console.error('Start MySQL, import schema, then restart.');
      process.exit(1);
    }
  }

  if (config.seedOnStart) {
    try {
      await seedIfEmpty();
    } catch (err) {
      console.warn('SEED_ON_START failed:', err.message);
    }
  }

  const onListen = () => {
    console.log(`GENDA API ${API_VERSION} started`);
    console.log('MySQL database:', config.db.database);
    if (config.publicUrl) console.log('Public URL:', config.publicUrl);
    console.log('Web app:', hasWebApp ? `serving ${webRoot}` : 'not bundled (API only)');
    console.log('Maps: OpenStreetMap + phone GPS');
    console.log('Brevo email:', brevoReady() ? `enabled (${config.brevoSenderEmail})` : 'missing BREVO_API_KEY');
  };

  const isPassenger = typeof PhusionPassenger !== 'undefined';
  if (isPassenger) {
    try {
      PhusionPassenger.configure({ autoInstall: false });
    } catch {
      /* ignore */
    }
    server.listen('passenger', onListen);
  } else {
    server.listen(config.port, config.host, onListen);
  }

  // Auto-suspend expired trial/subscription riders (force offline, hide from passengers)
  const { sweepExpiredOffers } = require('./services/rideOfferService');
  const runExpiryJobs = async () => {
    try {
      const n = await suspendExpiredRiders();
      if (n) console.log(`Suspended ${n} expired rider(s)`);
    } catch (err) {
      console.warn('suspendExpiredRiders', err.message);
    }
    try {
      const n = await notifyExpiredAccess();
      if (n) console.log(`Notified ${n} expired free/trial account(s)`);
    } catch (err) {
      console.warn('notifyExpiredAccess', err.message);
    }
    try {
      const swept = await sweepExpiredOffers(app);
      if (swept.offers || swept.searches) {
        console.log(`Swept expired offers=${swept.offers} searches=${swept.searches}`);
      }
    } catch (err) {
      console.warn('sweepExpiredOffers', err.message);
    }
  };
  runExpiryJobs();
  setInterval(runExpiryJobs, 15 * 1000);
}

start().catch((err) => {
  console.error('[GENDA] failed to start', err?.message || err);
  if (process.env.NODE_ENV !== 'production') process.exit(1);
});