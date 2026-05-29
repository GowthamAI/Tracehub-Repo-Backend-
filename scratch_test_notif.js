const pool = require('./config/db');
const userId = 6;
const query = `
      SELECT 
        n.*,
        fi_match.name as match_item_name,
        fi_match.image_url as match_item_image,
        fi_claim.name as claim_item_name,
        fi_claim.image_url as claim_item_image
      FROM notifications n
      LEFT JOIN matches m ON n.type = 'match_found' AND n.related_id = m.id
      LEFT JOIN found_items fi_match ON m.found_item_id = fi_match.id
      LEFT JOIN claims c ON (n.type LIKE 'claim_%') AND n.related_id = c.id
      LEFT JOIN found_items fi_claim ON c.found_item_id = fi_claim.id
      WHERE n.user_id = $1 
      ORDER BY n.created_at DESC 
      LIMIT 50
    `;
pool.query(query, [userId])
  .then(r => { 
    console.log('Result:', JSON.stringify(r.rows, null, 2)); 
    process.exit(0); 
  })
  .catch(err => {
    console.error('Error:', err);
    process.exit(1);
  });
