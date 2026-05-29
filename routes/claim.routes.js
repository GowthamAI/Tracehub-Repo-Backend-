const express = require('express');
const router = express.Router();
const auth = require('../middleware/auth.middleware');
const admin = require('../middleware/admin.middleware');
const upload = require('../middleware/upload.middleware');

const {
  createClaim,
  getMyClaims,
  getAllClaims,
  updateClaimStatus,
  markAsCollected,
  initiateHandoff,
  verifyHandoff,
  resendOTP,
} = require('../controllers/claim.controller');

router.post('/',         auth, upload.single('proof_image'), createClaim);
router.get('/my',        auth,         getMyClaims);
router.get('/all',       auth, admin,  getAllClaims);
router.patch('/:id',     auth, admin,  updateClaimStatus);
router.post('/:id/collect', auth, admin, markAsCollected);
router.post('/:id/handoff/initiate', auth, admin, initiateHandoff);
router.post('/:id/handoff/verify', auth, admin, verifyHandoff);
router.post('/:id/resend-otp', auth, admin, resendOTP);

module.exports = router;
