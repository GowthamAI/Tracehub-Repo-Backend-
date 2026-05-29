const path = require('path');
require('dotenv').config({ path: path.join(__dirname, 'backend', '.env') });
const pool = require('./backend/config/db');

async function migrate() {
  try {
    console.log('Starting migration...');
    await pool.query(`
      ALTER TABLE claims 
      ADD COLUMN IF NOT EXISTS lost_location VARCHAR(150),
      ADD COLUMN IF NOT EXISTS lost_date TIMESTAMP,
      ADD COLUMN IF NOT EXISTS proof_image_url TEXT;
    `);
    console.log('Migration successful: Added lost_location, lost_date, and proof_image_url to claims table.');
    process.exit(0);
  } catch (err) {
    console.error('Migration failed:', err);
    process.exit(1);
  }
}

migrate();
