const SOS = require('../models/SOS');
const Guardian = require('../models/Guardian');
const User = require('../models/User');
const { logActivity } = require('./activityController');
const sendSOSEmail = require('../services/sendSOSEmail');
const crypto = require('crypto');
const { sendGuardianSms, sendGuardianPush } = require('../services/sendSOSNotifications');
const hashToken = (token) => crypto.createHash('sha256').update(token).digest('hex');
const getPublicFrontendUrl = () => (process.env.PUBLIC_FRONTEND_URL || process.env.FRONTEND_URL || 'http://localhost:5173').replace(/\/$/, '');

// Turns "", null and undefined into NaN (Number(null) would wrongly give 0)
const toNum = (v) => (v === undefined || v === null || v === '' ? NaN : Number(v));

const triggerSOS = async (req, res, next) => {
    try {
        const latitude = toNum(req.body.latitude);
        const longitude = toNum(req.body.longitude);
        const accuracy = toNum(req.body.accuracy);
        const notes = typeof req.body.notes === 'string' ? req.body.notes.trim().slice(0, 500) : undefined;

        if (
            !Number.isFinite(latitude) || !Number.isFinite(longitude) ||
            latitude < -90 || latitude > 90 || longitude < -180 || longitude > 180
        ) {
            res.status(400);
            throw new Error('A valid latitude and longitude are required to trigger SOS');
        }

        // Only verified, active guardians can receive the alert
        const guardians = await Guardian.find({
            userId: req.user.userId,
            status: 'active',
            isVerified: true
        });

        if (guardians.length === 0) {
            res.status(400);
            throw new Error(
                'No verified guardians yet. Ask your guardians to verify their email. If you need help now, call 112.'
            );
        }

        // Save the SOS first so a record exists even if the email step fails
        const trackingToken = crypto.randomBytes(32).toString('hex');
        const trackingUrl = `${getPublicFrontendUrl()}/track/${trackingToken}`;
        const sos = await SOS.create({
            userId: req.user.userId, latitude, longitude,
            latestLocation: { latitude, longitude, accuracy: Number.isFinite(accuracy) ? accuracy : undefined, recordedAt: new Date() },
            locationHistory: [{ latitude, longitude, accuracy: Number.isFinite(accuracy) ? accuracy : undefined, recordedAt: new Date() }],
            trackingTokenHash: hashToken(trackingToken),
            guardiansNotified: [], notes, status: 'triggered'
        });

        const user = await User.findById(req.user.userId).select('fullName');

        let emailResult = { sent: 0, failed: guardians.length, sentTo: [] };
        try {
            emailResult = await sendSOSEmail({
                guardians,
                userName: user?.fullName || 'Someone',
                lat: latitude,
                lon: longitude,
                accuracy,
                trackingUrl
            });
        } catch (mailErr) {
            console.error('SOS email error:', mailErr);
        }

        // SMS and push are independent channels; email remains a fallback.
        const [smsResult, pushResult] = await Promise.all([
            sendGuardianSms({ guardians, userName: user?.fullName || 'Someone', trackingUrl }).catch((e) => ({ sent: 0, reason: e.message })),
            sendGuardianPush({ guardians, userName: user?.fullName || 'Someone', trackingUrl }).catch((e) => ({ sent: 0, reason: e.message }))
        ]);
        sos.guardiansNotified = guardians.map((guardian) => guardian._id);
        await sos.save();

        // A logging problem must never turn a sent SOS into an error
        try {
            await logActivity(req.user.userId, 'sos_triggered', {
                sosId: sos._id,
                latitude,
                longitude,
                emailsSent: emailResult.sent, smsSent: smsResult.sent, pushSent: pushResult.sent
            });
        } catch (logErr) {
            console.error('Activity log failed:', logErr);
        }

        // Never expose the stored token hash in API responses.
        const safeSosData = sos.toObject();
        delete safeSosData.trackingTokenHash;

        // Keep the SOS session manageable even if provider credentials are not configured.
        if (emailResult.sent === 0 && smsResult.sent === 0 && pushResult.sent === 0) {
            return res.status(201).json({
                success: true,
                message: 'SOS session created, but no notification provider confirmed delivery. Call your guardians or 112 directly and share the tracking link.',
                data: { ...safeSosData, trackingUrl, notifications: { email: emailResult.sent, sms: smsResult.sent, push: pushResult.sent } }
            });
        }

        res.status(201).json({
            success: true,
            message: `SOS activated. Email: ${emailResult.sent}, SMS: ${smsResult.sent}, push: ${pushResult.sent}.`,
            data: { ...safeSosData, trackingUrl, notifications: { email: emailResult.sent, sms: smsResult.sent, push: pushResult.sent } }
        });
    } catch (err) {
        next(err);
    }
};

const getSOSHistory = async (req, res, next) => {
    try {
        const history = await SOS.find({ userId: req.user.userId }).sort({ triggeredAt: -1 }).populate('guardiansNotified');
        res.status(200).json({ success: true, message: 'SOS history fetched', data: history });
    } catch (err) {
        next(err);
    }
};

const resolveSOS = async (req, res, next) => {
    try {
        const { id } = req.params;
        const sos = await SOS.findOne({ _id: id, userId: req.user.userId });

        if (!sos) {
            res.status(404);
            throw new Error('SOS record not found');
        }

        if (sos.status === 'resolved') {
            res.status(400);
            throw new Error('SOS already resolved');
        }

        sos.status = 'resolved';
        sos.resolvedAt = Date.now();
        await sos.save();

        res.status(200).json({ success: true, message: 'SOS resolved', data: sos });
    } catch (err) {
        next(err);
    }
};

const getSOS = async (req, res, next) => {
    try {
        const { id } = req.params;
        const sos = await SOS.findOne({ _id: id, userId: req.user.userId }).populate('guardiansNotified');

        if (!sos) {
            res.status(404);
            throw new Error('SOS record not found');
        }

        res.status(200).json({ success: true, message: 'SOS record fetched', data: sos });
    } catch (err) {
        next(err);
    }
};

const updateSOSLocation = async (req, res, next) => {
    try {
        const { id } = req.params;
        const latitude = toNum(req.body.latitude);
        const longitude = toNum(req.body.longitude);
        const accuracy = toNum(req.body.accuracy);
        if (!Number.isFinite(latitude) || !Number.isFinite(longitude) || latitude < -90 || latitude > 90 || longitude < -180 || longitude > 180) {
            return res.status(400).json({ success: false, message: 'Valid latitude and longitude are required' });
        }
        const sos = await SOS.findOne({ _id: id, userId: req.user.userId, status: 'triggered' });
        if (!sos) return res.status(404).json({ success: false, message: 'Active SOS session not found' });
        const point = { latitude, longitude, accuracy: Number.isFinite(accuracy) ? accuracy : undefined, recordedAt: new Date() };
        sos.latitude = latitude; sos.longitude = longitude; sos.latestLocation = point;
        sos.locationHistory.push(point);
        if (sos.locationHistory.length > 100) sos.locationHistory = sos.locationHistory.slice(-100);
        await sos.save();
        return res.json({ success: true, message: 'Location updated', data: { recordedAt: point.recordedAt } });
    } catch (err) { next(err); }
};

// Public read-only endpoint for the unguessable guardian tracking link.
const getPublicTracking = async (req, res, next) => {
    try {
        res.set('Cache-Control', 'no-store, no-cache, must-revalidate, private');
        const tokenHash = hashToken(req.params.token || '');
        const sos = await SOS.findOne({ trackingTokenHash: tokenHash }).select('+trackingTokenHash').populate('userId', 'fullName');
        if (!sos) return res.status(404).json({ success: false, message: 'Tracking link is invalid or has expired' });
        if (sos.status !== 'triggered') return res.status(410).json({ success: true, active: false, message: 'SOS has been resolved. Live tracking has ended.' });
        const location = sos.latestLocation || { latitude: sos.latitude, longitude: sos.longitude, recordedAt: sos.triggeredAt };
        return res.json({ success: true, active: true, data: {
            sosId: sos._id, userName: sos.userId?.fullName || 'PinkAlert user',
            status: sos.status, triggeredAt: sos.triggeredAt,
            location: { latitude: location.latitude, longitude: location.longitude, accuracy: location.accuracy, recordedAt: location.recordedAt }
        } });
    } catch (err) { next(err); }
};


const registerTrackingPushToken = async (req, res, next) => {
    try {
        res.set('Cache-Control', 'no-store');
        const tokenHash = hashToken(req.params.token || '');
        const fcmToken = String(req.body.fcmToken || '').trim();
        if (!fcmToken || fcmToken.length > 4096) return res.status(400).json({ success: false, message: 'A valid FCM token is required' });
        const sos = await SOS.findOne({ trackingTokenHash: tokenHash, status: 'triggered' });
        if (!sos) return res.status(410).json({ success: false, message: 'This SOS tracking session is no longer active' });
        await Guardian.updateMany({ _id: { $in: sos.guardiansNotified } }, { $addToSet: { fcmTokens: fcmToken } });
        return res.json({ success: true, message: 'This device is registered for PinkAlert emergency push alerts' });
    } catch (err) { next(err); }
};

module.exports = { triggerSOS, getSOSHistory, resolveSOS, getSOS, updateSOSLocation, getPublicTracking, registerTrackingPushToken };