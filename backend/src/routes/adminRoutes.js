const express = require('express');
const { authenticate, authorizeAdminOrManager, authorize } = require('../middlewares/auth');
const { upload } = require('../middlewares/upload');
const admin = require('../controllers/adminController');
const manage = require('../controllers/adminManageController');
const messages = require('../controllers/adminMessagesController');

const router = express.Router();

router.post('/complaints', authenticate, admin.createComplaint);

router.use(authenticate, authorizeAdminOrManager);

router.get('/reports/export', admin.exportReport);
router.get('/dashboard', admin.dashboard);
router.get('/users', manage.listUsers);
router.get('/users/:id/history', manage.userHistory);
router.get('/users/:id', manage.getUser);
router.post('/users', manage.createUser);
router.post(
  '/users/:id/documents',
  (req, _res, next) => {
    req.uploadKind = 'admindoc';
    next();
  },
  upload.single('file'),
  manage.uploadUserDocument
);
router.patch('/users/:id', manage.updateUser);
router.post('/users/:id/reset-password', manage.resetUserPassword);
router.delete('/users/:id', authorize('admin'), manage.deleteUser);
router.patch('/users/:id/active', manage.setUserActive);
router.post('/free-access', manage.setFreeAccess);
router.post('/users/:id/free-access', manage.setFreeAccess);
router.post('/riders/:id/free-access', manage.setFreeAccess);
router.post('/users/:id/assign-plan', authorize('admin'), manage.assignPlan);

router.get('/rides', manage.listRides);
router.get('/rides/:id', manage.getRideDetail);
router.get('/riders', manage.listRiders);
router.get('/reviews', manage.listReviews);

router.get('/plans', manage.listPlans);
router.post('/plans', authorize('admin'), manage.createPlan);
router.patch('/plans/:id', authorize('admin'), manage.updatePlan);
router.delete('/plans/:id', authorize('admin'), manage.deletePlan);

router.get('/pricing', admin.getPricing);
router.get('/live', admin.liveMap);
router.patch('/riders/:id/offline', admin.forceRiderOffline);
router.patch('/riders/:id/online', admin.forceRiderOnline);
router.get('/sos', admin.listSos);
router.get('/complaints', admin.listComplaints);
router.patch('/complaints/:id', admin.resolveComplaint);
router.post('/pricing', admin.updatePricing);
router.patch('/riders/:id/verify', admin.verifyRider);
router.patch('/riders/:id/edit-access', admin.setRiderEditAccess);
router.get('/payment-settings', admin.getPaymentSettings);
router.patch('/payment-settings', admin.updatePaymentSettings);
router.get('/subscription-payments', manage.listPayments);
router.patch('/subscription-payments/:id', admin.confirmSubscriptionPayment);

router.get('/messages', messages.listBroadcasts);
router.get('/messages/:id', messages.getBroadcast);
router.post('/messages', messages.sendBroadcast);
router.post('/messages/:id/reply', messages.staffReply);

module.exports = router;
