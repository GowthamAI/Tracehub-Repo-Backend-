const pool = require('./config/db');

async function migrateUsers() {
  try {
    await pool.query("ALTER TABLE users ADD COLUMN IF NOT EXISTS reset_token TEXT;");
    await pool.query("ALTER TABLE users ADD COLUMN IF NOT EXISTS reset_token_expiry TIMESTAMP;");
    console.log("Migration complete: reset_token and reset_token_expiry added to users table.");
    process.exit(0);
  } catch (err) {
    console.error("Migration error:", err);
    process.exit(1);
  }
}

migrateUsers();
