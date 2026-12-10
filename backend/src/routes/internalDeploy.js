/**
 * HTTPS deploy receiver — GitHub Actions cannot SSH into many cPanel hosts (firewall).
 * POST /api/internal/deploy  Authorization: Bearer <DEPLOY_TOKEN>
 * multipart field "pack" = zip of flat Genda-app (src/, public/, package.json, …)
 */
const fs = require('fs');
const path = require('path');
const express = require('express');
const multer = require('multer');
const { execFile } = require('child_process');
const { promisify } = require('util');

const execFileAsync = promisify(execFile);
const router = express.Router();

const upload = multer({
  dest: path.join(require('os').tmpdir(), 'genda-deploy'),
  limits: { fileSize: 80 * 1024 * 1024 },
});

function authDeploy(req, res, next) {
  const expected = String(process.env.DEPLOY_TOKEN || '').trim();
  if (!expected || expected.length < 16) {
    return res.status(503).json({ success: false, message: 'DEPLOY_TOKEN not configured on server' });
  }
  const header = req.headers.authorization || '';
  const token = header.startsWith('Bearer ') ? header.slice(7).trim() : '';
  if (!token || token !== expected) {
    return res.status(401).json({ success: false, message: 'Unauthorized' });
  }
  return next();
}

router.post('/deploy', authDeploy, upload.single('pack'), async (req, res) => {
  const appRoot = path.join(__dirname, '..', '..');
  const zipPath = req.file?.path;
  if (!zipPath) {
    return res.status(400).json({ success: false, message: 'Missing pack zip' });
  }

  const staging = path.join(appRoot, 'tmp', `deploy-${Date.now()}`);
  try {
    fs.mkdirSync(staging, { recursive: true });
    // Prefer unzip binary on cPanel; fall back to PowerShell-less node extract via `tar` if zip
    try {
      await execFileAsync('unzip', ['-o', zipPath, '-d', staging], { timeout: 120000 });
    } catch {
      await execFileAsync('busybox', ['unzip', '-o', zipPath, '-d', staging], { timeout: 120000 }).catch(
        async () => {
          // Node 20+ experimental? use python
          await execFileAsync(
            'python3',
            ['-c', 'import sys,zipfile; zipfile.ZipFile(sys.argv[1]).extractall(sys.argv[2])', zipPath, staging],
            { timeout: 120000 }
          );
        }
      );
    }

    const copyTree = (from, to) => {
      if (!fs.existsSync(from)) return;
      fs.mkdirSync(to, { recursive: true });
      for (const name of fs.readdirSync(from)) {
        if (name === '.env' || name === 'node_modules' || name === 'uploads' || name === 'tmp') continue;
        const src = path.join(from, name);
        const dest = path.join(to, name);
        const st = fs.statSync(src);
        if (st.isDirectory()) copyTree(src, dest);
        else fs.copyFileSync(src, dest);
      }
    };

    // Flat zip may extract with or without a top folder
    let root = staging;
    const kids = fs.readdirSync(staging);
    if (kids.length === 1 && fs.statSync(path.join(staging, kids[0])).isDirectory()) {
      root = path.join(staging, kids[0]);
    }

    if (fs.existsSync(path.join(root, 'src'))) copyTree(path.join(root, 'src'), path.join(appRoot, 'src'));
    if (fs.existsSync(path.join(root, 'public'))) copyTree(path.join(root, 'public'), path.join(appRoot, 'public'));
    for (const f of ['app.js', 'package.json', 'package-lock.json', 'cpanel-remote-deploy.sh']) {
      const src = path.join(root, f);
      if (fs.existsSync(src)) fs.copyFileSync(src, path.join(appRoot, f));
    }

    // Restart signal
    const tmp = path.join(appRoot, 'tmp');
    fs.mkdirSync(tmp, { recursive: true });
    fs.writeFileSync(path.join(tmp, 'restart.txt'), String(Date.now()));

    // Best-effort npm install (may be slow on cPanel)
    try {
      await execFileAsync('npm', ['install', '--omit=dev', '--no-audit', '--no-fund'], {
        cwd: appRoot,
        timeout: 180000,
        env: process.env,
      });
    } catch (npmErr) {
      console.warn('[GENDA] deploy npm', npmErr?.message || npmErr);
    }

    return res.json({
      success: true,
      message: 'Deployed — Node will restart',
      data: { restarted: true },
    });
  } catch (err) {
    console.error('[GENDA] deploy', err);
    return res.status(500).json({ success: false, message: err.message || 'Deploy failed' });
  } finally {
    try {
      if (zipPath) fs.unlinkSync(zipPath);
    } catch {
      /* ignore */
    }
    try {
      fs.rmSync(staging, { recursive: true, force: true });
    } catch {
      /* ignore */
    }
  }
});

module.exports = router;
