const pool = require('./config/db');

async function updateFound() {
  try {
    await pool.query("ALTER TABLE found_items ADD COLUMN IF NOT EXISTS email VARCHAR(150);");
    await pool.query("ALTER TABLE found_items ADD COLUMN IF NOT EXISTS submitted_location VARCHAR(150);");
    console.log('Columns added to found_items.');
    process.exit(0);
  } catch (err) {
    console.error('Error:', err);
    process.exit(1);
  }
}

updateFound();
