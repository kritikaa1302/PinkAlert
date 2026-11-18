const mongoose = require('mongoose');
const User = require('../models/User');
const Guardian = require('../models/Guardian');
const SOS = require('../models/SOS');
const Activity = require('../models/Activity');
const { logActivity } = require('./activityController');

const DAY = 24 * 60 * 60 * 1000;
const escapeRegex = (s) => String(s).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const pageParams = (q, defLimit = 20) => {
    const page = Math.max(1, parseInt(q.page, 10) || 1);
    const limit = Math.min(100, Math.max(1, parseInt(q.limit, 10) || defLimit));
    return { page, limit, skip: (page - 1) * limit };
};

// GET /api/admin/stats
const getStats = async (req, res, next) => {
    try {
        const since7 = new Date(Date.now() - 7 * DAY);
        const since24 = new Date(Date.now() - DAY);

        const [
            totalUsers, verifiedUsers, newUsers7d, inactiveUsers,
            totalGuardians, verifiedGuardians,
            totalSOS, activeSOS, sos24h, sosPerDay,
        ] = await Promise.all([
            User.countDocuments(),
            User.countDocuments({ isEmailVerified: true }),
            User.countDocuments({ createdAt: { $gte: since7 } }),
            User.countDocuments({ isActive: false }),
            Guardian.countDocuments(),
            Guardian.countDocuments({ isVerified: true }),
            SOS.countDocuments(),
            SOS.countDocuments({ status: 'triggered' }),
            SOS.countDocuments({ triggeredAt: { $gte: since24 } }),
            SOS.aggregate([
                { $match: { triggeredAt: { $gte: since7 } } },
                { $group: {
                    _id: { $dateToString: { format: '%Y-%m-%d', date: '$triggeredAt', timezone: 'Asia/Kolkata' } },
                    count: { $sum: 1 },
                } },
                { $sort: { _id: 1 } },
            ]),
        ]);

        res.json({
            success: true,
            message: 'Stats fetched',
            data: {
                users: { total: totalUsers, verified: verifiedUsers, new7d: newUsers7d, deactivated: inactiveUsers },
                guardians: { total: totalGuardians, verified: verifiedGuardians },
                sos: { total: totalSOS, active: activeSOS, last24h: sos24h },
                sosPerDay: sosPerDay.map((d) => ({ date: d._id, count: d.count })),
            },
        });
    } catch (err) { next(err); }
};

// GET /api/admin/users?q=&page=&limit=
const getUsers = async (req, res, next) => {
    try {
        const { page, limit, skip } = pageParams(req.query);
        const filter = {};
        if (req.query.q) {
            const rx = new RegExp(escapeRegex(String(req.query.q).slice(0, 60)), 'i');
            filter.$or = [{ fullName: rx }, { email: rx }, { phone: rx }];
        }

        const [users, total] = await Promise.all([
            User.find(filter).sort({ createdAt: -1 }).skip(skip).limit(limit)
                .select('fullName email phone role isActive isEmailVerified createdAt lastLogin'),
            User.countDocuments(filter),
        ]);

        const ids = users.map((u) => u._id);
        const [guardianCounts, sosCounts] = await Promise.all([
            Guardian.aggregate([{ $match: { userId: { $in: ids } } }, { $group: { _id: '$userId', n: { $sum: 1 } } }]),
            SOS.aggregate([{ $match: { userId: { $in: ids } } }, { $group: { _id: '$userId', n: { $sum: 1 } } }]),
        ]);
        const g = Object.fromEntries(guardianCounts.map((x) => [String(x._id), x.n]));
        const s = Object.fromEntries(sosCounts.map((x) => [String(x._id), x.n]));

        res.json({
            success: true,
            message: 'Users fetched',
            data: {
                items: users.map((u) => ({
                    ...u.toJSON(),
                    guardianCount: g[String(u._id)] || 0,
                    sosCount: s[String(u._id)] || 0,
                })),
                total, page, pages: Math.ceil(total / limit),
            },
        });
    } catch (err) { next(err); }
};

// GET /api/admin/users/:id  (profile + guardians + recent SOS)
const getUserDetail = async (req, res, next) => {
    try {
        if (!mongoose.isValidObjectId(req.params.id)) {
            res.status(400); throw new Error('Invalid user id');
        }
        const user = await User.findById(req.params.id);
        if (!user) { res.status(404); throw new Error('User not found'); }
        const [guardians, sos] = await Promise.all([
            Guardian.find({ userId: user._id }),
            SOS.find({ userId: user._id }).sort({ triggeredAt: -1 }).limit(10),
        ]);
        res.json({ success: true, message: 'User fetched', data: { user, guardians, sos } });
    } catch (err) { next(err); }
};

// PUT /api/admin/users/:id/status   body: { isActive: boolean }
const setUserStatus = async (req, res, next) => {
    try {
        if (!mongoose.isValidObjectId(req.params.id)) {
            res.status(400); throw new Error('Invalid user id');
        }
        if (typeof req.body.isActive !== 'boolean') {
            res.status(400); throw new Error('isActive (true/false) is required');
        }
        if (String(req.params.id) === String(req.user.userId)) {
            res.status(400); throw new Error('You cannot change your own status');
        }
        const user = await User.findById(req.params.id);
        if (!user) { res.status(404); throw new Error('User not found'); }
        if (user.role === 'admin') {
            res.status(400); throw new Error('Admin accounts cannot be deactivated here');
        }
        user.isActive = req.body.isActive;
        await user.save();
        await logActivity(req.user.userId, 'admin_action', {
            type: req.body.isActive ? 'user_activated' : 'user_deactivated',
            targetUserId: user._id,
        });
        res.json({ success: true, message: user.isActive ? 'User activated' : 'User deactivated', data: user });
    } catch (err) { next(err); }
};

// GET /api/admin/sos?status=triggered|resolved&page=&limit=
const getAllSOS = async (req, res, next) => {
    try {
        const { page, limit, skip } = pageParams(req.query);
        const filter = {};
        if (['triggered', 'resolved'].includes(req.query.status)) filter.status = req.query.status;

        const [items, total] = await Promise.all([
            SOS.find(filter).sort({ triggeredAt: -1 }).skip(skip).limit(limit)
                .populate('userId', 'fullName email phone'),
            SOS.countDocuments(filter),
        ]);

        res.json({
            success: true,
            message: 'SOS records fetched',
            data: {
                items: items.map((s) => ({
                    _id: s._id,
                    user: s.userId,
                    latitude: s.latitude,
                    longitude: s.longitude,
                    status: s.status,
                    triggeredAt: s.triggeredAt,
                    resolvedAt: s.resolvedAt,
                    guardiansNotified: s.guardiansNotified.length,
                    notes: s.notes,
                    mapsLink: `https://www.google.com/maps?q=${s.latitude},${s.longitude}`,
                })),
                total, page, pages: Math.ceil(total / limit),
            },
        });
    } catch (err) { next(err); }
};

// PUT /api/admin/sos/:id/resolve
const resolveAnySOS = async (req, res, next) => {
    try {
        if (!mongoose.isValidObjectId(req.params.id)) {
            res.status(400); throw new Error('Invalid SOS id');
        }
        const sos = await SOS.findById(req.params.id);
        if (!sos) { res.status(404); throw new Error('SOS record not found'); }
        if (sos.status === 'resolved') { res.status(400); throw new Error('SOS already resolved'); }
        sos.status = 'resolved';
        sos.resolvedAt = new Date();
        await sos.save();
        await logActivity(req.user.userId, 'admin_action', { type: 'sos_resolved', sosId: sos._id });
        res.json({ success: true, message: 'SOS resolved', data: sos });
    } catch (err) { next(err); }
};

// GET /api/admin/activities?action=&page=&limit=
const getAllActivities = async (req, res, next) => {
    try {
        const { page, limit, skip } = pageParams(req.query, 30);
        const filter = {};
        if (['login', 'logout', 'map_opened', 'sos_triggered', 'admin_action'].includes(req.query.action)) {
            filter.action = req.query.action;
        }
        const [items, total] = await Promise.all([
            Activity.find(filter).sort({ timestamp: -1 }).skip(skip).limit(limit)
                .populate('userId', 'fullName email'),
            Activity.countDocuments(filter),
        ]);
        res.json({ success: true, message: 'Activities fetched', data: { items, total, page, pages: Math.ceil(total / limit) } });
    } catch (err) { next(err); }
};

module.exports = { getStats, getUsers, getUserDetail, setUserStatus, getAllSOS, resolveAnySOS, getAllActivities };
