import "dotenv/config";
import { drizzle } from "drizzle-orm/node-postgres";
import pg from "pg";
import { users } from "@shared/schema";
import { eq } from "drizzle-orm";

const { Pool } = pg;

async function checkUser() {
  if (!process.env.DATABASE_URL) {
    console.error("DATABASE_URL not set in .env file");
    process.exit(1);
  }

  const pool = new Pool({ connectionString: process.env.DATABASE_URL });
  const db = drizzle(pool);

  console.log("🔍 Checking user data...");

  try {
    const [user] = await db
      .select()
      .from(users)
      .where(eq(users.username, "admin"));

    if (user) {
      console.log("✅ User found:");
      console.log("  ID:", user.id);
      console.log("  Username:", user.username);
      console.log("  Password:", user.password);
      console.log("  Email:", user.email);
    } else {
      console.log("❌ User not found");
    }
  } catch (error) {
    console.error("❌ Error checking user:", error);
    process.exit(1);
  } finally {
    await pool.end();
  }
}

checkUser();
