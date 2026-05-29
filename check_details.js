const { Pool } = require('pg');
require('dotenv').config();

const pool = new Pool({
  connectionString: process.env.DATABASE_URL,
});

async function main() {
  try {
    const itemsRes = await pool.query('SELECT id, user_id, name, status FROM found_items');
    console.log('--- Found Items ---');
    console.table(itemsRes.rows);

    const claimsRes = await pool.query(`
      SELECT c.id, c.user_id as claimant_id, u_c.name as claimant_name,
             f.id as found_item_id, f.user_id as finder_id, u_f.name as finder_name,
             c.status
      FROM claims c
      LEFT JOIN users u_c ON c.user_id = u_c.id
      LEFT JOIN found_items f ON c.found_item_id = f.id
      LEFT JOIN users u_f ON f.user_id = u_f.id
    `);
    console.log('\n--- Claims with Finder and Claimant Info ---');
    console.table(claimsRes.rows);
  } catch (err) {
    console.error(err);
  } finally {
    await pool.end();
  }
}

main();
