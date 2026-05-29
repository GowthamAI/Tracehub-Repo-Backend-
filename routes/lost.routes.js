const express = require('express');
const router = express.Router();
const auth = require('../middleware/auth.middleware');
const upload = require('../middleware/upload.middleware');
const {
  createLostItem,
  getAllLostItems,
  getMyLostItems,
  getLostItemById,
  updateLostItem,
  deleteLostItem,
} = require('../controllers/lost.controller');

router.get('/',        auth, getAllLostItems);
router.get('/my',      auth, getMyLostItems);
router.get('/:id',     auth, getLostItemById);
router.post('/',       auth, upload.single('image'), createLostItem);
router.put('/:id',     auth, upload.single('image'), updateLostItem);
router.delete('/:id',  auth, deleteLostItem);

module.exports = router;
