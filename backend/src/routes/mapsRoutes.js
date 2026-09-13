const express = require('express');
const maps = require('../controllers/mapsController');
const { authenticate } = require('../middlewares/auth');

const router = express.Router();

// Public: place search works while typing (web + phone)
router.get('/status', maps.status);
router.get('/autocomplete', maps.autocomplete);
router.get('/place', maps.details);
router.get('/geocode', maps.geocode);
router.get('/nearby', maps.nearby);

// Auth: road directions for fare / live route
router.get('/directions', authenticate, maps.directions);

module.exports = router;
