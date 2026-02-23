# Sentinel-Vision Development Guide

## 🎯 Project Overview

**Sentinel-Vision** is a surveillance threat detection system that uses ML models (YOLOv8, Whisper, BERT) to analyze video feeds and detect threats in real-time.

### Tech Stack
- **Frontend**: React 18, TypeScript, Tailwind CSS, shadcn/ui
- **Backend**: Express 5, Node.js, TypeScript
- **Database**: PostgreSQL with Drizzle ORM
- **Real-time**: WebSocket for live updates
- **ML Models**: YOLOv8 (object detection), Whisper (speech-to-text), BERT (NLP)

### Current Status
✅ Complete UI (Dashboard, Upload, Threats, Analytics pages)
✅ Backend REST API and WebSocket server
✅ Database schema and ORM setup
✅ File upload handling
⚠️ ML integration is simulated (needs real implementation)
⚠️ Database needs setup

---

## 🚀 Getting Started

### Prerequisites
- Node.js 20+
- PostgreSQL 16+ (local or cloud)
- npm

### Step 1: Database Setup

#### Option A: Local PostgreSQL (Windows)
1. Download and install PostgreSQL from https://www.postgresql.org/download/windows/
2. During installation, remember your postgres password
3. Open PowerShell and create database:
```pwsh
psql -U postgres
# In psql prompt:
CREATE DATABASE sentinel_vision;
\q
```

#### Option B: Cloud Database (Easier)
1. Sign up at [Neon.tech](https://neon.tech) (free tier)
2. Create a new project
3. Copy the connection string provided

### Step 2: Configure Environment Variables

Edit the `.env` file in the project root:

```env
# Use your actual database connection string
DATABASE_URL=postgresql://username:password@localhost:5432/sentinel_vision
# OR for Neon: postgresql://user:pass@ep-xxxxx.us-east-2.aws.neon.tech/neondb?sslmode=require

NODE_ENV=development
PORT=5000
```

### Step 3: Initialize Database

Run the database initialization script:
```pwsh
npm run db:init
```

This creates:
- `users` table
- `videos` table
- `threats` table
- Default test user (username: `admin`, password: `admin123`)

### Step 4: Run the Application

```pwsh
npm run dev:win
```

The app will be available at: http://localhost:5000

Login with:
- Username: `admin`
- Password: `admin123`

---

## 📁 Project Structure

```
Sentinel-Vision/
├── client/               # React frontend
│   └── src/
│       ├── components/   # UI components (shadcn/ui)
│       ├── pages/        # Application pages
│       ├── hooks/        # Custom React hooks
│       └── lib/          # Utility functions
├── server/               # Express backend
│   ├── index.ts          # Server entry point
│   ├── routes.ts         # API route definitions
│   ├── storage.ts        # Database operations
│   ├── db.ts             # Database connection
│   └── init-db.ts        # Database initialization
├── shared/               # Shared TypeScript types
│   └── schema.ts         # Drizzle ORM schema
└── uploads/              # Uploaded video files
```

---

## 🔧 Development Phases

### Phase 1: Core Functionality (Current)
- [x] UI/UX implementation
- [x] Backend API structure
- [x] Database schema
- [ ] Authentication system (needs Replit auth config or custom implementation)
- [ ] File upload validation

### Phase 2: Basic ML Integration
This is where the real work begins!

#### 2.1 Video Processing Pipeline
Create `server/ml/processor.ts`:

```typescript
import ffmpeg from 'fluent-ffmpeg';
import { storage } from '../storage';

export async function processVideo(videoId: number, filePath: string) {
  // 1. Extract metadata (duration, fps, resolution)
  const metadata = await extractMetadata(filePath);
  
  // 2. Extract frames for YOLO processing
  const frames = await extractFrames(filePath);
  
  // 3. Extract audio for Whisper processing
  const audioPath = await extractAudio(filePath);
  
  // 4. Process with ML models
  await Promise.all([
    detectObjects(videoId, frames),
    transcribeAudio(videoId, audioPath)
  ]);
  
  // 5. Update video status
  await storage.updateVideoProgress(videoId, 100, 'complete');
}
```

#### 2.2 YOLO Integration (Object Detection)
Options:
1. **Python microservice** - Run YOLOv8 in Python, call from Node.js
2. **ONNX Runtime** - Use pre-trained YOLO ONNX model in Node.js
3. **Cloud API** - Use services like Roboflow or AWS Rekognition

**Recommended: Python Microservice**

Create `ml-service/yolo_detector.py`:
```python
from ultralytics import YOLO
from flask import Flask, request, jsonify

app = Flask(__name__)
model = YOLO('yolov8n.pt')  # nano model for speed

@app.route('/detect', methods=['POST'])
def detect():
    file = request.files['image']
    results = model(file)
    
    detections = []
    for r in results:
        for box in r.boxes:
            detections.append({
                'class': r.names[int(box.cls)],
                'confidence': float(box.conf),
                'bbox': box.xyxy[0].tolist()
            })
    
    return jsonify(detections)

if __name__ == '__main__':
    app.run(port=5001)
```

Then call from Node.js:
```typescript
async function detectObjects(videoId: number, frames: string[]) {
  for (const [index, framePath] of frames.entries()) {
    const formData = new FormData();
    formData.append('image', fs.createReadStream(framePath));
    
    const response = await fetch('http://localhost:5001/detect', {
      method: 'POST',
      body: formData
    });
    
    const detections = await response.json();
    
    // Filter for threats (weapons, suspicious objects)
    for (const det of detections) {
      if (THREAT_CLASSES.includes(det.class)) {
        await storage.createThreat({
          videoId,
          type: classifyThreatType(det.class),
          severity: calculateSeverity(det.confidence),
          confidence: det.confidence,
          timestamp: index / fps,
          description: `[YOLOv8] Detected ${det.class}`,
          boundingBox: det.bbox,
          isInvestigated: false
        });
      }
    }
  }
}
```

#### 2.3 Whisper Integration (Speech Recognition)
Use OpenAI's Whisper for audio transcription:

Install: `npm install @xenova/transformers`

```typescript
import { pipeline } from '@xenova/transformers';

async function transcribeAudio(videoId: number, audioPath: string) {
  const transcriber = await pipeline('automatic-speech-recognition', 
    'Xenova/whisper-tiny.en');
  
  const result = await transcriber(audioPath);
  
  // Analyze transcript for threatening content
  const threats = await analyzeSpeech(result.text);
  
  for (const threat of threats) {
    await storage.createThreat({
      videoId,
      type: 'speech',
      severity: threat.severity,
      confidence: threat.confidence,
      timestamp: threat.timestamp,
      description: `[Whisper+NLP] ${threat.description}`,
      boundingBox: null,
      isInvestigated: false
    });
  }
}
```

#### 2.4 NLP Analysis (BERT/Sentiment)
Analyze transcribed speech for threats:

```typescript
import { pipeline } from '@xenova/transformers';

async function analyzeSpeech(text: string) {
  const classifier = await pipeline('text-classification', 
    'Xenova/bert-base-uncased');
  
  const sentences = text.split(/[.!?]+/);
  const threats = [];
  
  for (const sentence of sentences) {
    const result = await classifier(sentence);
    
    // Check for threatening language
    if (isThreatening(result)) {
      threats.push({
        severity: mapSeverity(result.score),
        confidence: result.score,
        timestamp: 0, // Calculate from audio timeline
        description: sentence.trim()
      });
    }
  }
  
  return threats;
}
```

### Phase 3: Production Features

- [ ] User authentication (replace test auth)
- [ ] Video format validation
- [ ] Concurrent upload handling
- [ ] Real-time progress updates via WebSocket
- [ ] Export threat reports (PDF/CSV)
- [ ] Email alerts for critical threats
- [ ] Video playback with threat markers
- [ ] Advanced filtering and search
- [ ] Role-based access control

### Phase 4: Optimization

- [ ] ML model caching
- [ ] GPU acceleration for YOLO
- [ ] Frame sampling optimization
- [ ] Database indexing
- [ ] CDN for video serving
- [ ] Horizontal scaling

---

## 🧪 Testing

### Manual Testing
1. Upload a test video (use sample surveillance footage)
2. Monitor processing progress on dashboard
3. Check threats detection on Threats page
4. Verify real-time updates via WebSocket
5. Test threat investigation toggle

### Automated Testing
Add tests for:
- API endpoints (`jest` + `supertest`)
- ML model accuracy
- Database operations
- WebSocket connections

---

## 📦 Required ML Dependencies

### Python ML Service (Recommended)
```bash
pip install ultralytics opencv-python flask
```

### Node.js ML (Alternative)
```bash
npm install @xenova/transformers fluent-ffmpeg
```

---

## 🔐 Security Considerations

1. **Input Validation**: Validate video files (size, format, malware)
2. **Authentication**: Implement proper JWT or session-based auth
3. **Database**: Use parameterized queries (Drizzle handles this)
4. **File Storage**: Sanitize filenames, limit upload size
5. **Rate Limiting**: Prevent API abuse
6. **HTTPS**: Use SSL in production

---

## 🚢 Deployment

### Option 1: Traditional Server
1. Build: `npm run build`
2. Set `NODE_ENV=production`
3. Run: `npm start`
4. Use PM2 or systemd for process management

### Option 2: Docker
Create `Dockerfile`:
```dockerfile
FROM node:20-alpine
WORKDIR /app
COPY package*.json ./
RUN npm ci --production
COPY . .
RUN npm run build
CMD ["npm", "start"]
```

### Option 3: Cloud Platforms
- **Render**: Connect GitHub, auto-deploy
- **Railway**: PostgreSQL + Node.js hosting
- **AWS**: EC2 + RDS + S3 for videos

---

## 🐛 Troubleshooting

### Database Connection Issues
- Verify `DATABASE_URL` in `.env`
- Check PostgreSQL is running: `psql -U postgres`
- Test connection: `npm run db:init`

### Port Already in Use
```pwsh
# Find process using port 5000
netstat -ano | findstr :5000
# Kill process (replace PID)
taskkill /PID <PID> /F
```

### Module Resolution Errors
- Clear cache: `rm -rf node_modules package-lock.json`
- Reinstall: `npm install`

---

## 📚 Next Steps

1. **Set up your database** using instructions above
2. **Run the app** and test basic functionality
3. **Choose ML integration approach** (Python service vs Node.js)
4. **Implement video processing pipeline**
5. **Test with real surveillance footage**
6. **Add authentication system**
7. **Deploy to production**

---

## 🤝 Contributing

When adding features:
1. Follow TypeScript strict mode
2. Use existing UI components from `client/src/components/ui`
3. Add API routes in `server/routes.ts`
4. Update database schema in `shared/schema.ts`
5. Test thoroughly before committing

---

## 📞 Support

For issues or questions:
- Check existing code comments
- Review Drizzle ORM docs: https://orm.drizzle.team
- YOLOv8 docs: https://docs.ultralytics.com
- Whisper docs: https://github.com/openai/whisper

Good luck building Sentinel-Vision! 🚀
