const pool = require('./config/db');

async function check() {
  try {
    const lost = await pool.query('SELECT id, name, status FROM lost_items');
    const found = await pool.query('SELECT id, name, status FROM found_items');
    const claims = await pool.query('SELECT id, status FROM claims');
    
    console.log('LOST ITEMS:', lost.rows);
    console.log('FOUND ITEMS:', found.rows);
    console.log('CLAIMS:', claims.rows);
    
    process.exit(0);
  } catch (err) {
    console.error(err);
    process.exit(1);
  }
}

check();
