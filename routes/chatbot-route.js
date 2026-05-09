const express = require('express');
const router = express.Router();
const chatbotController = require('../controllers/chatbot-controller');

router.post('/ask', chatbotController.ask);
router.get('/suggestions', chatbotController.generateSuggestions);
router.get('/sessions', chatbotController.getSessions);
router.get('/session/:id', chatbotController.getSession);

module.exports = router;
