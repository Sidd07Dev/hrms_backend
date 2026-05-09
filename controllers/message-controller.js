const MessageModel = require('../models/message-model');
const UserModel = require('../models/user-model');
const ErrorHandler = require('../utils/error-handler');

class MessageController {
    sendMessage = async (req, res, next) => {
        try {
            const { receiverId, message } = req.body;
            const senderId = req.user._id;

            if (!receiverId || !message) {
                return next(ErrorHandler.badRequest('Receiver ID and message are required'));
            }

            const newMessage = await MessageModel.create({
                senderId,
                receiverId,
                message
            });

            res.json({ success: true, data: newMessage });
        } catch (error) {
            next(error);
        }
    }

    getMessages = async (req, res, next) => {
        try {
            const { userId } = req.params;
            const currentUserId = req.user._id;

            const messages = await MessageModel.find({
                $or: [
                    { senderId: currentUserId, receiverId: userId },
                    { senderId: userId, receiverId: currentUserId }
                ]
            }).sort({ createdAt: 1 });

            res.json({ success: true, data: messages });
        } catch (error) {
            next(error);
        }
    }

    getChatList = async (req, res, next) => {
        try {
            const currentUserId = req.user._id;
            
            // Find all unique users the current user has chatted with
            const messages = await MessageModel.find({
                $or: [{ senderId: currentUserId }, { receiverId: currentUserId }]
            }).sort({ createdAt: -1 });

            const userIds = new Set();
            messages.forEach(msg => {
                if (msg.senderId.toString() !== currentUserId.toString()) {
                    userIds.add(msg.senderId.toString());
                }
                if (msg.receiverId.toString() !== currentUserId.toString()) {
                    userIds.add(msg.receiverId.toString());
                }
            });

            const users = await UserModel.find({ _id: { $in: Array.from(userIds) } }).select('name email type image');

            res.json({ success: true, data: users });
        } catch (error) {
            next(error);
        }
    }

    getAdminsList = async (req, res, next) => {
        try {
            const admins = await UserModel.find({ type: 'admin' }).select('name email type image');
            res.json({ success: true, data: admins });
        } catch (error) {
            next(error);
        }
    }
}

module.exports = new MessageController();
