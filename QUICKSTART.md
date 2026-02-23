# 🚀 Sentinel-Vision Quick Start

## Prerequisites Check
- [ ] Node.js 20+ installed (`node --version`)
- [ ] PostgreSQL accessible (local or cloud)
- [ ] npm installed

## 5-Minute Setup

### 1. Database (Choose One)

**Option A: Quick Cloud Database (5 min)**
```
1. Go to https://neon.tech
2. Sign up (free)
3. Create project
4. Copy connection string
```

**Option B: Local PostgreSQL**
```pwsh
psql -U postgres
CREATE DATABASE sentinel_vision;
\q
```

### 2. Configure `.env`
Edit the `.env` file:
```env
DATABASE_URL=your_connection_string_here
NODE_ENV=development
PORT=5000
```

### 3. Initialize Database
```pwsh
npm run db:init
```

### 4. Start Development Server
```pwsh
npm run dev:win
```

### 5. Open Browser
```
http://localhost:5000
```

Login:
- Username: `admin`
- Password: `admin123`

---

## What You'll See

✅ **Dashboard** - Overview of videos and threats
✅ **Upload** - Upload surveillance videos
✅ **Threats** - View detected threats (simulated)
✅ **Analytics** - Threat statistics

---

## Current Limitations

⚠️ **ML models are simulated** - threats are generated randomly, not from actual video analysis

⚠️ **Authentication is basic** - using test credentials

---

## Next Steps for Development

### Week 1: Get It Running
- [x] Set up database ← YOU ARE HERE
- [ ] Test upload functionality
- [ ] Explore the UI
- [ ] Understand the codebase structure

### Week 2: Add Real ML
- [ ] Set up Python environment for YOLOv8
- [ ] Implement video frame extraction
- [ ] Connect YOLO detection service
- [ ] Test with real video

### Week 3: Enhance Features
- [ ] Add proper authentication
- [ ] Implement real-time WebSocket updates
- [ ] Add video player with threat markers
- [ ] Create threat export functionality

### Week 4: Production Ready
- [ ] Add input validation
- [ ] Implement rate limiting
- [ ] Set up monitoring
- [ ] Deploy to cloud

---

## File Structure Quick Reference

```
Important files to know:

client/src/pages/          → UI pages
server/routes.ts           → API endpoints
server/storage.ts          → Database operations
shared/schema.ts           → Database schema
server/index.ts            → Server entry point
```

---

## Common Commands

```pwsh
# Development
npm run dev:win              # Start dev server
npm run check                # TypeScript type check

# Database
npm run db:init              # Initialize database
npm run db:push              # Push schema changes

# Production
npm run build                # Build for production
npm start                    # Run production server
```

---

## Troubleshooting

**"DATABASE_URL must be set"**
→ Check `.env` file exists and has correct DATABASE_URL

**"Port 5000 already in use"**
→ Change PORT in `.env` or kill process:
```pwsh
netstat -ano | findstr :5000
taskkill /PID <PID> /F
```

**Module not found errors**
→ Delete `node_modules` and reinstall:
```pwsh
Remove-Item -Recurse -Force node_modules
npm install
```

---

## Need Help?

📖 Full guide: `DEVELOPMENT-GUIDE.md`
🔧 Check server logs in terminal
💻 Inspect browser console (F12)

---

Ready to build? 🛠️
```pwsh
npm run dev:win
```
