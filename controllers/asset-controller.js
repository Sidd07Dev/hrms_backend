const AssetModel = require('../models/asset-model');
const notificationController = require('./notification-controller');

class AssetController {
    createAsset = async (req, res) => {
        try {
            const { name, type, userId } = req.body;
            const asset = new AssetModel({ 
                name, 
                type,
                assignedTo: userId || null,
                status: userId ? 'Assigned' : 'Available'
            });
            await asset.save();
            
            if (userId) {
                await notificationController.createNotification(
                    userId,
                    'Asset Assigned',
                    `You have been assigned a new asset: ${name}`,
                    'success'
                );
            }
            
            res.json({ success: true, message: 'Asset created', data: asset });
        } catch (error) {
            res.json({ success: false, message: error.message });
        }
    };

    getAssets = async (req, res) => {
        try {
            // Admin sees all, Employee sees assigned to them
            const filter = req.user.type === 'admin' ? {} : { assignedTo: req.user._id };
            const assets = await AssetModel.find(filter).populate('assignedTo', 'name email');
            res.json({ success: true, data: assets });
        } catch (error) {
            res.json({ success: false, message: error.message });
        }
    };

    assignAsset = async (req, res) => {
        try {
            const { id } = req.params;
            const { userId } = req.body;
            const asset = await AssetModel.findByIdAndUpdate(
                id,
                { assignedTo: userId, status: userId ? 'Assigned' : 'Available' },
                { new: true }
            );
            
            if (userId) {
                await notificationController.createNotification(
                    userId,
                    'Asset Assigned',
                    `You have been assigned an asset: ${asset.name}`,
                    'success'
                );
            }
            
            res.json({ success: true, message: 'Asset assignment updated', data: asset });
        } catch (error) {
            res.json({ success: false, message: error.message });
        }
    };
}

module.exports = new AssetController();
