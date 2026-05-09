const express = require('express');
const router = express.Router();
const goalController = require('../controllers/goal-controller');
const assetController = require('../controllers/asset-controller');
const ticketController = require('../controllers/ticket-controller');

// Goals
router.post('/goals', goalController.createGoal);
router.get('/goals', goalController.getGoals);
router.put('/goals/:id/status', goalController.updateGoalStatus);

// Assets
router.post('/assets', assetController.createAsset);
router.get('/assets', assetController.getAssets);
router.put('/assets/:id/assign', assetController.assignAsset);

// Tickets
router.post('/tickets', ticketController.createTicket);
router.get('/tickets', ticketController.getTickets);
router.put('/tickets/:id/resolve', ticketController.resolveTicket);

module.exports = router;
