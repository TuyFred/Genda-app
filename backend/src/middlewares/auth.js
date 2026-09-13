const { verifyToken } = require('../utils/helpers');
const { fail } = require('../utils/response');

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

/** Admin has all manager powers + more */
function authorizeAdminOrManager(req, res, next) {
  if (!req.user || !['admin', 'manager'].includes(req.user.role)) {
    return fail(res, 'Admin or manager access required', 403);
  }
  return next();
}

module.exports = { authenticate, authorize, authorizeAdminOrManager };
