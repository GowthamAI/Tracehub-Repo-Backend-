const { Pool } = require('pg');
require('dotenv').config();

const pool = new Pool({
  connectionString: process.env.DATABASE_URL,
});

async function main() {
  try {
    const res = await pool.query(`
      SELECT table_name 
      FROM information_schema.tables 
      WHERE table_schema = 'public'
    `);
    console.log('Tables:', res.rows.map(r => r.table_name));
    
    const logsRes = await pool.query('SELECT * FROM audit_logs LIMIT 5');
    console.log('Audit Logs:');
    console.table(logsRes.rows);
  } catch (err) {
    console.error('Error checking audit logs:', err.message);
  } finally {
    await pool.end();
  }
}

main();
