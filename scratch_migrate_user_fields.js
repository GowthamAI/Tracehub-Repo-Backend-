const pool = require('./config/db');

async function migrate() {
  try {
    await pool.query("ALTER TABLE users ADD COLUMN IF NOT EXISTS phone VARCHAR(20);");
    await pool.query("ALTER TABLE users ADD COLUMN IF NOT EXISTS student_id VARCHAR(50);");
    console.log("Migration complete: phone and student_id added to users table.");
    process.exit(0);
  } catch (err) {
    console.error("Migration error:", err);
    process.exit(1);
  }
}

migrate();
