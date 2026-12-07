const express = require('express');
const { authenticate } = require('../middlewares/auth');
const { upload } = require('../middlewares/upload');
const ctrl = require('../controllers/uploadController');

const router = express.Router();

router.get('/mine', authenticate, ctrl.getMyDocuments);

router.post(
  '/avatar',
  authenticate,
  (req, _res, next) => {
    req.uploadKind = 'avatar';
    next();
  },
  upload.single('file'),
  ctrl.uploadAvatar
);

router.post(
  '/support',
  authenticate,
  (req, _res, next) => {
    req.uploadKind = 'support';
    next();
  },
  upload.single('file'),
  ctrl.uploadSupportDoc
);

router.post(
  '/rider-doc',
  authenticate,
  (req, _res, next) => {
    req.uploadKind = 'riderdoc';
    next();
  },
  upload.single('file'),
  ctrl.uploadRiderDocument
);

module.exports = router;
