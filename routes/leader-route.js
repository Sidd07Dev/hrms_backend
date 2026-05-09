const router = require('express').Router();
const asyncMiddleware = require('../middlewares/async-middleware');
const userController = require('../controllers/user-controller');
const goalController = require('../controllers/goal-controller');
const leaderController = require('../controllers/leader-controller');
const upload = require('../services/file-upload-service');

router.patch('/user',upload.single('profile'),asyncMiddleware(userController.updateUser));      // Update Self Profile
router.get('/team', asyncMiddleware(leaderController.getTeam));
router.get('/team/members', asyncMiddleware(leaderController.getTeamMembers));
router.get('/goals', asyncMiddleware(goalController.getGoals)); // Leader can view goals
router.post('/goals', asyncMiddleware(goalController.createGoal)); // Leader can assign goal
router.put('/goals/:id/status', asyncMiddleware(goalController.updateGoalStatus)); // Leader can update status 
                  // Team Members


module.exports = router;