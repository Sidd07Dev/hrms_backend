const express = require('express');
const router = express.Router();
const messageController = require('../controllers/message-controller');
const asyncMiddleware = require('../middlewares/async-middleware');

router.post('/send', asyncMiddleware(messageController.sendMessage));
router.get('/chat-list', asyncMiddleware(messageController.getChatList));
router.get('/admins/list', asyncMiddleware(messageController.getAdminsList));
router.get('/:userId', asyncMiddleware(messageController.getMessages));

module.exports = router;
