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

const API_VERSION = '1.3.3';
const publicRoot = path.join(__dirname, '../public');
const webCandidates = [
  path.join(publicRoot, 'index.html'), // preferred: upload frontend into public/
  path.join(publicRoot, 'web', 'index.html'), // legacy path
];
const webIndex = webCandidates.find((p) => fs.existsSync(p)) || null;
const hasWebApp = !!webIndex;
const webRoot = webIndex ? path.dirname(webIndex) : path.join(publicRoot, 'web');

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
  if (!hasWebApp) return null;
  let decoded = urlPath || '';
  try {
    decoded = decodeURIComponent(decoded.split('?')[0]);
  } catch {
    return null;
  }
  const rel = decoded.replace(/^\/+/, '');
  if (!rel || rel.includes('\0') || rel.includes('..')) return null;
  const abs = path.resolve(webRoot, rel);
  const rootAbs = path.resolve(webRoot);
  if (abs !== rootAbs && !abs.startsWith(rootAbs + path.sep)) return null;
  try {
    if (fs.existsSync(abs) && fs.statSync(abs).isFile()) return abs;
  } catch {
    return null;
  }
  return null;
}

function webBundleReady() {
  if (!hasWebApp) return false;
  try {
    const dir = path.join(webRoot, '_expo', 'static', 'js', 'web');
    if (!fs.existsSync(dir)) return false;
    return fs.readdirSync(dir).some((f) => f.endsWith('.js'));
  } catch {
    return false;
  }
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
  transports: ['websocket', 'polling'],
});

app.set('io', io);
initSockets(io);

app.set('trust proxy', 1);
app.use((req, res, next) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  res.setHeader('X-Frame-Options', 'SAMEORIGIN');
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
    google_maps: false,
    live_gps_map: true,
    brevo: brevoReady(),
    time: new Date().toISOString(),
  });
});

app.use('/api/auth', authRoutes);
app.use('/api/rides', rideRoutes);
app.use('/api/riders', riderRoutes);
app.use('/api/deliveries', deliveryRoutes);
app.use('/api/subscriptions', subscriptionRoutes);
app.use('/api/admin', adminRoutes);
app.use('/api/maps', mapsRoutes);
app.use('/api/notifications', require('./routes/notificationRoutes'));
app.use('/api/uploads', uploadRoutes);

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
    p === '/health' ||
    p === '/privacy' ||
    p === '/terms' ||
    p === '/qr' ||
    p === '/qr.html'
  ) {
    return next();
  }

  if (p === '/' || p === '') {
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
    if (WEB_MIME[ext]) res.type(WEB_MIME[ext]);
    if (ext === '.html') res.setHeader('Cache-Control', 'no-cache');
    else if (config.nodeEnv === 'production') res.setHeader('Cache-Control', 'public, max-age=3600');
    return res.sendFile(file, (err) => {
      if (err) {
        console.error('sendFile', file, err.message);
        if (!res.headersSent) res.status(404).type('text').send('Not found');
      }
    });
  }

  // Client-side routes (no file extension) → index.html
  if (!path.extname(p)) {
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
  console.error(err);
  const p = req.path || '';
  if (p.startsWith('/_expo') || /\.(js|css|map|png|jpg|svg|ttf|woff2?)$/i.test(p)) {
    if (!res.headersSent) res.status(500).type('text').send('Server error');
    return;
  }
  if (!res.headersSent) {
    res.status(500).json({ success: false, message: 'Internal server error' });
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
  };
  runExpiryJobs();
  setInterval(runExpiryJobs, 60 * 1000);
}

start();