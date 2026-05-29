const pool = require('../config/db');
const { runMatchingForLostItem } = require('./match.controller');

// POST /api/lost — Report a lost item
const createLostItem = async (req, res) => {
  const { name, description, category, item_value, email, reward, location, date_lost } = req.body;
  const user_id = req.user.id;

  if (!name || !category || !location || !date_lost || !email || !item_value) {
    return res.status(400).json({ error: 'Please fill in all required fields.' });
  }

  try {
    const image_url = req.file ? `/uploads/${req.file.filename}` : null;

    const result = await pool.query(
      `INSERT INTO lost_items (user_id, name, description, category, item_value, email, reward, location, date_lost, image_url, status)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, 'pending')
       RETURNING *`,
      [user_id, name, description, category, item_value, email, reward || false, location, date_lost, image_url]
    );

    const newItem = result.rows[0];

    // Run matching algorithm asynchronously (don't block response)
    runMatchingForLostItem(newItem).catch(console.error);

    res.status(201).json({ message: 'Lost item reported successfully.', item: newItem });
  } catch (err) {
    console.error('Create lost item error:', err);
    res.status(500).json({ error: 'Server error.' });
  }
};

// GET /api/lost — Browse all active lost items
const getAllLostItems = async (req, res) => {
  try {
    const { category, location, search } = req.query;

    let query = `SELECT l.*, u.name AS reporter_name
                 FROM lost_items l
                 JOIN users u ON l.user_id = u.id
                 WHERE l.status IN ('active', 'pending', 'verified')`;
    const params = [];

    if (category) {
      params.push(category);
      query += ` AND l.category ILIKE $${params.length}`;
    }
    if (location) {
      params.push(`%${location}%`);
      query += ` AND l.location ILIKE $${params.length}`;
    }
    if (search) {
      params.push(`%${search}%`);
      query += ` AND (l.name ILIKE $${params.length} OR l.description ILIKE $${params.length})`;
    }

    query += ' ORDER BY l.created_at DESC';

    const result = await pool.query(query, params);
    res.json({ items: result.rows });
  } catch (err) {
    console.error('Get lost items error:', err);
    res.status(500).json({ error: 'Server error.' });
  }
};

// GET /api/lost/my — My lost reports
const getMyLostItems = async (req, res) => {
  try {
    const result = await pool.query(
      'SELECT * FROM lost_items WHERE user_id = $1 ORDER BY created_at DESC',
      [req.user.id]
    );
    res.json({ items: result.rows });
  } catch (err) {
    console.error('Get my lost items error:', err);
    res.status(500).json({ error: 'Server error.' });
  }
};

// GET /api/lost/:id — Get single lost item
const getLostItemById = async (req, res) => {
  try {
    const result = await pool.query(
      `SELECT l.*, u.name AS reporter_name, u.email AS reporter_email
       FROM lost_items l JOIN users u ON l.user_id = u.id
       WHERE l.id = $1`,
      [req.params.id]
    );
    if (result.rows.length === 0) {
      return res.status(404).json({ error: 'Item not found.' });
    }
    res.json({ item: result.rows[0] });
  } catch (err) {
    console.error('Get lost item error:', err);
    res.status(500).json({ error: 'Server error.' });
  }
};

// PUT /api/lost/:id — Update my lost item
const updateLostItem = async (req, res) => {
  const { name, description, category, item_value, email, reward, location, date_lost } = req.body;

  try {
    // Verify ownership
    const existing = await pool.query('SELECT * FROM lost_items WHERE id = $1', [req.params.id]);
    if (existing.rows.length === 0) return res.status(404).json({ error: 'Item not found.' });
    if (existing.rows[0].user_id !== req.user.id && req.user.role !== 'admin') {
      return res.status(403).json({ error: 'Not authorized.' });
    }

    const image_url = req.file
      ? `/uploads/${req.file.filename}`
      : existing.rows[0].image_url;

    const result = await pool.query(
      `UPDATE lost_items SET name=$1, description=$2, category=$3, item_value=$4, email=$5, reward=$6, location=$7,
       date_lost=$8, image_url=$9 WHERE id=$10 RETURNING *`,
      [name, description, category, item_value, email, reward || false, location, date_lost, image_url, req.params.id]
    );

    res.json({ message: 'Item updated.', item: result.rows[0] });
  } catch (err) {
    console.error('Update lost item error:', err);
    res.status(500).json({ error: 'Server error.' });
  }
};

// DELETE /api/lost/:id — Delete my lost item
const deleteLostItem = async (req, res) => {
  try {
    const existing = await pool.query('SELECT * FROM lost_items WHERE id = $1', [req.params.id]);
    if (existing.rows.length === 0) return res.status(404).json({ error: 'Item not found.' });
    if (existing.rows[0].user_id !== req.user.id && req.user.role !== 'admin') {
      return res.status(403).json({ error: 'Not authorized.' });
    }

    await pool.query('DELETE FROM lost_items WHERE id = $1', [req.params.id]);
    res.json({ message: 'Item deleted.' });
  } catch (err) {
    console.error('Delete lost item error:', err);
    res.status(500).json({ error: 'Server error.' });
  }
};

module.exports = { createLostItem, getAllLostItems, getMyLostItems, getLostItemById, updateLostItem, deleteLostItem };
