const pool = require('../config/db');
const { runMatchingForFoundItem } = require('./match.controller');

// POST /api/found — Report a found item
const createFoundItem = async (req, res) => {
  const { name, description, category, location, date_found, email, submitted_location } = req.body;
  const user_id = req.user.id;

  if (!name || !category || !location || !date_found || !email || !submitted_location) {
    return res.status(400).json({ error: 'Please fill in all required fields.' });
  }

  try {
    const image_url = req.file ? `/uploads/${req.file.filename}` : null;

    const result = await pool.query(
      `INSERT INTO found_items (user_id, name, description, category, location, date_found, email, submitted_location, image_url, status)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, 'pending')
       RETURNING *`,
      [user_id, name, description, category, location, date_found, email, submitted_location, image_url]
    );

    const newItem = result.rows[0];

    // Run matching algorithm asynchronously
    runMatchingForFoundItem(newItem).catch(console.error);

    res.status(201).json({ message: 'Found item reported successfully.', item: newItem });
  } catch (err) {
    console.error('Create found item error:', err);
    res.status(500).json({ error: 'Server error.' });
  }
};

// GET /api/found — Browse all active found items
const getAllFoundItems = async (req, res) => {
  try {
    const { category, location, search } = req.query;

    // DEBUG


    let query = `
  SELECT 
    f.id,
    f.user_id,
    f.name,
    f.category,
    f.location,
    f.date_found,
    f.image_url,
    f.status,
    f.created_at,
    CASE
      WHEN f.description IS NOT NULL
      THEN LEFT(f.description, 20) || '...'
      ELSE 'Details hidden'
    END AS description,
    u.name AS reporter_name
  FROM found_items f
  JOIN users u ON f.user_id = u.id
  WHERE 1=1
`;
    const params = [];

    if (category) {
      params.push(category);
      query += ` AND f.category ILIKE $${params.length}`;
    }

    if (location) {
      params.push(`%${location}%`);
      query += ` AND f.location ILIKE $${params.length}`;
    }

    if (search) {
      params.push(`%${search}%`);
      query += ` AND (
        f.name ILIKE $${params.length}
        OR f.description ILIKE $${params.length}
      )`;
    }

    query += ` ORDER BY f.created_at DESC`;

    const result = await pool.query(query, params);



    res.json({
      items: result.rows
    });

  } catch (err) {
    console.error('Get found items error:', err);
    res.status(500).json({ error: 'Server error.' });
  }
};


// GET /api/found/my — My found reports
const getMyFoundItems = async (req, res) => {
  try {
    const result = await pool.query(
      'SELECT * FROM found_items WHERE user_id = $1 ORDER BY created_at DESC',
      [req.user.id]
    );
    res.json({ items: result.rows });
  } catch (err) {
    console.error('Get my found items error:', err);
    res.status(500).json({ error: 'Server error.' });
  }
};

// GET /api/found/:id — Get single found item
const getFoundItemById = async (req, res) => {
  try {
    const result = await pool.query(
      `SELECT f.*, u.name AS reporter_name, u.email AS reporter_email
       FROM found_items f JOIN users u ON f.user_id = u.id
       WHERE f.id = $1`,
      [req.params.id]
    );
    if (result.rows.length === 0) {
      return res.status(404).json({ error: 'Item not found.' });
    }
    res.json({ item: result.rows[0] });
  } catch (err) {
    console.error('Get found item error:', err);
    res.status(500).json({ error: 'Server error.' });
  }
};

// PUT /api/found/:id — Update my found item
const updateFoundItem = async (req, res) => {
  const { name, description, category, location, date_found, email, submitted_location } = req.body;

  try {
    const existing = await pool.query('SELECT * FROM found_items WHERE id = $1', [req.params.id]);
    if (existing.rows.length === 0) return res.status(404).json({ error: 'Item not found.' });
    if (existing.rows[0].user_id !== req.user.id && req.user.role !== 'admin') {
      return res.status(403).json({ error: 'Not authorized.' });
    }

    const image_url = req.file
      ? `/uploads/${req.file.filename}`
      : existing.rows[0].image_url;

    const result = await pool.query(
      `UPDATE found_items SET name=$1, description=$2, category=$3, location=$4,
       date_found=$5, email=$6, submitted_location=$7, image_url=$8 WHERE id=$9 RETURNING *`,
      [name, description, category, location, date_found, email, submitted_location, image_url, req.params.id]
    );

    res.json({ message: 'Item updated.', item: result.rows[0] });
  } catch (err) {
    console.error('Update found item error:', err);
    res.status(500).json({ error: 'Server error.' });
  }
};

// DELETE /api/found/:id — Delete my found item
const deleteFoundItem = async (req, res) => {
  try {
    const existing = await pool.query('SELECT * FROM found_items WHERE id = $1', [req.params.id]);
    if (existing.rows.length === 0) return res.status(404).json({ error: 'Item not found.' });
    if (existing.rows[0].user_id !== req.user.id && req.user.role !== 'admin') {
      return res.status(403).json({ error: 'Not authorized.' });
    }

    await pool.query('DELETE FROM found_items WHERE id = $1', [req.params.id]);
    res.json({ message: 'Item deleted.' });
  } catch (err) {
    console.error('Delete found item error:', err);
    res.status(500).json({ error: 'Server error.' });
  }
};

module.exports = { createFoundItem, getAllFoundItems, getMyFoundItems, getFoundItemById, updateFoundItem, deleteFoundItem };
