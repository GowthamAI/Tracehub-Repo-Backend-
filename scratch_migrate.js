const pool = require('./config/db');

async function migrate() {
  try {
    console.log('Running migration...');
    await pool.query(`ALTER TABLE lost_items ADD COLUMN IF NOT EXISTS item_value VARCHAR(50);`);
    await pool.query(`ALTER TABLE lost_items ADD COLUMN IF NOT EXISTS email VARCHAR(150);`);
    await pool.query(`ALTER TABLE lost_items ADD COLUMN IF NOT EXISTS reward BOOLEAN DEFAULT FALSE;`);
    console.log('Migration successful.');
    process.exit(0);
  } catch (err) {
    console.error('Migration failed:', err);
    process.exit(1);
  }
}

migrate();
