"""Assign all legacy videos (null uploader_id) to the admin user."""
import os, sys
sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))

from dotenv import load_dotenv
load_dotenv(os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), '.env'))

import psycopg2

conn = psycopg2.connect(os.environ['DATABASE_URL'])
cur = conn.cursor()

# Find admin user id
cur.execute("SELECT id FROM users WHERE username = 'admin' LIMIT 1")
row = cur.fetchone()
if not row:
    print("No admin user found")
    conn.close()
    exit(1)

admin_id = row[0]
print(f"Admin user id: {admin_id}")

cur.execute("UPDATE videos SET uploader_id = %s WHERE uploader_id IS NULL", (admin_id,))
print(f"Updated {cur.rowcount} videos to admin")

conn.commit()
conn.close()
print("Done.")
