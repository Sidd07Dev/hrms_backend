const GoalModel = require('../models/goal-model');
const notificationController = require('./notification-controller');

class GoalController {
    createGoal = async (req, res) => {
        try {
            const { userId, title, description, dueDate } = req.body;
            // Only Admin or Leader can assign goals
            if (!['admin', 'leader'].includes(req.user.type)) {
                return res.status(403).json({ success: false, message: 'Unauthorized to assign goals' });
            }
            // Admin/Leader assigns goal to a user
            const goal = new GoalModel({ user: userId || req.user._id, title, description, dueDate });
            await goal.save();
            
            if (userId && userId !== req.user._id.toString()) {
                await notificationController.createNotification(
                    userId,
                    'New Goal Assigned',
                    `You have been assigned a new goal: ${title}`,
                    'info'
                );
            }
            
            res.json({ success: true, message: 'Goal created', data: goal });
        } catch (error) {
            res.json({ success: false, message: error.message });
        }
    };

    getGoals = async (req, res) => {
        try {
            let filter = {};
            const userTypeLower = req.user.type ? req.user.type.toLowerCase() : '';
            if (userTypeLower === 'admin') {
                filter = {};
            } else if (userTypeLower === 'leader') {
                const TeamModel = require('../models/team-model');
                const UserModel = require('../models/user-model');
                const team = await TeamModel.findOne({ leader: req.user._id });
                if (team) {
                    const members = await UserModel.find({ team: team._id });
                    const memberIds = members.map(m => m._id);
                    filter = { user: { $in: memberIds } };
                } else {
                    filter = { user: req.user._id };
                }
            } else {
                filter = { user: req.user._id };
            }
            
            const goals = await GoalModel.find(filter).populate('user', 'name');
            res.json({ success: true, data: goals });
        } catch (error) {
            res.json({ success: false, message: error.message });
        }
    };

    updateGoalStatus = async (req, res) => {
        try {
            const { id } = req.params;
            const { status } = req.body;
            const goal = await GoalModel.findOneAndUpdate(
                { _id: id },
                { status },
                { new: true }
            );
            res.json({ success: true, message: 'Goal updated', data: goal });
        } catch (error) {
            res.json({ success: false, message: error.message });
        }
    };
}

module.exports = new GoalController();
