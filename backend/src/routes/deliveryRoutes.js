const express = require('express');
const { validate } = require('../middlewares/validate');
const { authenticate, authorize } = require('../middlewares/auth');
const deliveries = require('../controllers/deliveryController');

const router = express.Router();

router.post('/estimate', authenticate, deliveries.estimateRules, validate, deliveries.estimate);
router.post('/', authenticate, deliveries.createRules, validate, deliveries.create);
router.get('/mine', authenticate, deliveries.myDeliveries);
router.get('/rider-inbox', authenticate, authorize('rider'), deliveries.riderInbox);
router.patch('/:id/status', authenticate, deliveries.updateStatus);

module.exports = router;
