const pool = require('./config/db');
async function check() {
  try {
    const res = await pool.query('SELECT * FROM claims ORDER BY created_at DESC LIMIT 5');
    console.log(JSON.stringify(res.rows, null, 2));
    process.exit(0);
  } catch (e) {
    console.error(e);
    process.exit(1);
  }
}
check();
