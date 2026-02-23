import "dotenv/config";
import { drizzle } from "drizzle-orm/node-postgres";
import pg from "pg";
import { users } from "@shared/schema";
import { sql } from "drizzle-orm";

const { Pool } = pg;

async function fixUser() {
  if (!process.env.DATABASE_URL) {
    console.error("DATABASE_URL not set in .env file");
    process.exit(1);
  }

  const pool = new Pool({ connectionString: process.env.DATABASE_URL });
  const db = drizzle(pool);

  console.log("🔄 Fixing user data...");

  try {
    // Update or insert admin user with username/password
    await db.execute(sql`
      INSERT INTO users (id, username, password)
      VALUES ('test-user-1', 'admin', 'admin123')
      ON CONFLICT (id) 
      DO UPDATE SET username = 'admin', password = 'admin123';
    `);
    console.log("✅ Admin user updated (username: admin, password: admin123)");

    console.log("🎉 User data fixed successfully!");
  } catch (error) {
    console.error("❌ Error fixing user:", error);
    process.exit(1);
  } finally {
    await pool.end();
  }
}

fixUser();
