const pool = require('../config/db');

// POST /api/claims — Submit a claim for a found item
const createClaim = async (req, res) => {
  const { found_item_id, lost_item_id, message, lost_location, lost_date } = req.body;
  const user_id = req.user.id;
  const proof_image_url = req.file ? `/uploads/${req.file.filename}` : null;


  if (!found_item_id) {
    return res.status(400).json({ error: 'found_item_id is required.' });
  }

  try {
    // Check if the claimant is the finder of the found item
    const foundItemResult = await pool.query(
      'SELECT user_id, name FROM found_items WHERE id = $1',
      [found_item_id]
    );
    if (foundItemResult.rows.length === 0) {
      return res.status(404).json({ error: 'Found item not found.' });
    }
    if (foundItemResult.rows[0].user_id === user_id) {
      return res.status(400).json({ error: 'You cannot claim an item that you found and reported.' });
    }

    // Check if user already claimed this item
    const existing = await pool.query(
      'SELECT id FROM claims WHERE user_id = $1 AND found_item_id = $2',
      [user_id, found_item_id]
    );
    if (existing.rows.length > 0) {
      return res.status(409).json({ error: 'You have already submitted a claim for this item.' });
    }

    // NEW: Enforce only one active claim per found/lost item
    const activeClaim = await pool.query(
      `SELECT id FROM claims 
       WHERE (found_item_id = $1 OR (lost_item_id IS NOT NULL AND lost_item_id = $2))
       AND status IN ('pending', 'approved')`,
      [found_item_id, lost_item_id]
    );
    if (activeClaim.rows.length > 0) {
      return res.status(409).json({ error: 'This item is already claimed and is currently under review or approved.' });
    }

    const result = await pool.query(
      `INSERT INTO claims (user_id, found_item_id, lost_item_id, message, lost_location, lost_date, proof_image_url)
       VALUES ($1, $2, $3, $4, $5, $6, $7) RETURNING *`,
      [user_id, found_item_id, lost_item_id || null, message, lost_location || null, lost_date || null, proof_image_url]
    );


    // Notify admins with detailed dynamic message
    const itemName = foundItemResult.rows[0]?.name || 'an item';

    const claimantResult = await pool.query('SELECT name FROM users WHERE id = $1', [user_id]);
    const claimantName = claimantResult.rows[0]?.name || 'A user';

    const notifMsg = `New claim by ${claimantName} for "${itemName}": "${message || 'No description provided.'}"`;
    const admins = await pool.query("SELECT id FROM users WHERE role = 'admin'");
    for (let admin of admins.rows) {
      await pool.query(
        'INSERT INTO notifications (user_id, type, message, related_id) VALUES ($1, $2, $3, $4)',
        [admin.id, 'claim_pending', notifMsg, result.rows[0].id]
      );
    }

    res.status(201).json({ message: 'Claim submitted successfully.', claim: result.rows[0] });
  } catch (err) {
    console.error('Create claim error:', err);
    res.status(500).json({ error: 'Server error.' });
  }
};

// GET /api/claims/my — Get my submitted claims
const getMyClaims = async (req, res) => {
  try {
    const result = await pool.query(
      `SELECT c.*, f.name AS found_item_name, f.image_url AS found_item_image,
              f.location AS found_item_location
       FROM claims c
       JOIN found_items f ON c.found_item_id = f.id
       WHERE c.user_id = $1
       ORDER BY c.created_at DESC`,
      [req.user.id]
    );
    res.json({ claims: result.rows });
  } catch (err) {
    console.error('Get my claims error:', err);
    res.status(500).json({ error: 'Server error.' });
  }
};

// GET /api/claims/all — Admin: get all claims
const getAllClaims = async (req, res) => {
  try {
    const result = await pool.query(
      `SELECT c.*, 
              COALESCE(u_lost.name, u_lost_id.name, u.name) AS claimant_name, 
              COALESCE(u_lost.email, u_lost_id.email, u.email) AS claimant_email, 
              COALESCE(u_lost.phone, u_lost_id.phone, u.phone) AS claimant_phone, 
              COALESCE(u_lost.student_id, u_lost_id.student_id, u.student_id) AS claimant_student_id,
              f.name AS found_item_name, f.location AS found_item_location, f.description AS found_item_desc, f.image_url AS found_item_image,
              COALESCE(l.name, l_match.name) AS lost_item_name, 
              COALESCE(l.location, l_match.location) AS lost_item_location, 
              COALESCE(l.description, l_match.description) AS lost_item_desc, 
              COALESCE(l.image_url, l_match.image_url) AS lost_item_image,
              u2.name AS finder_name
       FROM claims c
       JOIN users u ON c.user_id = u.id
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
       LEFT JOIN users u_lost ON u_lost.email = COALESCE(l.email, l_match.email)
       LEFT JOIN users u_lost_id ON u_lost_id.id = COALESCE(l.user_id, l_match.user_id)
       LEFT JOIN users u2 ON f.user_id = u2.id
       ORDER BY c.created_at DESC`
    );

    res.json({ claims: result.rows });
  } catch (err) {
    console.error('Get all claims error:', err);
    res.status(500).json({ error: 'Server error.' });
  }
};

// PATCH /api/claims/:id — Admin: approve or reject a claim
const updateClaimStatus = async (req, res) => {
  const { status, admin_notes } = req.body;
  const validStatuses = ['approved', 'rejected'];

  if (!validStatuses.includes(status)) {
    return res.status(400).json({ error: 'Status must be "approved" or "rejected".' });
  }

  try {
    const claimResult = await pool.query('SELECT * FROM claims WHERE id = $1', [req.params.id]);
    if (claimResult.rows.length === 0) {
      return res.status(404).json({ error: 'Claim not found.' });
    }

    const claim = claimResult.rows[0];

    // Status transition validation
    if (claim.status !== 'pending') {
      return res.status(400).json({ error: `Cannot ${status} a claim that is already ${claim.status}.` });
    }

    // Update claim status
    await pool.query(
      'UPDATE claims SET status = $1, admin_notes = $2, updated_at = NOW() WHERE id = $3',
      [status, admin_notes || null, req.params.id]
    );

    // Only update item statuses to intermediate state or keep them as is. 
    // We'll update them fully in markAsCollected.
    if (status === 'approved') {
      // Just reject other pending claims for this item
      const rejectedClaims = await pool.query(
        "UPDATE claims SET status = 'rejected', admin_notes = 'Another claim was approved for this item.' WHERE found_item_id = $1 AND id != $2 AND status = 'pending' RETURNING user_id, id",
        [claim.found_item_id, claim.id]
      );
      
      for (const rej of rejectedClaims.rows) {
        await pool.query(
          'INSERT INTO notifications (user_id, type, message, related_id) VALUES ($1, $2, $3, $4)',
          [rej.user_id, 'claim_rejected', 'Your claim was reviewed. Status: rejected. Note: Another claim was approved for this item.', rej.id]
        );
      }
    }

    // Notify the claimant
    const notifMsg = status === 'approved'
      ? `Your claim has been approved! You can now collect the item.`
      : `Your claim was reviewed. Status: rejected. ${admin_notes ? 'Note: ' + admin_notes : ''}`;

    await pool.query(
      'INSERT INTO notifications (user_id, type, message, related_id) VALUES ($1, $2, $3, $4)',
      [claim.user_id, `claim_${status}`, notifMsg, claim.id]
    );

    // Audit log
    await pool.query(
      'INSERT INTO audit_logs (action, entity_type, entity_id, user_id, details) VALUES ($1, $2, $3, $4, $5)',
      [`claim_${status}`, 'claim', claim.id, req.user.id, `Claim ${status} by admin. Notes: ${admin_notes || 'none'}`]
    );

    res.json({ message: `Claim ${status} successfully.` });
  } catch (err) {
    console.error('Update claim error:', err);
    res.status(500).json({ error: 'Server error.' });
  }
};

// POST /api/claims/:id/collect — Mark a claim as physically collected
const markAsCollected = async (req, res) => {
  try {
    const claimResult = await pool.query('SELECT * FROM claims WHERE id = $1', [req.params.id]);
    if (claimResult.rows.length === 0) {
      return res.status(404).json({ error: 'Claim not found.' });
    }

    const claim = claimResult.rows[0];

    if (claim.status !== 'approved') {
      return res.status(400).json({ error: 'Only approved claims can be marked as collected.' });
    }

    // Update claim status to collected
    await pool.query("UPDATE claims SET status = 'collected', updated_at = NOW() WHERE id = $1", [req.params.id]);

    // Now officially mark the items as claimed/resolved
    await pool.query("UPDATE found_items SET status = 'claimed' WHERE id = $1", [claim.found_item_id]);
    if (claim.lost_item_id) {
      await pool.query("UPDATE lost_items SET status = 'resolved' WHERE id = $1", [claim.lost_item_id]);
    }

    // Notify user
    await pool.query(
      'INSERT INTO notifications (user_id, type, message, related_id) VALUES ($1, $2, $3, $4)',
      [claim.user_id, 'claim_collected', 'Your item has been successfully collected. Thank you!', claim.id]
    );

    // Audit log
    await pool.query(
      'INSERT INTO audit_logs (action, entity_type, entity_id, user_id, details) VALUES ($1, $2, $3, $4, $5)',
      ['claim_collected', 'claim', claim.id, req.user.id, 'Claim marked as collected by admin.']
    );

    res.json({ message: 'Item marked as physically collected.' });
  } catch (err) {
    console.error('Collect claim error:', err);
    res.status(500).json({ error: 'Server error.' });
  }
};

// POST /api/claims/:id/handoff/initiate — Generate and send OTP (Admin only)
const initiateHandoff = async (req, res) => {
  const claimId = req.params.id;

  try {
    const claimResult = await pool.query('SELECT * FROM claims WHERE id = $1', [claimId]);
    if (claimResult.rows.length === 0) {
      return res.status(404).json({ error: 'Claim not found.' });
    }

    const claim = claimResult.rows[0];

    if (claim.status !== 'approved') {
      return res.status(400).json({ error: 'Handoff can only be initiated for approved claims.' });
    }

    // Generate random 6-digit OTP
    const otp = Math.floor(100000 + Math.random() * 900000).toString();
    const expiry = new Date(Date.now() + 5 * 60 * 1000); // 5 minutes from now

    // Update claim in db
    await pool.query(
      'UPDATE claims SET handoff_otp = $1, handoff_otp_expiry = $2 WHERE id = $3',
      [otp, expiry, claimId]
    );

    // Notify the claimant
    const notifMsg = `Your secure handoff verification OTP is ${otp}. It is valid for 5 minutes. Please read this to the admin during physical collection.`;
    await pool.query(
      'INSERT INTO notifications (user_id, type, message, related_id) VALUES ($1, $2, $3, $4)',
      [claim.user_id, 'claim_otp', notifMsg, claimId]
    );

    res.json({ message: 'OTP generated and sent successfully.', expiry, otp });
  } catch (err) {
    console.error('Initiate handoff error:', err);
    res.status(500).json({ error: 'Server error.' });
  }
};

// POST /api/claims/:id/handoff/verify — Verify OTP or Student ID (Admin only)
const verifyHandoff = async (req, res) => {
  const claimId = req.params.id;
  const { method, otp, student_id } = req.body;

  if (!['otp', 'student_id'].includes(method)) {
    return res.status(400).json({ error: 'Invalid verification method. Use "otp" or "student_id".' });
  }

  try {
    const claimResult = await pool.query('SELECT * FROM claims WHERE id = $1', [claimId]);
    if (claimResult.rows.length === 0) {
      return res.status(404).json({ error: 'Claim not found.' });
    }

    const claim = claimResult.rows[0];

    if (claim.status !== 'approved') {
      return res.status(400).json({ error: 'Only approved claims can be verified and returned.' });
    }

   if (method === 'otp') {

  if (!otp) {
    return res.status(400).json({
      error: 'OTP is required for OTP verification.'
    });
  }

  // Check if OTP exists
  if (!claim.handoff_otp) {
    return res.status(400).json({
      error: 'No active OTP found. Please generate a new OTP.'
    });
  }

  // Check OTP expiry FIRST
  if (
    !claim.handoff_otp_expiry ||
    new Date(claim.handoff_otp_expiry) < new Date()
  ) {
    return res.status(400).json({
      error: 'OTP Expired. Please generate a new OTP.'
    });
  }

  // Then verify OTP
  if (claim.handoff_otp !== otp) {
    return res.status(400).json({
      error: 'Invalid OTP. Please try again.'
    });
  }
}
    else if (method === 'student_id') {
      if (!student_id) {
        return res.status(400).json({ error: 'Student ID is required for Student ID verification.' });
      }

      // Fetch claimant student ID from users table
      const userResult = await pool.query('SELECT student_id FROM users WHERE id = $1', [claim.user_id]);
      if (userResult.rows.length === 0) {
        return res.status(404).json({ error: 'Claimant user profile not found.' });
      }

      const dbStudentId = userResult.rows[0].student_id;
      if (!dbStudentId) {
        return res.status(400).json({ error: 'No Student ID stored in user profile. Please verify via OTP.' });
      }

      if (dbStudentId.trim().toLowerCase() !== student_id.trim().toLowerCase()) {
        return res.status(400).json({ error: 'Student ID does not match claimant profile.' });
      }
    }

    // Mark as collected/returned
    await pool.query(
  `UPDATE claims 
   SET status = 'collected',
       verification_method = $1,
       verified_by_admin = $2,
       verified_at = NOW(),
       handoff_otp = NULL,
       handoff_otp_expiry = NULL,
       updated_at = NOW()
   WHERE id = $3`,
  [method, req.user.id, claimId]
);

    // Update found_items status to returned
    await pool.query("UPDATE found_items SET status = 'returned' WHERE id = $1", [claim.found_item_id]);

    // Update lost_items status to returned if it exists
    if (claim.lost_item_id) {
      await pool.query("UPDATE lost_items SET status = 'returned' WHERE id = $1", [claim.lost_item_id]);
    }

    // Send in-app notification to claimant
    await pool.query(
      'INSERT INTO notifications (user_id, type, message, related_id) VALUES ($1, $2, $3, $4)',
      [claim.user_id, 'claim_collected', 'Your item has been successfully collected via secure handoff. Thank you!', claimId]
    );

    // Fetch admin name for auditing purposes
    const adminResult = await pool.query('SELECT name FROM users WHERE id = $1', [req.user.id]);
    const adminName = adminResult.rows[0]?.name || 'Admin';

    // Insert audit log
    const auditDetails = `Handoff verified successfully using ${method === 'otp' ? 'Secure OTP' : 'Manual Student ID fallback'}. Verified by Admin: ${adminName}. Timestamp: ${new Date().toISOString()}`;
    await pool.query(
      'INSERT INTO audit_logs (action, entity_type, entity_id, user_id, details) VALUES ($1, $2, $3, $4, $5)',
      ['claim_collected', 'claim', claimId, req.user.id, auditDetails]
    );

    res.json({ message: 'Secure verification successful. Item status updated to Returned.' });
  } catch (err) {
    console.error('Verify handoff error:', err);
    res.status(500).json({ error: 'Server error.' });
  }
};
const resendOTP = async (req, res) => {
  try {
    const claimId = req.params.id;

    // Fetch claim first to verify it exists and get user_id
    const claimResult = await pool.query('SELECT * FROM claims WHERE id = $1', [claimId]);
    if (claimResult.rows.length === 0) {
      return res.status(404).json({ error: 'Claim not found.' });
    }

    const claim = claimResult.rows[0];

    if (claim.status !== 'approved') {
      return res.status(400).json({ error: 'Handoff can only be initiated/resent for approved claims.' });
    }

    // Generate new 6-digit OTP
    const otp = Math.floor(100000 + Math.random() * 900000).toString();
    const expiry = new Date(Date.now() + 5 * 60 * 1000); // 5 minutes

    // Update claim in database
    await pool.query(
      'UPDATE claims SET handoff_otp = $1, handoff_otp_expiry = $2 WHERE id = $3',
      [otp, expiry, claimId]
    );

    // Notify the claimant
    const notifMsg = `Your secure handoff verification OTP is ${otp}. It is valid for 5 minutes. Please read this to the admin during physical collection.`;
    await pool.query(
      'INSERT INTO notifications (user_id, type, message, related_id) VALUES ($1, $2, $3, $4)',
      [claim.user_id, 'claim_otp', notifMsg, claimId]
    );

    res.json({
      success: true,
      message: 'OTP resent successfully',
      expiry,
      otp,
    });

  } catch (err) {
    console.error('Resend OTP error:', err);
    res.status(500).json({
      error: 'Failed to resend OTP',
    });
  }
};

// Auto-reject claims that have been approved for more than 7 days but not collected
const cleanupStaleClaims = async () => {
  try {
    const staleClaims = await pool.query(
      `SELECT id, user_id FROM claims 
       WHERE status = 'approved' 
       AND updated_at < NOW() - INTERVAL '7 days'`
    );

    for (const claim of staleClaims.rows) {
      await pool.query(
        "UPDATE claims SET status = 'rejected', admin_notes = 'Auto-rejected: Item was not collected within 7 days of approval.' WHERE id = $1",
        [claim.id]
      );
      
      await pool.query(
        'INSERT INTO audit_logs (action, entity_type, entity_id, details) VALUES ($1, $2, $3, $4)',
        ['claim_auto_reject', 'claim', claim.id, 'Auto-rejected due to 7-day timeout.']
      );

      await pool.query(
        'INSERT INTO notifications (user_id, type, message, related_id) VALUES ($1, $2, $3, $4)',
        [claim.user_id, 'claim_rejected', 'Your claim was auto-rejected because you did not collect the item within 7 days.', claim.id]
      );
    }
  } catch (err) {
    console.error('Cleanup stale claims error:', err);
  }
};

module.exports = {
  createClaim,
  getMyClaims,
  getAllClaims,
  updateClaimStatus,
  markAsCollected,
  initiateHandoff,
  verifyHandoff,
  resendOTP, // ADD THIS
  cleanupStaleClaims,
};