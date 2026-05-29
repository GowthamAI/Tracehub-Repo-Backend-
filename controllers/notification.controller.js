const pool = require('../config/db');

// GET /api/notifications — Get my notifications
const getMyNotifications = async (req, res) => {
  try {
    const query = `
      SELECT 
        n.*,
        fi_match.name as match_item_name,
        fi_match.image_url as match_item_image,
        fi_claim.name as claim_item_name,
        fi_claim.image_url as claim_item_image,
        c.message as claim_user_message,
        c.handoff_otp_expiry as handoff_otp_expiry,
        u_claimant.name as claimant_name,
        li_item.name as lost_item_name,
        li_item.image_url as lost_item_image,
        fi_item.name as found_item_name,
        fi_item.image_url as found_item_image
      FROM notifications n
      LEFT JOIN matches m ON n.type = 'match_found' AND n.related_id = m.id
      LEFT JOIN found_items fi_match ON m.found_item_id = fi_match.id
      LEFT JOIN claims c ON (n.type LIKE 'claim_%') AND n.related_id = c.id
      LEFT JOIN found_items fi_claim ON c.found_item_id = fi_claim.id
      LEFT JOIN users u_claimant ON c.user_id = u_claimant.id
      LEFT JOIN lost_items li_item ON (n.type LIKE 'item_%_lost') AND n.related_id = li_item.id
      LEFT JOIN found_items fi_item ON (n.type LIKE 'item_%_found') AND n.related_id = fi_item.id
      WHERE n.user_id = $1 
      ORDER BY n.created_at DESC 
      LIMIT 50
    `;
    const result = await pool.query(query, [req.user.id]);
    
    // Map the results to surface the correct item_name and item_image
    const notifications = result.rows.map(row => ({
      ...row,
      item_name: row.match_item_name || row.claim_item_name || row.lost_item_name || row.found_item_name || null,
      item_image: row.match_item_image || row.claim_item_image || row.lost_item_image || row.found_item_image || null,
      // Clean up the raw join columns
      match_item_name: undefined, match_item_image: undefined,
      claim_item_name: undefined, claim_item_image: undefined,
      lost_item_name: undefined, lost_item_image: undefined,
      found_item_name: undefined, found_item_image: undefined
    }));

    const unread = notifications.filter((n) => !n.is_read).length;
    res.json({ notifications: notifications, unread_count: unread });
  } catch (err) {
    console.error('Get notifications error:', err);
    res.status(500).json({ error: 'Server error.' });
  }
};

// PATCH /api/notifications/:id/read — Mark one as read
const markAsRead = async (req, res) => {
  try {
    await pool.query(
      'UPDATE notifications SET is_read = TRUE WHERE id = $1 AND user_id = $2',
      [req.params.id, req.user.id]
    );
    res.json({ message: 'Notification marked as read.' });
  } catch (err) {
    console.error('Mark read error:', err);
    res.status(500).json({ error: 'Server error.' });
  }
};

// PATCH /api/notifications/read-all — Mark all as read
const markAllAsRead = async (req, res) => {
  try {
    await pool.query(
      'UPDATE notifications SET is_read = TRUE WHERE user_id = $1',
      [req.user.id]
    );
    res.json({ message: 'All notifications marked as read.' });
  } catch (err) {
    console.error('Mark all read error:', err);
    res.status(500).json({ error: 'Server error.' });
  }
};

// DELETE /api/notifications/:id — Delete a notification
const deleteNotification = async (req, res) => {
  try {
    await pool.query(
      'DELETE FROM notifications WHERE id = $1 AND user_id = $2',
      [req.params.id, req.user.id]
    );
    res.json({ message: 'Notification deleted.' });
  } catch (err) {
    console.error('Delete notification error:', err);
    res.status(500).json({ error: 'Server error.' });
  }
};

module.exports = { getMyNotifications, markAsRead, markAllAsRead, deleteNotification };
