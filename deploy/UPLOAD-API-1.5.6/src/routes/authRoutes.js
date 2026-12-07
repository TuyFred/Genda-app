const express = require('express');
const { validate } = require('../middlewares/validate');
const { authenticate } = require('../middlewares/auth');
const { createRateLimiter } = require('../middlewares/rateLimit');
const auth = require('../controllers/authController');

const router = express.Router();

const authBurst = createRateLimiter({
  windowMs: 15 * 60 * 1000,
  max: 40,
  message: 'Too many auth attempts. Wait 15 minutes and try again.',
});
const loginBurst = createRateLimiter({
  windowMs: 15 * 60 * 1000,
  max: 20,
  message: 'Too many login attempts. Wait 15 minutes and try again.',
});
const otpBurst = createRateLimiter({
  windowMs: 15 * 60 * 1000,
  max: 10,
  message: 'Too many verification requests. Wait 15 minutes and try again.',
});

router.post('/register', authBurst, auth.registerRules, validate, auth.register);
router.post('/login', loginBurst, auth.loginRules, validate, auth.login);
router.post('/verify-email', otpBurst, auth.verifyRules, validate, auth.verifyEmail);
router.post('/resend-otp', otpBurst, auth.resendOtp);
router.post('/forgot-password', authBurst, auth.forgotRules, validate, auth.forgotPassword);
router.post('/reset-password', authBurst, auth.resetRules, validate, auth.resetPassword);
router.get('/me', authenticate, auth.me);
router.patch('/me', authenticate, auth.updateMeRules, validate, auth.updateMe);
router.delete('/me', authenticate, auth.deleteMyAccount);

module.exports = router;
