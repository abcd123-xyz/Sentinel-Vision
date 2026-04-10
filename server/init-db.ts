import "dotenv/config";
import { drizzle } from "drizzle-orm/node-postgres";
import pg from "pg";
import { users, videos, threats } from "@shared/schema";
import { sql } from "drizzle-orm";
import bcrypt from "bcryptjs";

const { Pool } = pg;

async function initDatabase() {
  if (!process.env.DATABASE_URL) {
    console.error("DATABASE_URL not set in .env file");
    process.exit(1);
  }

  const pool = new Pool({ connectionString: process.env.DATABASE_URL });
  const db = drizzle(pool);

  console.log("🔄 Initializing database...");

  try {
    // Create users table (matches shared/models/auth.ts)
    await db.execute(sql`
      CREATE TABLE IF NOT EXISTS users (
        id VARCHAR(255) PRIMARY KEY,
        username VARCHAR(255) UNIQUE,
        password VARCHAR(255),
        email VARCHAR(255),
        first_name VARCHAR(255),
        last_name VARCHAR(255),
        profile_image_url VARCHAR(255),
        created_at TIMESTAMP DEFAULT NOW(),
        updated_at TIMESTAMP DEFAULT NOW()
      );
    `);
    console.log("✅ Users table created");

    // Create videos table
    await db.execute(sql`
      CREATE TABLE IF NOT EXISTS videos (
        id SERIAL PRIMARY KEY,
        title TEXT NOT NULL,
        filename TEXT NOT NULL,
        url TEXT NOT NULL,
        status TEXT DEFAULT 'pending' NOT NULL,
        duration DOUBLE PRECISION,
        progress INTEGER DEFAULT 0,
        uploader_id VARCHAR(255) REFERENCES users(id),
        created_at TIMESTAMP DEFAULT NOW() NOT NULL
      );
    `);
    console.log("✅ Videos table created");

    // Create threats table
    await db.execute(sql`
      CREATE TABLE IF NOT EXISTS threats (
        id SERIAL PRIMARY KEY,
        video_id INTEGER REFERENCES videos(id) NOT NULL,
        type TEXT NOT NULL,
        severity TEXT NOT NULL,
        confidence DOUBLE PRECISION NOT NULL,
        timestamp DOUBLE PRECISION NOT NULL,
        description TEXT NOT NULL,
        bounding_box JSONB,
        is_investigated BOOLEAN DEFAULT FALSE NOT NULL,
        created_at TIMESTAMP DEFAULT NOW() NOT NULL
      );
    `);
    console.log("✅ Threats table created");

    // Create a default user with hashed password
    const hashedPassword = await bcrypt.hash('admin123', 10);
    await db.execute(sql`
      INSERT INTO users (id, username, password)
      VALUES ('test-user-1', 'admin', ${hashedPassword})
      ON CONFLICT (id) DO UPDATE SET password = ${hashedPassword};
    `);
    console.log("✅ Default user created/updated (username: admin, password: admin123)");

    console.log("🎉 Database initialized successfully!");
  } catch (error) {
    console.error("❌ Error initializing database:", error);
    process.exit(1);
  } finally {
    await pool.end();
  }
}

initDatabase();
