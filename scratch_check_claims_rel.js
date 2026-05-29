const pool = require('./config/db');

async function check() {
  try {
    const claims = await pool.query(
      `SELECT c.id, c.user_id, u_claimant.name as claimant_name, 
              c.found_item_id, f.name as found_item_name, f.user_id as finder_id, u_finder.name as finder_name,
              c.lost_item_id, l.name as lost_item_name, l.user_id as owner_id, u_owner.name as owner_name,
              c.status
       FROM claims c
       JOIN users u_claimant ON c.user_id = u_claimant.id
       JOIN found_items f ON c.found_item_id = f.id
       JOIN users u_finder ON f.user_id = u_finder.id
       LEFT JOIN lost_items l ON c.lost_item_id = l.id
       LEFT JOIN users u_owner ON l.user_id = u_owner.id`
    );
    console.log(claims.rows);
    process.exit(0);
  } catch (err) {
    console.error(err);
    process.exit(1);
  }
}

check();
