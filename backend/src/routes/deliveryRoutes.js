const express = require('express');
const { validate } = require('../middlewares/validate');
const { authenticate } = require('../middlewares/auth');
const deliveries = require('../controllers/deliveryController');

const router = express.Router();

router.post('/', authenticate, deliveries.createRules, validate, deliveries.create);
router.get('/mine', authenticate, deliveries.myDeliveries);
router.get('/rider-inbox', authenticate, deliveries.riderInbox);
router.patch('/:id/status', authenticate, deliveries.updateStatus);

module.exports = router;
