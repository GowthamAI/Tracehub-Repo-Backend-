const { Pool } = require('pg');
require('dotenv').config();

const pool = new Pool({
  connectionString: process.env.DATABASE_URL,
});

async function main() {
  try {
    const usersRes = await pool.query('SELECT id, name, email, role FROM users');
    console.log('--- Users ---');
    console.table(usersRes.rows);

    const notifsRes = await pool.query(`
      SELECT n.id, n.user_id, u.name as user_name, u.role as user_role, n.type, n.message, n.is_read, n.created_at
      FROM notifications n
      LEFT JOIN users u ON n.user_id = u.id
      ORDER BY n.created_at DESC
      LIMIT 20
    `);
    console.log('\n--- Recent Notifications ---');
    console.table(notifsRes.rows);

    const claimsRes = await pool.query(`
      SELECT c.id, c.user_id as claimant_id, u.name as claimant_name, c.found_item_id, c.status
      FROM claims c
      LEFT JOIN users u ON c.user_id = u.id
    `);
    console.log('\n--- Claims ---');
    console.table(claimsRes.rows);
  } catch (err) {
    console.error(err);
  } finally {
    await pool.end();
  }
}

main();
