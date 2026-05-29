const pool = require('../config/db');
const { runMatchingForLostItem, runMatchingForFoundItem } = require('./match.controller');

// GET /api/admin/stats — Dashboard stats
const getStats = async (req, res) => {
  try {
    const [users, lost, found, matches, pendingVerifications, activeLost, returned] = await Promise.all([
      pool.query('SELECT COUNT(*) FROM users'),
      pool.query('SELECT COUNT(*) FROM lost_items'),
      pool.query('SELECT COUNT(*) FROM found_items'),
      pool.query('SELECT COUNT(*) FROM matches'),
      pool.query(`
        SELECT (
          SELECT COUNT(*) FROM claims WHERE status = 'pending'
        ) + (
          SELECT COUNT(*) FROM lost_items WHERE status = 'pending'
        ) + (
          SELECT COUNT(*) FROM found_items WHERE status = 'pending'
        ) as count
      `),
      pool.query("SELECT COUNT(*) FROM lost_items WHERE status IN ('active', 'verified', 'pending')"),
      pool.query(`
        SELECT (
          SELECT COUNT(*) FROM claims WHERE status IN ('collected', 'approved')
        ) + (
          SELECT COUNT(*) FROM lost_items WHERE status IN ('resolved', 'returned') 
          AND id NOT IN (SELECT lost_item_id FROM claims WHERE lost_item_id IS NOT NULL AND status IN ('collected', 'approved'))
        ) + (
          SELECT COUNT(*) FROM found_items WHERE status IN ('claimed', 'collected', 'returned')
          AND id NOT IN (SELECT found_item_id FROM claims WHERE status IN ('collected', 'approved'))
        ) as count
      `),
    ]);

    res.json({
      stats: {
        total_users: parseInt(users.rows[0].count),
        total_lost_items: parseInt(lost.rows[0].count),
        total_found_items: parseInt(found.rows[0].count),
        total_matches: parseInt(matches.rows[0].count),
        pending_claims: parseInt(pendingVerifications.rows[0].count),
        active_lost_items: parseInt(activeLost.rows[0].count),
        returned_items: parseInt(returned.rows[0].count),
        pending_items: (parseInt(lost.rows[0].count) + parseInt(found.rows[0].count))
      },
    });
  } catch (err) {
    console.error('Admin stats error:', err);
    res.status(500).json({ error: 'Server error.' });
  }
};

// GET /api/admin/users — List all users
const getAllUsers = async (req, res) => {
  try {
    const result = await pool.query(
      'SELECT id, name, email, role, avatar_url, warnings, created_at FROM users ORDER BY created_at DESC'
    );
    res.json({ users: result.rows });
  } catch (err) {
    console.error('Admin get users error:', err);
    res.status(500).json({ error: 'Server error.' });
  }
};

// PATCH /api/admin/users/:id/role — Change user role
const updateUserRole = async (req, res) => {
  const { role } = req.body;
  if (!['user', 'admin'].includes(role)) {
    return res.status(400).json({ error: 'Role must be "user" or "admin".' });
  }

  try {
    await pool.query('UPDATE users SET role = $1 WHERE id = $2', [role, req.params.id]);
    res.json({ message: `User role updated to ${role}.` });
  } catch (err) {
    console.error('Update role error:', err);
    res.status(500).json({ error: 'Server error.' });
  }
};

// DELETE /api/admin/users/:id — Delete a user
const deleteUser = async (req, res) => {
  try {
    await pool.query('DELETE FROM users WHERE id = $1', [req.params.id]);
    res.json({ message: 'User deleted.' });
  } catch (err) {
    console.error('Admin delete user error:', err);
    res.status(500).json({ error: 'Server error.' });
  }
};

// POST /api/admin/users/:id/warn — Warn a user
const warnUser = async (req, res) => {
  const { message } = req.body;
  const userId = req.params.id;
  const finalMessage = message || "Please review your reported items. Failure to comply with Trace Hub community guidelines will result in account termination.";
  
  try {
    // Increment user warning count
    const userResult = await pool.query(
      'UPDATE users SET warnings = COALESCE(warnings, 0) + 1 WHERE id = $1 RETURNING *',
      [userId]
    );
    
    if (userResult.rows.length === 0) {
      return res.status(404).json({ error: 'User not found.' });
    }
    
    const user = userResult.rows[0];
    
    // Insert warning notification
    await pool.query(
      'INSERT INTO notifications (user_id, type, message) VALUES ($1, $2, $3)',
      [userId, 'user_warning', finalMessage]
    );
    
    res.json({ message: 'Warning sent successfully.', user });
  } catch (err) {
    console.error('Admin warn user error:', err);
    res.status(500).json({ error: 'Server error.' });
  }
};

// GET /api/admin/items — All lost + found items
const getAllItems = async (req, res) => {
  try {
    const lost = await pool.query(
      `SELECT l.*, u.name AS reporter_name, 'lost' AS type,
              (SELECT u2.name FROM claims c JOIN users u2 ON c.user_id = u2.id 
               WHERE c.lost_item_id = l.id AND c.status IN ('approved', 'collected') LIMIT 1) as claimant_name
       FROM lost_items l 
       LEFT JOIN users u ON l.user_id = u.id
       ORDER BY l.created_at DESC`
    );
    const found = await pool.query(
      `SELECT f.*, u.name AS reporter_name, 'found' AS type,
              (SELECT u2.name FROM claims c JOIN users u2 ON c.user_id = u2.id 
               WHERE c.found_item_id = f.id AND c.status IN ('approved', 'collected') LIMIT 1) as claimant_name
       FROM found_items f 
       LEFT JOIN users u ON f.user_id = u.id
       ORDER BY f.created_at DESC`
    );
    res.json({ lost_items: lost.rows, found_items: found.rows });
  } catch (err) {
    console.error('Admin get items error:', err);
    res.status(500).json({ error: 'Server error.' });
  }
};

// DELETE /api/admin/items/lost/:id
const deleteLostItem = async (req, res) => {
  try {
    await pool.query('DELETE FROM lost_items WHERE id = $1', [req.params.id]);
    res.json({ message: 'Lost item deleted.' });
  } catch (err) {
    res.status(500).json({ error: 'Server error.' });
  }
};

// DELETE /api/admin/items/found/:id
const deleteFoundItem = async (req, res) => {
  try {
    await pool.query('DELETE FROM found_items WHERE id = $1', [req.params.id]);
    res.json({ message: 'Found item deleted.' });
  } catch (err) {
    res.status(500).json({ error: 'Server error.' });
  }
};

// PATCH /api/admin/items/:type/:id/status
const updateItemStatus = async (req, res) => {
  const { type, id } = req.params;
  const { status } = req.body;
  
  if (!['lost', 'found'].includes(type)) {
    return res.status(400).json({ error: 'Type must be lost or found.' });
  }

  // Allowed statuses: pending, verified, claimed, returned, rejected, active, resolved, closed
  const allowedStatuses = ['pending', 'verified', 'claimed', 'returned', 'rejected', 'active', 'resolved', 'closed'];
  if (!allowedStatuses.includes(status)) {
    return res.status(400).json({ error: `Invalid status: ${status}` });
  }

  const table = type === 'lost' ? 'lost_items' : 'found_items';

  try {
    const result = await pool.query(`UPDATE ${table} SET status = $1 WHERE id = $2 RETURNING *`, [status, id]);
    const item = result.rows[0];

    // If verified, trigger matching
    if (['verified', 'active'].includes(status)) {
      if (type === 'lost') {
        runMatchingForLostItem(item).catch(console.error);
      } else {
        runMatchingForFoundItem(item).catch(console.error);
      }
    }

    // Notify the reporter
    if (item && item.user_id) {
      let notifType = null;
      let notifMsg = null;

      if (['verified', 'active'].includes(status)) {
        notifType = `item_verified_${type}`;
        notifMsg = `Your reported ${type} item "${item.name}" has been verified by the admin.`;
      } else if (status === 'rejected') {
        notifType = `item_rejected_${type}`;
        notifMsg = `Your reported ${type} item "${item.name}" has been rejected by the admin.`;
      } else if (['returned', 'resolved'].includes(status)) {
        notifType = `item_returned_${type}`;
        notifMsg = `Your reported ${type} item "${item.name}" has been marked as returned.`;
      }

      if (notifType && notifMsg) {
        await pool.query(
          'INSERT INTO notifications (user_id, type, message, related_id) VALUES ($1, $2, $3, $4)',
          [item.user_id, notifType, notifMsg, item.id]
        );
      }
    }

    res.json({ message: `Item status updated to ${status}.`, item });
  } catch (err) {
    console.error('Update item status error:', err);
    res.status(500).json({ error: 'Server error.' });
  }
};

// GET /api/admin/reports?range=monthly
const getReportsData = async (req, res) => {
  const { range = 'monthly' } = req.query;
  
  try {
    // 1. Category Data (All time)
    const categoryQuery = `
      SELECT category, COUNT(*) as count FROM (
        SELECT category FROM lost_items
        UNION ALL
        SELECT category FROM found_items
      ) as combined
      GROUP BY category
    `;
    const categoryResult = await pool.query(categoryQuery);
    const categories = { Electronics: 0, Clothing: 0, Documents: 0, Accessories: 0, Other: 0 };
    categoryResult.rows.forEach(row => {
      const cat = row.category || 'Other';
      if (categories[cat] !== undefined) categories[cat] += parseInt(row.count);
      else categories['Other'] += parseInt(row.count);
    });

    // 2. Trend Data based on Range
    let interval, groupBy, toChar, points;
    
    if (range === 'daily') {
      interval = '7 days';
      toChar = 'YYYY-MM-DD';
      points = 7;
    } else if (range === 'weekly') {
      interval = '4 weeks';
      toChar = 'YYYY-MM-DD'; // We'll group by start of week in JS or SQL
      points = 4;
    } else if (range === 'yearly') {
      interval = '5 years';
      toChar = 'YYYY';
      points = 5;
    } else { // monthly
      interval = '6 months';
      toChar = 'YYYY-MM';
      points = 6;
    }

    const lostTrend = await pool.query(`SELECT to_char(created_at, '${toChar}') as label, COUNT(*) as count FROM lost_items WHERE created_at >= NOW() - INTERVAL '${interval}' GROUP BY label`);
    const foundTrend = await pool.query(`SELECT to_char(created_at, '${toChar}') as label, COUNT(*) as count FROM found_items WHERE created_at >= NOW() - INTERVAL '${interval}' GROUP BY label`);
    
    // Updated query to include all forms of item resolution
    const claimTrend = await pool.query(`
      SELECT label, SUM(count) as count FROM (
        SELECT to_char(updated_at, '${toChar}') as label, COUNT(*) as count FROM claims WHERE status IN ('approved', 'collected') AND updated_at >= NOW() - INTERVAL '${interval}' GROUP BY label
        UNION ALL
        SELECT to_char(created_at, '${toChar}') as label, COUNT(*) as count FROM lost_items WHERE status = 'resolved' AND created_at >= NOW() - INTERVAL '${interval}' GROUP BY label
        UNION ALL
        SELECT to_char(created_at, '${toChar}') as label, COUNT(*) as count FROM found_items WHERE status = 'claimed' AND created_at >= NOW() - INTERVAL '${interval}' GROUP BY label
      ) as combined GROUP BY label
    `);

    const trendData = [];
    for (let i = points - 1; i >= 0; i--) {
      const d = new Date();
      if (range === 'daily') d.setDate(d.getDate() - i);
      else if (range === 'weekly') d.setDate(d.getDate() - (i * 7));
      else if (range === 'yearly') d.setFullYear(d.getFullYear() - i);
      else d.setMonth(d.getMonth() - i);

      let sqlLabel, displayLabel;
      
      if (range === 'daily' || range === 'weekly') {
        sqlLabel = d.toISOString().split('T')[0];
        displayLabel = d.toLocaleString('en-US', { month: 'short', day: 'numeric' });
      } else if (range === 'yearly') {
        sqlLabel = d.getFullYear().toString();
        displayLabel = sqlLabel;
      } else { // monthly
        sqlLabel = d.toISOString().slice(0, 7); // YYYY-MM
        displayLabel = d.toLocaleString('en-US', { month: 'short' });
      }
      
      const l = lostTrend.rows.find(r => r.label === sqlLabel)?.count || 0;
      const f = foundTrend.rows.find(r => r.label === sqlLabel)?.count || 0;
      const r = claimTrend.rows.find(r => r.label === sqlLabel)?.count || 0;

      trendData.push({ label: displayLabel, lost: parseInt(l), found: parseInt(f), returned: parseInt(r) });
    }

    res.json({
      categoryData: Object.entries(categories).map(([name, count]) => ({ name, count })),
      trendData
    });
  } catch (err) {
    console.error('Reports data error:', err);
    res.status(500).json({ error: 'Server error.' });
  }
};

// GET /api/admin/return-history — Consolidated return history
const getReturnHistory = async (req, res) => {
  try {
    const query = `
      -- 1. Claims that are collected or approved
      SELECT 
        'claim' as source,
        c.id,
        f.name as item_name,
        json_build_object(
          'name', COALESCE(u_lost_email.name, u_lost_id.name, u_claimant.name, 'Not Available'), 
          'email', COALESCE(u_lost_email.email, u_lost_id.email, u_claimant.email)
        ) as "lostBy",
        json_build_object(
          'name', COALESCE(u_found_email.name, u_found_id.name, 'Not Available'), 
          'email', COALESCE(u_found_email.email, u_found_id.email)
        ) as "foundBy",
        c.updated_at as return_date,
        c.status as status,
        f.image_url
      FROM claims c
      JOIN found_items f ON c.found_item_id = f.id
      LEFT JOIN lost_items l ON c.lost_item_id = l.id
      LEFT JOIN LATERAL (
        SELECT m2.lost_item_id 
        FROM matches m2 
        WHERE m2.found_item_id = c.found_item_id 
        ORDER BY m2.match_score DESC 
        LIMIT 1
      ) m ON true
      LEFT JOIN lost_items l_match ON m.lost_item_id = l_match.id
      LEFT JOIN users u_lost_email ON u_lost_email.email = COALESCE(l.email, l_match.email)
      LEFT JOIN users u_lost_id ON u_lost_id.id = COALESCE(l.user_id, l_match.user_id)
      LEFT JOIN users u_claimant ON c.user_id = u_claimant.id
      LEFT JOIN users u_found_email ON u_found_email.email = f.email
      LEFT JOIN users u_found_id ON u_found_id.id = f.user_id
      WHERE c.status IN ('collected', 'approved')

      UNION ALL

      -- 2. Resolved Lost Items
      SELECT 
        'lost' as source,
        l.id,
        l.name as item_name,
        json_build_object('name', COALESCE(u.name, 'Not Available'), 'email', u.email) as "lostBy",
        json_build_object(
          'name', COALESCE(u_found_email.name, u_found_id.name, 'Not Available'), 
          'email', COALESCE(u_found_email.email, u_found_id.email)
        ) as "foundBy",
        l.created_at as return_date,
        'collected' as status,
        l.image_url
      FROM lost_items l
      LEFT JOIN users u ON l.user_id = u.id
      LEFT JOIN matches m ON l.id = m.lost_item_id AND m.status = 'confirmed'
      LEFT JOIN found_items f ON m.found_item_id = f.id
      LEFT JOIN users u_found_email ON u_found_email.email = f.email
      LEFT JOIN users u_found_id ON u_found_id.id = f.user_id
      WHERE l.status IN ('resolved', 'returned')
      AND l.id NOT IN (SELECT lost_item_id FROM claims WHERE lost_item_id IS NOT NULL AND status IN ('collected', 'approved'))

      UNION ALL

      -- 3. Claimed Found Items
      SELECT 
        'found' as source,
        f.id,
        f.name as item_name,
        json_build_object('name', COALESCE(u_lost.name, 'Not Available'), 'email', u_lost.email) as "lostBy",
        json_build_object(
          'name', COALESCE(u_found_email.name, u_found_id.name, 'Not Available'), 
          'email', COALESCE(u_found_email.email, u_found_id.email)
        ) as "foundBy",
        f.created_at as return_date,
        'collected' as status,
        f.image_url
      FROM found_items f
      LEFT JOIN matches m ON f.id = m.found_item_id AND m.status = 'confirmed'
      LEFT JOIN lost_items l ON m.lost_item_id = l.id
      LEFT JOIN users u_lost ON l.user_id = u_lost.id
      LEFT JOIN users u_found_email ON u_found_email.email = f.email
      LEFT JOIN users u_found_id ON u_found_id.id = f.user_id
      WHERE f.status IN ('claimed', 'collected', 'returned')
      AND f.id NOT IN (SELECT found_item_id FROM claims WHERE status IN ('collected', 'approved'))

      ORDER BY return_date DESC
    `;
    
    const result = await pool.query(query);
    console.log('Return History Rows:', JSON.stringify(result.rows, null, 2));
    res.json({ history: result.rows });
  } catch (err) {
    console.error('Get return history error:', err);
    res.status(500).json({ error: 'Server error.' });
  }
};

module.exports = {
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
};
