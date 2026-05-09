const Notification = require('../models/notification-model');

class NotificationController {
    async getNotifications(req, res) {
        try {
            const notifications = await Notification.find({ userId: req.user._id })
                .sort({ createdAt: -1 })
                .limit(20);
            return res.json({ success: true, data: notifications });
        } catch (error) {
            console.error(error);
            return res.status(500).json({ success: false, message: 'Server error' });
        }
    }

    async markAsRead(req, res) {
        try {
            const { id } = req.params;
            await Notification.findByIdAndUpdate(id, { isRead: true });
            return res.json({ success: true, message: 'Notification marked as read' });
        } catch (error) {
            console.error(error);
            return res.status(500).json({ success: false, message: 'Server error' });
        }
    }

    async markAllAsRead(req, res) {
        try {
            await Notification.updateMany({ userId: req.user._id, isRead: false }, { isRead: true });
            return res.json({ success: true, message: 'All notifications marked as read' });
        } catch (error) {
            console.error(error);
            return res.status(500).json({ success: false, message: 'Server error' });
        }
    }

    // Helper method to create notification (not an API endpoint)
    async createNotification(userId, title, message, type = 'info') {
        try {
            const notification = new Notification({
                userId,
                title,
                message,
                type
            });
            await notification.save();
            return notification;
        } catch (error) {
            console.error('Failed to create notification', error);
        }
    }
}

module.exports = new NotificationController();
