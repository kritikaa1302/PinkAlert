
const express = require('express');

const {
    addGuardian,
    getGuardians,
    removeGuardian,
    updateGuardian,
    verifyGuardian,
    resendVerification,
    registerGuardianPushToken
} = require('../controllers/guardianController');

const { verifyToken } = require('../middleware/authMiddleware');

const router = express.Router();

// PUBLIC: guardian verifies email and registers their device
router.post('/verify/:token', verifyGuardian);
router.post('/register-push', registerGuardianPushToken);

// Everything below requires the PinkAlert user's login
router.use(verifyToken);

router.route('/')
    .post(addGuardian)
    .get(getGuardians);

router.post('/:id/resend', resendVerification);

router.route('/:id')
    .put(updateGuardian)
    .delete(removeGuardian);

module.exports = router;
