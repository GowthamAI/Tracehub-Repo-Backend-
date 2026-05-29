const { Pool } = require('pg');
require('dotenv').config();

const pool = new Pool({
  connectionString: process.env.DATABASE_URL,
});

async function main() {
  try {
    const res = await pool.query(`
      SELECT 
        n.*,
        c.message as claim_user_message,
        u_claimant.name as claimant_name
      FROM notifications n
      LEFT JOIN claims c ON (n.type LIKE 'claim_%') AND n.related_id = c.id
      LEFT JOIN users u_claimant ON c.user_id = u_claimant.id
      ORDER BY n.created_at DESC
      LIMIT 10
    `);
    console.log('--- Notifications Join Claims ---');
    console.table(res.rows);
  } catch (err) {
    console.error('Error:', err.message);
  } finally {
    await pool.end();
  }
}

main();
