const express = require('express');
const { triggerSOS, getSOSHistory, resolveSOS, getSOS, updateSOSLocation, getPublicTracking, registerTrackingPushToken } = require('../controllers/sosController');
const { verifyToken } = require('../middleware/authMiddleware');

const router = express.Router();

// Public, read-only guardian link. Token is high-entropy and stored hashed.
router.get('/track/:token', getPublicTracking);
router.post('/track/:token/push-token', registerTrackingPushToken);

router.use(verifyToken);

router.post('/trigger', triggerSOS);
router.get('/history', getSOSHistory);
router.post('/:id/location', updateSOSLocation);
router.route('/:id')
    .get(getSOS)
    .put(resolveSOS);
router.put('/:id/resolve', resolveSOS);

module.exports = router;
