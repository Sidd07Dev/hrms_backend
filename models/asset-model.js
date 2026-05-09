const mongoose = require('mongoose');
const Schema = mongoose.Schema;

const AssetSchema = new Schema({
    name: { type: String, required: true },
    type: { type: String, enum: ['Laptop', 'Monitor', 'Mobile', 'Access Card', 'Other'], default: 'Other' },
    assignedTo: { type: Schema.Types.ObjectId, ref: 'User', default: null },
    status: { type: String, enum: ['Available', 'Assigned', 'Returned'], default: 'Available' }
}, { timestamps: true });

module.exports = mongoose.model('Asset', AssetSchema);
