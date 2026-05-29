const express = require('express');
const router = express.Router();
const auth = require('../middleware/auth.middleware');
const admin = require('../middleware/admin.middleware');
const { getMyMatches, getAllMatches } = require('../controllers/match.controller');

router.get('/',     auth,         getMyMatches);
router.get('/all',  auth, admin,  getAllMatches);

module.exports = router;
