const express = require('express');
const { validate } = require('../middlewares/validate');
const { authenticate } = require('../middlewares/auth');
const rides = require('../controllers/rideController');

const router = express.Router();

router.post('/estimate', authenticate, rides.estimateRules, validate, rides.estimate);
router.post('/book', authenticate, rides.bookRules, validate, rides.book);
router.post('/:id/offer', authenticate, rides.offerRules, validate, rides.offerToRider);
router.post('/:id/check-offer', authenticate, rides.checkOfferTimeout);
router.get('/mine', authenticate, rides.myRides);
router.get('/mine/export', authenticate, rides.exportMine);
router.get('/stats/me', authenticate, rides.myStats);
router.get('/:id', authenticate, rides.getRide);
router.patch('/:id/status', authenticate, rides.updateStatus);
router.post('/:id/ping', authenticate, rides.pingLocation);
router.post('/:id/arrive', authenticate, rides.confirmArrival);
router.post('/:id/respond', authenticate, rides.respond);
router.post('/:id/rate', authenticate, rides.rateRide);
router.post('/:id/sos', authenticate, rides.sos);

module.exports = router;
