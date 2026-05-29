const pool = require('./config/db');

async function check() {
  try {
    const lost = await pool.query(
      `SELECT l.id, l.name, l.user_id, u.name AS reporter_name,
              (SELECT u2.name FROM claims c JOIN users u2 ON c.user_id = u2.id 
               WHERE c.lost_item_id = l.id AND c.status IN ('approved', 'collected') LIMIT 1) as claimant_name
       FROM lost_items l 
       LEFT JOIN users u ON l.user_id = u.id`
    );
    const found = await pool.query(
      `SELECT f.id, f.name, f.user_id, u.name AS reporter_name,
              (SELECT u2.name FROM claims c JOIN users u2 ON c.user_id = u2.id 
               WHERE c.found_item_id = f.id AND c.status IN ('approved', 'collected') LIMIT 1) as claimant_name
       FROM found_items f 
       LEFT JOIN users u ON f.user_id = u.id`
    );
    
    console.log("=== LOST ITEMS ===");
    console.log(lost.rows);
    console.log("=== FOUND ITEMS ===");
    console.log(found.rows);
    
    process.exit(0);
  } catch (err) {
    console.error(err);
    process.exit(1);
  }
}

check();
