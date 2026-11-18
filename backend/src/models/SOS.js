const mongoose = require('mongoose');

const sosSchema = new mongoose.Schema({
    userId: {
        type: mongoose.Schema.Types.ObjectId,
        ref: 'User',
        required: true
    },
    latitude: {
        type: Number,
        required: true
    },
    longitude: {
        type: Number,
        required: true
    },
    status: {
        type: String,
        enum: ['triggered', 'resolved'],
        default: 'triggered'
    },
    triggeredAt: {
        type: Date,
        default: Date.now
    },
    resolvedAt: {
        type: Date
    },
    guardiansNotified: [{
        type: mongoose.Schema.Types.ObjectId,
        ref: 'Guardian'
    }],
    notes: { type: String },
    // Raw tracking tokens are never stored; only SHA-256 hashes are persisted.
    trackingTokenHash: { type: String, select: false, index: true },
    latestLocation: {
        latitude: Number,
        longitude: Number,
        accuracy: Number,
        speed: Number,
        heading: Number,
        recordedAt: Date
    },
    locationHistory: [{
        latitude: Number,
        longitude: Number,
        accuracy: Number,
        recordedAt: { type: Date, default: Date.now }
    }]
});

const SOS = mongoose.model('SOS', sosSchema);
module.exports = SOS;
