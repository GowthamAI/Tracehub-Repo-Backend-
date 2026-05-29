const express = require('express');
const router = express.Router();
const pool = require('../config/db');
const auth = require('../middleware/auth.middleware');

router.get('/', auth, async (req, res) => {
  try {
    const lostResult = await pool.query(`
      SELECT l.*, u.name AS reporter_name, 'lost' as type 
      FROM lost_items l 
      JOIN users u ON l.user_id = u.id 
      WHERE l.status = 'active'
    `);
    
    const foundResult = await pool.query(`
      SELECT f.*, u.name AS reporter_name, 'found' as type 
      FROM found_items f 
      JOIN users u ON f.user_id = u.id 
      WHERE f.status = 'active'
    `);
    
    const lostItems = lostResult.rows || [];
    const foundItems = foundResult.rows || [];
    
    const combined = [...lostItems, ...foundItems];
    combined.sort((a, b) => new Date(b.created_at) - new Date(a.created_at));
    
    res.json({ items: combined });
  } catch (err) {
    console.error('Get all items error:', err);
    res.status(500).json({ error: 'Server error.', items: [] });
  }
});

module.exports = router;
