/**
 * Simple in-memory rate limiter (per IP + key).
 * Good enough for single-node cPanel deploys; resets on process restart.
 */
function createRateLimiter({ windowMs = 15 * 60 * 1000, max = 30, message = 'Too many attempts. Try again later.' } = {}) {
  const hits = new Map();

  function prune(now) {
    for (const [key, entry] of hits.entries()) {
      if (now > entry.resetAt) hits.delete(key);
    }
  }

  return function rateLimit(req, res, next) {
    const now = Date.now();
    if (hits.size > 5000) prune(now);
    const ip = req.ip || req.headers['x-forwarded-for'] || req.socket?.remoteAddress || 'unknown';
    const route = req.baseUrl + (req.path || '');
    const key = `${ip}:${route}`;
    let entry = hits.get(key);
    if (!entry || now > entry.resetAt) {
      entry = { count: 0, resetAt: now + windowMs };
      hits.set(key, entry);
    }
    entry.count += 1;
    res.setHeader('X-RateLimit-Limit', String(max));
    res.setHeader('X-RateLimit-Remaining', String(Math.max(0, max - entry.count)));
    if (entry.count > max) {
      return res.status(429).json({
        success: false,
        message,
        retry_after_ms: entry.resetAt - now,
      });
    }
    return next();
  };
}

module.exports = { createRateLimiter };
