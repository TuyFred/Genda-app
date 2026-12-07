const express = require('express');
const { authenticate } = require('../middlewares/auth');
const sub = require('../controllers/subscriptionController');

const router = express.Router();

router.post('/premium', authenticate, sub.subscribePassengerPremium);
router.get('/referrals', authenticate, sub.referralStats);

module.exports = router;
