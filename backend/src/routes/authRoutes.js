const express = require('express');
const { validate } = require('../middlewares/validate');
const { authenticate } = require('../middlewares/auth');
const auth = require('../controllers/authController');

const router = express.Router();

router.post('/register', auth.registerRules, validate, auth.register);
router.post('/login', auth.loginRules, validate, auth.login);
router.post('/verify-email', auth.verifyRules, validate, auth.verifyEmail);
router.post('/resend-otp', auth.resendOtp);
router.post('/forgot-password', auth.forgotRules, validate, auth.forgotPassword);
router.post('/reset-password', auth.resetRules, validate, auth.resetPassword);
router.get('/me', authenticate, auth.me);
router.patch('/me', authenticate, auth.updateMeRules, validate, auth.updateMe);
router.delete('/me', authenticate, auth.deleteMyAccount);

module.exports = router;
