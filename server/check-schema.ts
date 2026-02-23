import "dotenv/config";
import pg from "pg";

const { Pool } = pg;

async function checkSchema() {
  if (!process.env.DATABASE_URL) {
    console.error("DATABASE_URL not set in .env file");
    process.exit(1);
  }

  const pool = new Pool({ connectionString: process.env.DATABASE_URL });

  console.log("🔍 Checking database schema...");

  try {
    // Check users table structure
    const result = await pool.query(`
      SELECT column_name, data_type, is_nullable
      FROM information_schema.columns
      WHERE table_name = 'users'
      ORDER BY ordinal_position;
    `);

    console.log("\n📋 Users table columns:");
    console.table(result.rows);

    // Try to select the admin user directly
    const userResult = await pool.query(`
      SELECT * FROM users WHERE username = 'admin';
    `);

    console.log("\n👤 Admin user data:");
    console.table(userResult.rows);

  } catch (error) {
    console.error("❌ Error checking schema:", error);
    process.exit(1);
  } finally {
    await pool.end();
  }
}

checkSchema();
