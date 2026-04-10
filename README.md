# 🛡️ Sentinel-Vision

**AI-Powered Surveillance & Threat Detection System**

Real-time video analysis using YOLOv8, Whisper, DeepSORT, and spaCy for automatic threat detection in surveillance footage. Built for high-security environments with per-operator data isolation, an offline voice assistant, and adaptive ML learning from operator feedback.

![Status](https://img.shields.io/badge/status-active-success.svg)
![Python](https://img.shields.io/badge/Python-3.10%2B-blue)
![Node](https://img.shields.io/badge/Node.js-20%2B-green)
![License](https://img.shields.io/badge/license-MIT-blue.svg)

---

## 🎯 Features

- **Dual-Model Detection** — YOLOv8m (persons, vehicles, bags) + YOLOv8n-Threat (gun, knife, grenade, explosion)
- **Multi-Object Tracking** — DeepSORT with loitering detection, speed spike alerts, crowd density rules
- **Speech Threat Analysis** — Whisper transcription + spaCy NLP (replaces BERT sentiment workaround)
- **Offline Voice Assistant** — Whisper STT + spaCy intent classification + pyttsx3 TTS, zero cloud APIs
- **Adaptive Learning** — Operator confirm/false-positive feedback adjusts per-class confidence thresholds
- **Live Feed** — Webcam and RTSP stream with real-time bounding box + trajectory overlays
- **Heatmap Generation** — Activity density maps from tracked movement
- **Facial Recognition** — Watchlist matching (optional, requires dlib)
- **Per-Operator Isolation** — Each user sees only their own footage and detections
- **Notifications** — Persistent alert history with read/unread tracking
- **Rate-Limited Auth** — bcrypt (cost 12), 5-attempt lockout, optional email registration

---

## 🏗️ Architecture

```
┌──────────────┐     WebSocket     ┌──────────────┐     HTTP     ┌────────────┐
│   React UI   │◄─────────────────►│ Express API  │◄────────────►│ ML Service │
│  (Frontend)  │                    │   (Node.js)  │              │  (Python)  │
└──────────────┘                    └──────────────┘              └────────────┘
                                           │                             │
                                           ▼                             ▼
                                    ┌──────────────┐            ┌───────────────┐
                                    │  PostgreSQL  │            │ YOLOv8m/n     │
                                    │   Database   │            │ DeepSORT      │
                                    └──────────────┘            │ Whisper+spaCy │
                                                                 └───────────────┘
```

### ML Pipeline (per frame)

```
Frame ──► YOLOv8m          (persons, vehicles, bags)
      ──► YOLOv8n-Threat   (gun, knife, grenade, explosion)
      ──► DeepSORT          (tracking IDs, trajectories, loitering)
      ──► Rule Engine       (PERSON_WITH_WEAPON → CRITICAL, CROWD_DENSITY, LOITERING)
      ──► Threat Score      (0–100 weighted)

Audio ──► FFmpeg extract ──► Whisper STT ──► spaCy/llama3 threat classification
```

---

## 🚀 Quick Start

### Prerequisites

- Node.js 20+
- Python 3.10 or 3.11
- FFmpeg (bundled as `ml-service/ffmpeg.exe` on Windows)

### 1. Install dependencies

```bash
cd Sentinel-Vision
npm install

cd ml-service
python -m venv venv
venv\Scripts\activate        # Windows
# source venv/bin/activate   # Linux/Mac
pip install -r requirements.txt
```

### 2. Configure environment

Edit `.env`:

```env
DATABASE_URL=postgresql://user:pass@host/db
NODE_ENV=development
PORT=5000
SESSION_SECRET=change-this-in-production
```

### 3. Initialize database

```bash
npm run db:init
```

Creates all tables and a default admin account:
- **Username:** `admin` | **Password:** `admin123`

### 4. Run

```bash
npm run dev:win    # Windows
npm run dev        # Linux/Mac
```

Open **http://localhost:5000** — the Python ML service starts automatically.

---

## 📁 Project Structure

```
Sentinel-Vision/
├── client/                  # React frontend (TypeScript + Tailwind)
│   └── src/
│       ├── pages/           # Dashboard, LiveFeed, Threats, Analytics,
│       │                    # VideoDetail, Upload, CommandCenter, Notifications
│       ├── components/      # shadcn/ui + tactical theme components
│       └── hooks/           # useAuth, useWebSocket, useApi
├── server/                  # Express backend (TypeScript)
│   ├── routes.ts            # All API routes
│   ├── storage.ts           # PostgreSQL operations (per-user scoped)
│   ├── auth/                # Passport.js + rate limiting + bcrypt
│   └── ml/                  # ML service proxy, spawn manager, http helper
├── ml-service/              # Python Flask ML service (port 5001)
│   ├── app.py               # Unified pipeline: YOLO + DeepSORT + Whisper
│   ├── voice_assistant.py   # Offline voice assistant
│   ├── ollama_client.py     # Local LLM integration (optional)
│   ├── feedback_learner.py  # Adaptive threshold calibration
│   └── requirements.txt
├── shared/                  # Shared TypeScript types and DB schema
├── Dockerfile
└── docker-compose.yml
```

---

## 🎮 Usage

### Login / Sign Up

- Default: `admin` / `admin123`
- Sign up creates a new isolated operator account
- Password requirements: 8+ chars, uppercase, number

### Upload & Analyze Video

1. Go to **Data Ingest**
2. Drop a `.mp4`, `.avi`, or `.mov` file
3. Processing runs automatically — YOLOv8 + DeepSORT + Whisper
4. View results in **Dashboard** or **Video Detail** (bounding boxes, timeline, heatmap)

### Live Feed

1. Go to **Live Feed**
2. Select **Webcam** or enter an `rtsp://` URL
3. Click **START** — real-time detection with canvas overlays
4. Threat score, tracking IDs, loitering alerts shown live

### Threat Management

- **Confirm** — marks threat as real, lowers confidence threshold for that class
- **False +** — marks as false positive, raises threshold (adaptive learning)
- **Delete** — permanently removes detection
- **Export CSV** — download filtered threat log

### Voice Assistant

Enable in **Command Center** → Voice Assistant button. Say **"Sentinel"** + command:

| Command | Action |
|---|---|
| `Sentinel status` | Speaks system health, opens Command Center |
| `Sentinel threats` | Speaks threat count, opens Threat Log |
| `Sentinel watchlist` | Speaks watchlist summary, opens Watchlist tab |
| `Sentinel zones` | Speaks zone count, opens Restricted Zones tab |
| `Sentinel report` | Speaks top threat types, opens Analytics |
| `Sentinel alert` | Creates incident, broadcasts alert to all browsers |
| `Sentinel emergency` | Emergency protocol — red flash + sound on all screens |
| `Sentinel help` | Lists all commands |

---

## 🔧 Tech Stack

### Frontend
- React 18 + TypeScript
- TailwindCSS + shadcn/ui
- TanStack Query, Wouter, Recharts, Framer Motion

### Backend
- Node.js + Express 5 + TypeScript
- PostgreSQL + Drizzle ORM
- WebSocket (ws), Passport.js, Multer

### ML Pipeline
- **YOLOv8m** — COCO object detection (Ultralytics)
- **YOLOv8n-Threat** — Gun/Knife/Grenade/Explosion (custom security dataset)
- **DeepSORT** — Multi-object tracking
- **Whisper base** — Offline speech-to-text (OpenAI)
- **spaCy** — Intent classification, NER
- **llava / llama3** — Vision context + threat NLP via Ollama (optional)
- PyTorch, OpenCV, Flask

---

## 🧠 Optional Enhancements

### Facial Recognition

```bash
pip install face-recognition dlib   # requires CMake
```

### Context-Aware AI (Ollama)

```bash
# Install from https://ollama.com/download
ollama pull llava    # real knife vs toy, scene understanding
ollama pull llama3   # threat NLP, incident reports
```

### Voice Assistant

```bash
pip install spacy pyttsx3 pyaudio
python -m spacy download en_core_web_sm
```

---

## 📊 Model Performance

| Model | CPU Speed | GPU Speed | Use Case |
|---|---|---|---|
| YOLOv8m | ~2 FPS | ~30 FPS | General detection |
| YOLOv8n-Threat | ~5 FPS | ~60 FPS | Weapon detection |
| Whisper base | 5× realtime | 30× realtime | Speech analysis |
| DeepSORT | Negligible | Negligible | Tracking |

---

## 🔐 Security

- bcrypt password hashing (cost factor 12)
- Login rate limiting — 5 failed attempts = 15-minute lockout
- Session-based auth with 7-day expiry, httpOnly cookies
- Per-operator data isolation — no cross-user data leakage
- All ML inference runs locally — no surveillance data leaves the server
- Voice assistant uses offline Whisper — no audio sent to cloud

---

## 🐳 Docker

```bash
docker compose up --build    # first run
docker compose up -d         # background
docker compose logs -f       # logs
docker compose down          # stop
```

---

## 🚀 Deployment

### Development
```bash
npm run dev:win
```

### Production
```bash
npm run build
npm start
```

### Process Manager (PM2)
```bash
npm install -g pm2
pm2 start ecosystem.config.cjs
pm2 startup && pm2 save
```

---

## 🐛 Known Issues / Roadmap

- [ ] GPU auto-detection for faster inference
- [ ] Geolocation tagging for camera feeds
- [ ] PDF incident report export
- [ ] Email alerts for critical threats
- [ ] Role-based access control (admin vs operator)
- [ ] Mobile-responsive layout

---

## 🙏 Acknowledgments

- [Ultralytics YOLOv8](https://github.com/ultralytics/ultralytics)
- [Subh775/Threat-Detection-YOLOv8n](https://huggingface.co/Subh775/Threat-Detection-YOLOv8n)
- [OpenAI Whisper](https://github.com/openai/whisper)
- [deep-sort-realtime](https://github.com/levan92/deep_sort_realtime)
- [spaCy](https://spacy.io)
- [shadcn/ui](https://ui.shadcn.com)
- [Ollama](https://ollama.com)

---

## 📝 License

MIT — see [LICENSE](LICENSE) file.

---

> ⚠️ **Disclaimer:** This system is intended for authorized security and surveillance use only. Ensure compliance with applicable privacy laws before deployment. Not for use in production security environments without extensive validation.

---

**Built for safer communities** 🛡️
