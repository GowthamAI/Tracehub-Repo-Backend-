const pool = require('../config/db');

// ============================================================
// Matching Algorithm
// Scores a lost-found pair from 0.0 to 1.0 based on:
//   - Name/keyword similarity  (40%)
//   - Location similarity      (35%)
//   - Category match           (15%)
//   - Date proximity           (10%)
// A match is saved if score >= 0.5
// ============================================================

/**
 * Compute similarity between two strings using word-overlap ratio
 */
const stringSimilarity = (a = '', b = '') => {
  if (!a || !b) return 0;
  const wordsA = a.toLowerCase().split(/\s+/).filter(Boolean);
  const wordsB = new Set(b.toLowerCase().split(/\s+/).filter(Boolean));
  const overlap = wordsA.filter((w) => wordsB.has(w)).length;
  const maxLen = Math.max(wordsA.length, wordsB.size);
  return maxLen === 0 ? 0 : overlap / maxLen;
};

/**
 * Compute location similarity (exact > partial > none)
 */
const locationSimilarity = (a = '', b = '') => {
  if (!a || !b) return 0;
  const la = a.toLowerCase().trim();
  const lb = b.toLowerCase().trim();
  if (la === lb) return 1;
  if (la.includes(lb) || lb.includes(la)) return 0.6;
  // Word-level overlap
  return stringSimilarity(a, b) * 0.5;
};

/**
 * Date proximity score (within 30 days = full score, fades out after)
 */
const dateProximity = (dateA, dateB) => {
  if (!dateA || !dateB) return 0;
  const diff = Math.abs(new Date(dateA) - new Date(dateB)) / (1000 * 60 * 60 * 24);
  if (diff <= 30) return 1 - diff / 30;
  return 0;
};

/**
 * Compute total match score between a lost item and a found item
 */
const computeScore = (lost, found) => {
  // Name + description combined text similarity
  const lostText = `${lost.name} ${lost.description || ''}`;
  const foundText = `${found.name} ${found.description || ''}`;
  const nameSimilarity = stringSimilarity(lostText, foundText);

  const locScore = locationSimilarity(lost.location, found.location);
  const catScore = lost.category && found.category
    ? lost.category.toLowerCase() === found.category.toLowerCase() ? 1 : 0
    : 0;
  const dateScore = dateProximity(lost.date_lost, found.date_found);

  const total =
    nameSimilarity * 0.40 +
    locScore       * 0.35 +
    catScore       * 0.15 +
    dateScore      * 0.10;

  return parseFloat(total.toFixed(4));
};

/**
 * Create notification for a user
 */
const createNotification = async (userId, type, message, relatedId) => {
  await pool.query(
    'INSERT INTO notifications (user_id, type, message, related_id) VALUES ($1, $2, $3, $4)',
    [userId, type, message, relatedId]
  );
};

/**
 * Save a match to DB and notify both item owners
 */
const saveMatch = async (lostItem, foundItem, score) => {
  // Check if this match already exists
  const existing = await pool.query(
    'SELECT id FROM matches WHERE lost_item_id = $1 AND found_item_id = $2',
    [lostItem.id, foundItem.id]
  );
  if (existing.rows.length > 0) return;

  const match = await pool.query(
    'INSERT INTO matches (lost_item_id, found_item_id, match_score) VALUES ($1, $2, $3) RETURNING id',
    [lostItem.id, foundItem.id, score]
  );
  const matchId = match.rows[0].id;

  // Notify the person who lost the item
  await createNotification(
    lostItem.user_id,
    'match_found',
    `A potential match was found for your lost item "${lostItem.name}"! Score: ${Math.round(score * 100)}%`,
    matchId
  );

  // Notify the person who found the item
  await createNotification(
    foundItem.user_id,
    'match_found',
    `Your found item "${foundItem.name}" may match someone's lost item! Score: ${Math.round(score * 100)}%`,
    matchId
  );

  console.log(`✅ Match saved: Lost[${lostItem.id}] ↔ Found[${foundItem.id}] — Score: ${score}`);
};

/**
 * Run matching for a newly created LOST item (compare against all active found items)
 */
const runMatchingForLostItem = async (lostItem) => {
  const foundItems = await pool.query(
    "SELECT * FROM found_items WHERE status IN ('active', 'verified', 'pending')"
  );

  for (const foundItem of foundItems.rows) {
    const score = computeScore(lostItem, foundItem);
    if (score >= 0.5) {
      await saveMatch(lostItem, foundItem, score);
    }
  }
};

/**
 * Run matching for a newly created FOUND item (compare against all active lost items)
 */
const runMatchingForFoundItem = async (foundItem) => {
  const lostItems = await pool.query(
    "SELECT * FROM lost_items WHERE status IN ('active', 'verified', 'pending')"
  );

  for (const lostItem of lostItems.rows) {
    const score = computeScore(lostItem, foundItem);
    if (score >= 0.5) {
      await saveMatch(lostItem, foundItem, score);
    }
  }
};

// GET /api/matches — Get matches relevant to current user
const getMyMatches = async (req, res) => {
  try {
    const result = await pool.query(
      `SELECT m.*,
              l.name AS lost_item_name, l.description AS lost_desc, l.location AS lost_location,
              l.image_url AS lost_image, l.user_id AS lost_user_id, l.date_lost AS lost_date, l.status AS lost_status,
              f.name AS found_item_name, f.description AS found_desc, f.location AS found_location,
              f.image_url AS found_image, f.user_id AS found_user_id, f.date_found AS found_date, f.status AS found_status,
              u1.name AS lost_reporter, u2.name AS found_reporter,
              c.status AS claim_status
       FROM matches m
       JOIN lost_items l  ON m.lost_item_id = l.id
       JOIN found_items f ON m.found_item_id = f.id
       JOIN users u1 ON l.user_id = u1.id
       JOIN users u2 ON f.user_id = u2.id
       LEFT JOIN claims c ON c.found_item_id = f.id AND c.user_id = $1
       WHERE l.user_id = $1 OR f.user_id = $1
       ORDER BY m.match_score DESC, m.created_at DESC`,
      [req.user.id]
    );

    res.json({ matches: result.rows });
  } catch (err) {
    console.error('Get matches error:', err);
    res.status(500).json({ error: 'Server error.' });
  }
};

// GET /api/matches/all — Admin: get all matches
const getAllMatches = async (req, res) => {
  try {
    const result = await pool.query(
      `SELECT m.*,
              l.name AS lost_item_name, f.name AS found_item_name,
              u1.name AS lost_reporter, u2.name AS found_reporter
       FROM matches m
       JOIN lost_items l  ON m.lost_item_id = l.id
       JOIN found_items f ON m.found_item_id = f.id
       JOIN users u1 ON l.user_id = u1.id
       JOIN users u2 ON f.user_id = u2.id
       ORDER BY m.created_at DESC`
    );
    res.json({ matches: result.rows });
  } catch (err) {
    console.error('Get all matches error:', err);
    res.status(500).json({ error: 'Server error.' });
  }
};

module.exports = {
  runMatchingForLostItem,
  runMatchingForFoundItem,
  getMyMatches,
  getAllMatches,
};
