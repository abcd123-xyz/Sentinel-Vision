# 🤖 Real-Time ML Processing Setup

## Overview

Sentinel-Vision now uses **real machine learning models** for threat detection:
- **YOLOv8** - Object detection (weapons, vehicles, people)
- **Whisper** - Speech-to-text transcription
- **BERT** - Natural language threat analysis

## Architecture

```
┌─────────────┐         ┌──────────────┐         ┌─────────────┐
│   Browser   │◄────────│ Express API  │◄────────│  ML Service │
│   (React)   │  WebSocket   (Node.js)  │   HTTP  │  (Python)   │
└─────────────┘         └──────────────┘         └─────────────┘
                              │                          │
                              ▼                          ▼
                        ┌──────────┐             ┌──────────┐
                        │PostgreSQL│             │  Models  │
                        │ Database │             │  (YOLO,  │
                        └──────────┘             │ Whisper) │
                                                 └──────────┘
```

## Prerequisites

### 1. Python 3.10 or 3.11
```pwsh
python --version
```
If not installed, download from https://www.python.org/downloads/

### 2. FFmpeg (for audio extraction)
```pwsh
# Using Chocolatey
choco install ffmpeg

# Or download from https://ffmpeg.org/download.html
```

### 3. CUDA (Optional - for GPU acceleration)
If you have an NVIDIA GPU, install CUDA Toolkit:
https://developer.nvidia.com/cuda-downloads

## Installation

### Step 1: Create Python Virtual Environment

```pwsh
cd ml-service

# Create virtual environment
python -m venv venv

# Activate it
.\venv\Scripts\Activate.ps1

# If you get execution policy error:
Set-ExecutionPolicy -ExecutionPolicy RemoteSigned -Scope CurrentUser
```

### Step 2: Install Python Dependencies

```pwsh
# Still in ml-service directory with venv activated
pip install -r requirements.txt
```

**Note**: This will download ~5GB of data (PyTorch, models, etc.). It may take 10-30 minutes depending on your internet speed.

### Step 3: Download ML Models

First run will automatically download models:
- **YOLOv8n** (~6MB) - Fast, real-time detection
- **Whisper-base** (~140MB) - Good balance of speed/accuracy
- **BERT** (~250MB) - Text classification

Optionally, for better accuracy:
```python
# In Python
from ultralytics import YOLO
YOLO('yolov8x.pt')  # Download larger model (~130MB)
```

## Running the System

### Terminal 1: Start ML Service

```pwsh
cd ml-service
.\venv\Scripts\Activate.ps1
python app.py
```

You should see:
```
Loading models...
Using device: cuda  # or 'cpu'
✓ YOLOv8 loaded
✓ Whisper loaded
✓ BERT classifier loaded
All models loaded successfully!

==================================================
🚀 Sentinel-Vision ML Service Starting...
==================================================
 * Running on http://0.0.0.0:5001
```

### Terminal 2: Start Express Server

```pwsh
# In project root
npm run dev:win
```

The Express server will automatically connect to ML service at `http://localhost:5001`.

### Terminal 3: Access Application

Open browser to: http://localhost:5000

Login with: `admin` / `admin123`

## Testing

### 1. Test ML Service Directly

```pwsh
# Check health
curl http://localhost:5001/health
```

Should return:
```json
{
  "status": "healthy",
  "models": {
    "yolo": "loaded",
    "whisper": "loaded",
    "bert": "loaded"
  },
  "device": "cuda"
}
```

### 2. Upload Test Video

1. Go to **Upload** page
2. Upload a video (mp4, avi, mov)
3. Watch Dashboard for real-time processing
4. Check Threats page for detections

### 3. Test with Sample Video

Download a test surveillance video:
```pwsh
# Example: download a free stock video
curl -o test.mp4 "https://sample-videos.com/video321/mp4/720/big_buck_bunny_720p_1mb.mp4"
```

## Performance Tuning

### CPU Mode (Default)
- **Speed**: ~2-5 FPS
- **Memory**: 2-4GB RAM
- **Best for**: Development, testing

### GPU Mode (CUDA)
- **Speed**: ~30-60 FPS
- **Memory**: 4-8GB VRAM
- **Best for**: Production, real-time

### Optimize Processing

Edit `ml-service/app.py`:

```python
# For faster processing (lower accuracy)
yolo_model = YOLO('yolov8n.pt')
whisper_model = whisper.load_model("tiny")

# For better accuracy (slower)
yolo_model = YOLO('yolov8x.pt')
whisper_model = whisper.load_model("large")

# Adjust frame sampling
sample_rate = 30  # Process 1 frame every 30 (1 FPS at 30fps video)
sample_rate = 5   # More frequent sampling (6 FPS at 30fps video)
```

## Troubleshooting

### "ML service not available"

The system falls back to simulation mode if ML service isn't running.

**Fix**: Make sure ML service is running on port 5001:
```pwsh
cd ml-service
python app.py
```

### CUDA Out of Memory

```
RuntimeError: CUDA out of memory
```

**Fix**: Use smaller models or CPU mode:
```python
# In ml-service/app.py
device = "cpu"  # Force CPU
yolo_model = YOLO('yolov8n.pt')  # Use nano model
```

### Slow Processing

**Tips**:
1. Use GPU if available
2. Reduce frame sampling rate
3. Use smaller models (yolov8n, whisper-tiny)
4. Process videos offline (not real-time)

### Python Package Conflicts

```pwsh
# Recreate virtual environment
Remove-Item -Recurse -Force venv
python -m venv venv
.\venv\Scripts\Activate.ps1
pip install -r requirements.txt
```

### FFmpeg Not Found

```
FileNotFoundError: ffmpeg
```

**Fix**:
```pwsh
choco install ffmpeg
# Restart terminal
ffmpeg -version
```

## Model Information

### YOLOv8 Classes
Detects 80 classes including:
- **Weapons**: knife, scissors (gun/rifle need custom training)
- **Vehicles**: car, truck, bus, motorcycle, airplane
- **People**: person
- **Objects**: backpack, handbag, suitcase, etc.

Full list: https://docs.ultralytics.com/datasets/detect/coco/

### Custom Training

To detect specific threats (guns, bombs, etc.):

```python
from ultralytics import YOLO

# Train custom model
model = YOLO('yolov8n.pt')
results = model.train(
    data='custom_dataset.yaml',
    epochs=100,
    imgsz=640
)
```

See: https://docs.ultralytics.com/modes/train/

### Whisper Languages

Default is English, but supports 99 languages:

```python
# In ml-service/app.py
result = whisper_model.transcribe(audio_path, language='es')  # Spanish
result = whisper_model.transcribe(audio_path, language='fr')  # French
```

## API Endpoints

### ML Service Endpoints

```
POST /detect/frame
- Upload single frame for detection
- Body: multipart/form-data with 'frame' (image)
- Returns: { detections: [...] }

POST /detect/video
- Upload entire video for batch processing
- Body: multipart/form-data with 'video' (mp4, avi, etc.)
- Returns: { detections: [...], totalFrames, duration, fps }

POST /transcribe
- Transcribe audio and analyze for threats
- Body: multipart/form-data with 'audio' (mp3, wav)
- Returns: { transcript, threats: [...] }

GET /health
- Check service status
- Returns: { status, models, device }
```

## Production Deployment

### Option 1: Separate Servers

```
┌──────────────┐         ┌──────────────┐
│ ML Server    │         │ App Server   │
│ (GPU)        │◄────────│ (Node.js)    │
│ Python:5001  │         │ Port:5000    │
└──────────────┘         └──────────────┘
```

Set environment variable:
```env
ML_SERVICE_URL=http://ml-server:5001
```

### Option 2: Docker

Create `ml-service/Dockerfile`:

```dockerfile
FROM python:3.11-slim

WORKDIR /app
COPY requirements.txt .
RUN pip install -r requirements.txt

COPY . .

CMD ["python", "app.py"]
```

### Option 3: Cloud ML Service

Deploy ML service to:
- **AWS Lambda** (serverless)
- **Google Cloud Run**
- **Azure Container Instances**

## Scaling

For high-volume production:

1. **Load Balancer**: Multiple ML service instances
2. **Message Queue**: Redis/RabbitMQ for job queue
3. **Batch Processing**: Process multiple videos in parallel
4. **Model Optimization**: TensorRT, ONNX for faster inference
5. **Edge Deployment**: Run ML on camera devices

## Next Steps

1. ✅ **Set up Python environment**
2. ✅ **Start ML service**
3. ✅ **Test with sample video**
4. 🔄 **Train custom models** for specific threats
5. 🔄 **Optimize performance** for your hardware
6. 🔄 **Deploy to production**

## Resources

- YOLOv8 Docs: https://docs.ultralytics.com
- Whisper Repo: https://github.com/openai/whisper
- HuggingFace: https://huggingface.co/models
- PyTorch: https://pytorch.org

---

**Ready to detect threats in real-time!** 🚀
