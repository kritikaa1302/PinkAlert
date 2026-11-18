const User = require('../models/User');

// Must run after verifyToken. The role is read from the database on every
// request (not from the JWT), so removing admin rights takes effect at once.
const adminOnly = async (req, res, next) => {
    try {
        const user = await User.findById(req.user.userId).select('role isActive');
        if (!user || !user.isActive || user.role !== 'admin') {
            return res.status(403).json({ success: false, message: 'Admin access required' });
        }
        next();
    } catch (err) {
        next(err);
    }
};

module.exports = { adminOnly };
