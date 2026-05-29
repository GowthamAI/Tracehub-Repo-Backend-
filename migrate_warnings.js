const pool = require('./config/db');

async function migrate() {
  try {
    await pool.query("ALTER TABLE users ADD COLUMN IF NOT EXISTS warnings INT DEFAULT 0;");
    console.log("Migration complete: warnings field added to users table.");
    process.exit(0);
  } catch (err) {
    console.error("Migration error:", err);
    process.exit(1);
  }
}

migrate();
