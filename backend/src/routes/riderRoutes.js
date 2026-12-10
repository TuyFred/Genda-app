const express = require('express');
const { validate } = require('../middlewares/validate');
const { authenticate, authorize } = require('../middlewares/auth');
const { upload } = require('../middlewares/upload');
const riders = require('../controllers/riderController');

const router = express.Router();

/** Nearby motors require login — no anonymous live GPS harvest */
router.get('/nearby', authenticate, riders.nearby);
router.post('/online', authenticate, authorize('rider'), riders.setOnline);
// No express-validator here — GPS heartbeats must soft-ack, never 422/500 the console
router.post('/location', authenticate, authorize('rider'), riders.updateLocation);
router.get('/subscription', authenticate, authorize('rider'), riders.subscriptionStatus);
router.post(
  '/subscribe',
  authenticate,
  authorize('rider'),
  (req, _res, next) => {
    req.uploadKind = 'payproof';
    next();
  },
  (req, res, next) => {
    upload.single('file')(req, res, (err) => {
      if (err) {
        return res.status(400).json({
          success: false,
          message: err.message || 'Upload failed. Use a photo or PDF under 12 MB.',
        });
      }
      return next();
    });
  },
  riders.subscribe
);
router.patch(
  '/profile',
  authenticate,
  authorize('rider'),
  riders.profileRules,
  validate,
  riders.updateProfile
);
router.post('/request-edit-access', authenticate, authorize('rider'), riders.requestEditAccess);
router.post('/submit-verification', authenticate, authorize('rider'), riders.submitForApproval);

module.exports = router;
