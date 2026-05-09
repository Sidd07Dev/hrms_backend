const router = require('express').Router();
const notificationController = require('../controllers/notification-controller');
const { auth } = require('../middlewares/auth-middleware');

router.get('/', auth, notificationController.getNotifications);
router.put('/:id/read', auth, notificationController.markAsRead);
router.put('/read-all', auth, notificationController.markAllAsRead);

module.exports = router;
