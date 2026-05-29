const express = require('express');
const router = express.Router();
const auth = require('../middleware/auth.middleware');
const admin = require('../middleware/admin.middleware');
const {
  getStats,
  getAllUsers,
  updateUserRole,
  deleteUser,
  warnUser,
  getAllItems,
  deleteLostItem,
  deleteFoundItem,
  updateItemStatus,
  getReportsData,
  getReturnHistory,
} = require('../controllers/admin.controller');
const { getAllMatches } = require('../controllers/match.controller');
const { getAllClaims, updateClaimStatus } = require('../controllers/claim.controller');

// All admin routes require auth + admin role
router.use(auth, admin);

router.get('/stats',                 getStats);
router.get('/reports',               getReportsData);
router.get('/users',                 getAllUsers);
router.patch('/users/:id/role',      updateUserRole);
router.delete('/users/:id',          deleteUser);
router.post('/users/:id/warn',       warnUser);
router.get('/items',                 getAllItems);
router.patch('/items/:type/:id/status', updateItemStatus);
router.delete('/items/lost/:id',     deleteLostItem);
router.delete('/items/found/:id',    deleteFoundItem);
router.get('/matches',               getAllMatches);
router.get('/return-history',        getReturnHistory);
router.get('/claims',                getAllClaims);
router.patch('/claims/:id',          updateClaimStatus);

module.exports = router;
