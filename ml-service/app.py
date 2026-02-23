"""
Sentinel-Vision ML Service
Real-time video analysis using YOLOv8, Whisper, BERT, and other ML models
"""

from flask import Flask, request, jsonify
from flask_cors import CORS
import cv2
import numpy as np
from ultralytics import YOLO
import whisper
from transformers import pipeline
import torch
import os
from pathlib import Path
import tempfile
from werkzeug.utils import secure_filename

app = Flask(__name__)
CORS(app)

# Initialize models
print("Loading models...")
device = "cuda" if torch.cuda.is_available() else "cpu"
print(f"Using device: {device}")

# YOLOv8 for object detection
yolo_model = YOLO('yolov8n.pt')  # Use yolov8x.pt for better accuracy
print("✓ YOLOv8 loaded")

# Whisper for speech-to-text (using base model for speed)
whisper_model = whisper.load_model("base", device=device)
print("✓ Whisper loaded")

# BERT for sentiment/threat analysis
threat_classifier = pipeline(
    "text-classification",
    model="distilbert-base-uncased-finetuned-sst-2-english",
    device=0 if device == "cuda" else -1
)
print("✓ BERT classifier loaded")

print("All models loaded successfully!")

# Threat detection classes
WEAPON_CLASSES = ['knife', 'scissors', 'gun', 'rifle']
VEHICLE_CLASSES = ['car', 'truck', 'bus', 'motorcycle']
PERSON_CLASS = 'person'

# Threat keywords for NLP
THREAT_KEYWORDS = [
    'weapon', 'gun', 'knife', 'attack', 'threat', 'kill', 'hurt',
    'bomb', 'explosive', 'danger', 'help', 'emergency'
]


@app.route('/health', methods=['GET'])
def health():
    """Health check endpoint"""
    return jsonify({
        'status': 'healthy',
        'models': {
            'yolo': 'loaded',
            'whisper': 'loaded',
            'bert': 'loaded'
        },
        'device': device
    })


@app.route('/detect/frame', methods=['POST'])
def detect_frame():
    """
    Detect threats in a single frame
    Input: image file
    Output: detections with bounding boxes
    """
    if 'frame' not in request.files:
        return jsonify({'error': 'No frame provided'}), 400
    
    file = request.files['frame']
    timestamp = float(request.form.get('timestamp', 0))
    
    # Read image
    img_bytes = file.read()
    nparr = np.frombuffer(img_bytes, np.uint8)
    frame = cv2.imdecode(nparr, cv2.IMREAD_COLOR)
    
    # Run YOLO detection
    results = yolo_model(frame, verbose=False)
    
    detections = []
    for r in results:
        boxes = r.boxes
        for box in boxes:
            cls = int(box.cls[0])
            conf = float(box.conf[0])
            class_name = r.names[cls]
            
            # Filter for threats
            threat_type = classify_detection(class_name)
            if threat_type:
                x1, y1, x2, y2 = box.xyxy[0].tolist()
                
                detections.append({
                    'type': threat_type,
                    'class': class_name,
                    'confidence': conf,
                    'severity': calculate_severity(threat_type, conf),
                    'timestamp': timestamp,
                    'boundingBox': {
                        'x': int(x1),
                        'y': int(y1),
                        'w': int(x2 - x1),
                        'h': int(y2 - y1)
                    },
                    'description': f"[YOLOv8] Detected {class_name} with {conf*100:.1f}% confidence"
                })
    
    return jsonify({'detections': detections})


@app.route('/detect/video', methods=['POST'])
def detect_video():
    """
    Process entire video file
    Input: video file
    Output: all detections throughout video
    """
    if 'video' not in request.files:
        return jsonify({'error': 'No video provided'}), 400
    
    file = request.files['video']
    
    # Save temporarily
    with tempfile.NamedTemporaryFile(suffix='.mp4', delete=False) as tmp:
        file.save(tmp.name)
        video_path = tmp.name
    
    try:
        # Process video
        cap = cv2.VideoCapture(video_path)
        fps = cap.get(cv2.CAP_PROP_FPS)
        frame_count = 0
        all_detections = []
        
        # Sample every 15 frames (2 per second at 30fps)
        sample_rate = 15
        
        while cap.isOpened():
            ret, frame = cap.read()
            if not ret:
                break
            
            if frame_count % sample_rate == 0:
                timestamp = frame_count / fps
                
                # Run detection
                results = yolo_model(frame, verbose=False)
                
                for r in results:
                    boxes = r.boxes
                    for box in boxes:
                        cls = int(box.cls[0])
                        conf = float(box.conf[0])
                        class_name = r.names[cls]
                        
                        threat_type = classify_detection(class_name)
                        if threat_type:
                            x1, y1, x2, y2 = box.xyxy[0].tolist()
                            
                            all_detections.append({
                                'type': threat_type,
                                'class': class_name,
                                'confidence': conf,
                                'severity': calculate_severity(threat_type, conf),
                                'timestamp': round(timestamp, 2),
                                'boundingBox': {
                                    'x': int(x1),
                                    'y': int(y1),
                                    'w': int(x2 - x1),
                                    'h': int(y2 - y1)
                                },
                                'description': f"[YOLOv8] {class_name} detected at {timestamp:.1f}s"
                            })
            
            frame_count += 1
        
        cap.release()
        
        return jsonify({
            'detections': all_detections,
            'totalFrames': frame_count,
            'duration': frame_count / fps,
            'fps': fps
        })
    
    finally:
        # Cleanup
        if os.path.exists(video_path):
            os.remove(video_path)


@app.route('/transcribe', methods=['POST'])
def transcribe_audio():
    """
    Transcribe audio and analyze for threats
    Input: audio file (mp3, wav, etc.)
    Output: transcription and threat analysis
    """
    if 'audio' not in request.files:
        return jsonify({'error': 'No audio provided'}), 400
    
    file = request.files['audio']
    
    # Save temporarily
    with tempfile.NamedTemporaryFile(suffix='.mp3', delete=False) as tmp:
        file.save(tmp.name)
        audio_path = tmp.name
    
    try:
        # Transcribe with Whisper
        result = whisper_model.transcribe(audio_path)
        transcript = result['text']
        segments = result['segments']
        
        # Analyze transcript for threats
        threats = []
        for segment in segments:
            text = segment['text'].lower()
            
            # Check for threat keywords
            has_threat = any(keyword in text for keyword in THREAT_KEYWORDS)
            
            if has_threat:
                # Use BERT for sentiment
                sentiment = threat_classifier(segment['text'])[0]
                
                threats.append({
                    'type': 'speech',
                    'timestamp': segment['start'],
                    'text': segment['text'],
                    'confidence': sentiment['score'],
                    'severity': 'high' if sentiment['label'] == 'NEGATIVE' else 'medium',
                    'description': f"[Whisper+NLP] Suspicious speech: '{segment['text'][:50]}...'"
                })
        
        return jsonify({
            'transcript': transcript,
            'threats': threats,
            'segments': len(segments)
        })
    
    finally:
        if os.path.exists(audio_path):
            os.remove(audio_path)


@app.route('/extract-audio', methods=['POST'])
def extract_audio():
    """
    Extract audio from video file
    """
    if 'video' not in request.files:
        return jsonify({'error': 'No video provided'}), 400
    
    file = request.files['video']
    
    with tempfile.NamedTemporaryFile(suffix='.mp4', delete=False) as tmp_video:
        file.save(tmp_video.name)
        video_path = tmp_video.name
    
    try:
        import subprocess
        
        # Extract audio using ffmpeg
        audio_path = video_path.replace('.mp4', '.wav')
        cmd = [
            'ffmpeg', '-i', video_path,
            '-vn', '-acodec', 'pcm_s16le',
            '-ar', '16000', '-ac', '1',
            audio_path, '-y'
        ]
        
        subprocess.run(cmd, capture_output=True, check=True)
        
        # Read audio file
        with open(audio_path, 'rb') as f:
            audio_data = f.read()
        
        os.remove(audio_path)
        
        return audio_data, 200, {'Content-Type': 'audio/wav'}
    
    except Exception as e:
        return jsonify({'error': str(e)}), 500
    
    finally:
        if os.path.exists(video_path):
            os.remove(video_path)


def classify_detection(class_name):
    """Classify detection into threat type"""
    class_lower = class_name.lower()
    
    if any(weapon in class_lower for weapon in WEAPON_CLASSES):
        return 'weapon'
    elif class_lower in VEHICLE_CLASSES:
        return 'vehicle'
    elif class_lower == PERSON_CLASS:
        return 'face'
    
    return None


def calculate_severity(threat_type, confidence):
    """Calculate threat severity based on type and confidence"""
    if threat_type == 'weapon':
        if confidence > 0.9:
            return 'critical'
        elif confidence > 0.7:
            return 'high'
        else:
            return 'medium'
    elif threat_type == 'vehicle':
        return 'medium'
    elif threat_type == 'face':
        return 'low' if confidence < 0.8 else 'medium'
    elif threat_type == 'speech':
        return 'high' if confidence > 0.8 else 'medium'
    
    return 'low'


if __name__ == '__main__':
    print("\n" + "="*50)
    print("🚀 Sentinel-Vision ML Service Starting...")
    print("="*50)
    print(f"Device: {device}")
    print("Models: YOLOv8 + Whisper + BERT")
    print("="*50 + "\n")
    
    app.run(host='0.0.0.0', port=5001, debug=True)
