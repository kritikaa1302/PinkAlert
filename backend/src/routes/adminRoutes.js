const express = require('express');
const { verifyToken } = require('../middleware/authMiddleware');
const { adminOnly } = require('../middleware/adminMiddleware');
const c = require('../controllers/adminController');

const router = express.Router();

router.use(verifyToken, adminOnly);

router.get('/stats', c.getStats);
router.get('/users', c.getUsers);
router.get('/users/:id', c.getUserDetail);
router.put('/users/:id/status', c.setUserStatus);
router.get('/sos', c.getAllSOS);
router.put('/sos/:id/resolve', c.resolveAnySOS);
router.get('/activities', c.getAllActivities);

module.exports = router;
