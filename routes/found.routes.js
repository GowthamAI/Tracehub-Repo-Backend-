const express = require('express');
const router = express.Router();
const auth = require('../middleware/auth.middleware');
const upload = require('../middleware/upload.middleware');
const {
  createFoundItem,
  getAllFoundItems,
  getMyFoundItems,
  getFoundItemById,
  updateFoundItem,
  deleteFoundItem,
} = require('../controllers/found.controller');

router.get('/',        auth, getAllFoundItems);
router.get('/my',      auth, getMyFoundItems);
router.get('/:id',     auth, getFoundItemById);
router.post('/',       auth, upload.single('image'), createFoundItem);
router.put('/:id',     auth, upload.single('image'), updateFoundItem);
router.delete('/:id',  auth, deleteFoundItem);

module.exports = router;
