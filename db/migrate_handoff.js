const path = require('path');
require('dotenv').config({ path: path.join(__dirname, '..', '.env') });
const pool = require('../config/db');

async function migrate() {
  try {
    console.log('Starting handoff migration...');

    await pool.query(`
      ALTER TABLE claims 
      ADD COLUMN IF NOT EXISTS handoff_otp VARCHAR(6) DEFAULT NULL,
      ADD COLUMN IF NOT EXISTS handoff_otp_expiry TIMESTAMP DEFAULT NULL,
      ADD COLUMN IF NOT EXISTS verification_method VARCHAR(50) DEFAULT NULL,
      ADD COLUMN IF NOT EXISTS verified_by_admin INT DEFAULT NULL REFERENCES users(id) ON DELETE SET NULL,
      ADD COLUMN IF NOT EXISTS verified_at TIMESTAMP DEFAULT NULL;
    `);

    console.log('Migration successful: Added handoff verification columns to claims table.');
    process.exit(0);
  } catch (err) {
    console.error('Migration failed:', err);
    process.exit(1);
  }
}

migrate();
