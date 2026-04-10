/**
 * One-time migration: assign all videos with null uploader_id to the admin user.
 * Run with: tsx server/fix-uploaders.ts
 */
import "dotenv/config";
import { pool } from "./db";

async function run() {
  // Find admin user
  const { rows: users } = await pool.query(
    "SELECT id FROM users WHERE username = 'admin' LIMIT 1"
  );
  if (!users.length) {
    console.log("No admin user found — skipping");
    await pool.end();
    return;
  }
  const adminId = users[0].id;
  console.log(`Admin id: ${adminId}`);

  const { rowCount } = await pool.query(
    "UPDATE videos SET uploader_id = $1 WHERE uploader_id IS NULL",
    [adminId]
  );
  console.log(`Updated ${rowCount} videos → assigned to admin`);
  await pool.end();
}

run().catch(console.error);
