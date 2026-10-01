const { verifyToken } = require('../utils/helpers');
const { fail } = require('../utils/response');
const { query } = require('../config/db');

function authenticate(req, res, next) {
  const header = req.headers.authorization || '';
  const token = header.startsWith('Bearer ') ? header.slice(7) : null;

  if (!token) {
    return fail(res, 'Authentication required', 401);
  }

  try {
    req.user = verifyToken(token);
    return next();
  } catch {
    return fail(res, 'Invalid or expired token', 401);
  }
}

function authorize(...roles) {
  return (req, res, next) => {
    if (!req.user || !roles.includes(req.user.role)) {
      return fail(res, 'Insufficient permissions', 403);
    }
    return next();
  };
}

/**
 * Admin/manager gate — re-checks role + is_active in the database
 * so a stolen JWT cannot keep staff access after demotion/deactivation.
 */
async function authorizeAdminOrManager(req, res, next) {
  if (!req.user?.id) {
    return fail(res, 'Admin or manager access required', 403);
  }
  try {
    const [row] = await query(
      `SELECT id, role, is_active FROM users
       WHERE id = ? AND deleted_at IS NULL LIMIT 1`,
      [req.user.id]
    );
    if (!row || !Number(row.is_active) || !['admin', 'manager'].includes(row.role)) {
      return fail(res, 'Admin or manager access required', 403);
    }
    req.user.role = row.role;
    req.user.id = row.id;
    return next();
  } catch (err) {
    console.error('authorizeAdminOrManager', err.message || err);
    return fail(res, 'Authorization failed', 500);
  }
}

module.exports = { authenticate, authorize, authorizeAdminOrManager };
