"""
Enhanced Sentinel-Vision ML Service for NSG Requirements
Includes facial recognition, behavior analysis, voice assistant, and advanced threat detection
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
import face_recognition
import sqlite3
import pickle
from datetime import datetime
import threading
import queue

# Import enhanced models
from enhanced_models import (
    FacialRecognitionSystem, 
    BehaviorAnalyzer, 
    WeaponDetector, 
    VehicleAnalyzer, 
    AudioThreatAnalyzer
)
from voice_assistant import VoiceAssistant

app = Flask(__name__)
CORS(app)

# Initialize models
print("Loading enhanced models for NSG surveillance...")
device = "cuda" if torch.cuda.is_available() else "cpu"
print(f"Using device: {device}")

# Core models
yolo_model = YOLO('yolov8n.pt')
whisper_model = whisper.load_model("base", device=device)
threat_classifier = pipeline(
    "text-classification",
    model="distilbert-base-uncased-finetuned-sst-2-english",
    device=0 if device == "cuda" else -1
)

# Enhanced NSG-specific systems
facial_recognition = FacialRecognitionSystem()
behavior_analyzer = BehaviorAnalyzer()
weapon_detector = WeaponDetector()
vehicle_analyzer = VehicleAnalyzer()
audio_threat_analyzer = AudioThreatAnalyzer()
voice_assistant = VoiceAssistant()

print("✓ All enhanced models loaded successfully!")

# NSG-specific threat categories
NSG_THREAT_CATEGORIES = {
    'weapons': ['knife', 'gun', 'rifle', 'pistol', 'sword', 'explosive'],
    'suspicious_behavior': ['loitering', 'erratic_movement', 'crowd_formation'],
    'vehicles': ['unauthorized_vehicle', 'restricted_zone_violation'],
    'faces': ['watchlist_match', 'unknown_person'],
    'audio': ['threat_speech', 'distress_call', 'suspicious_conversation']
}

@app.route('/health', methods=['GET'])
def health():
    """Enhanced health check with NSG system status"""
    return jsonify({
        'status': 'healthy',
        'models': {
            'yolo': 'loaded',
            'whisper': 'loaded',
            'bert': 'loaded',
            'facial_recognition': 'loaded',
            'behavior_analyzer': 'loaded',
            'weapon_detector': 'loaded',
            'vehicle_analyzer': 'loaded',
            'voice_assistant': 'active' if voice_assistant.is_listening else 'inactive'
        },
        'device': device,
        'nsg_features': {
            'watchlist_size': len(facial_recognition.known_faces),
            'restricted_zones': len(vehicle_analyzer.restricted_zones),
            'threat_categories': list(NSG_THREAT_CATEGORIES.keys())
        }
    })

@app.route('/detect/comprehensive', methods=['POST'])
def comprehensive_detection():
    """
    Comprehensive NSG threat detection combining all models
    Input: video frame or full video
    Output: all types of threats detected
    """
    if 'frame' not in request.files and 'video' not in request.files:
        return jsonify({'error': 'No frame or video provided'}), 400
    
    timestamp = float(request.form.get('timestamp', 0))
    all_detections = []
    
    if 'frame' in request.files:
        # Single frame analysis
        file = request.files['frame']
        img_bytes = file.read()
        nparr = np.frombuffer(img_bytes, np.uint8)
        frame = cv2.imdecode(nparr, cv2.IMREAD_COLOR)
        
        # 1. Weapon detection
        weapon_detections = weapon_detector.detect_weapons(frame)
        all_detections.extend(weapon_detections)
        
        # 2. Facial recognition against watchlist
        face_detections = facial_recognition.recognize_faces(frame)
        for face in face_detections:
            face['timestamp'] = timestamp
            all_detections.append(face)
        
        # 3. Vehicle analysis
        vehicle_detections = vehicle_analyzer.analyze_vehicles(frame, timestamp)
        all_detections.extend(vehicle_detections)
        
        # 4. Behavior analysis
        behavior_detections = behavior_analyzer.analyze_movement_patterns(all_detections, timestamp)
        all_detections.extend(behavior_detections)
    
    return jsonify({
        'detections': all_detections,
        'timestamp': timestamp,
        'analysis_complete': True
    })

@app.route('/watchlist/add', methods=['POST'])
def add_to_watchlist():
    """Add person to facial recognition watchlist"""
    if 'image' not in request.files:
        return jsonify({'error': 'No image provided'}), 400
    
    name = request.form.get('name')
    threat_level = request.form.get('threat_level', 'medium')
    notes = request.form.get('notes', '')
    
    if not name:
        return jsonify({'error': 'Name is required'}), 400
    
    try:
        # Save image temporarily
        image_file = request.files['image']
        with tempfile.NamedTemporaryFile(suffix='.jpg', delete=False) as tmp:
            image_file.save(tmp.name)
            image_path = tmp.name
        
        # Add to watchlist
        facial_recognition.add_to_watchlist(name, image_path, threat_level, notes)
        
        # Cleanup
        os.remove(image_path)
        
        return jsonify({
            'success': True,
            'message': f'Added {name} to watchlist with {threat_level} threat level'
        })
    
    except Exception as e:
        return jsonify({'error': str(e)}), 500

@app.route('/zones/add', methods=['POST'])
def add_restricted_zone():
    """Add restricted zone for vehicle monitoring"""
    data = request.get_json()
    
    required_fields = ['name', 'coordinates']
    if not all(field in data for field in required_fields):
        return jsonify({'error': 'Missing required fields'}), 400
    
    zone = {
        'name': data['name'],
        'coordinates': data['coordinates'],
        'threat_level': data.get('threat_level', 'high'),
        'active': data.get('active', True)
    }
    
    vehicle_analyzer.add_restricted_zone(zone)
    
    return jsonify({
        'success': True,
        'message': f'Added restricted zone: {zone["name"]}'
    })

@app.route('/voice/start', methods=['POST'])
def start_voice_assistant():
    """Start voice assistant for hands-free operation"""
    try:
        voice_assistant.start_listening()
        return jsonify({
            'success': True,
            'message': 'Voice assistant activated'
        })
    except Exception as e:
        return jsonify({'error': str(e)}), 500

@app.route('/voice/stop', methods=['POST'])
def stop_voice_assistant():
    """Stop voice assistant"""
    try:
        voice_assistant.stop_listening()
        return jsonify({
            'success': True,
            'message': 'Voice assistant deactivated'
        })
    except Exception as e:
        return jsonify({'error': str(e)}), 500

@app.route('/analyze/batch', methods=['POST'])
def batch_analysis():
    """
    Batch analysis for multiple video files
    Suitable for processing archived surveillance footage
    """
    if 'videos' not in request.files:
        return jsonify({'error': 'No videos provided'}), 400
    
    videos = request.files.getlist('videos')
    results = []
    
    for video_file in videos:
        try:
            # Save temporarily
            with tempfile.NamedTemporaryFile(suffix='.mp4', delete=False) as tmp:
                video_file.save(tmp.name)
                video_path = tmp.name
            
            # Process video
            video_results = process_video_comprehensive(video_path)
            results.append({
                'filename': video_file.filename,
                'detections': video_results['detections'],
                'summary': video_results['summary']
            })
            
            # Cleanup
            os.remove(video_path)
            
        except Exception as e:
            results.append({
                'filename': video_file.filename,
                'error': str(e)
            })
    
    return jsonify({
        'batch_results': results,
        'total_videos': len(videos),
        'processed_successfully': len([r for r in results if 'error' not in r])
    })

def process_video_comprehensive(video_path: str):
    """Comprehensive video processing with all NSG features"""
    cap = cv2.VideoCapture(video_path)
    fps = cap.get(cv2.CAP_PROP_FPS)
    frame_count = 0
    all_detections = []
    
    # Sample every 30 frames (1 per second at 30fps)
    sample_rate = 30
    
    while cap.isOpened():
        ret, frame = cap.read()
        if not ret:
            break
        
        if frame_count % sample_rate == 0:
            timestamp = frame_count / fps
            
            # Comprehensive analysis
            detections = []
            
            # Weapon detection
            weapons = weapon_detector.detect_weapons(frame)
            detections.extend(weapons)
            
            # Facial recognition
            faces = facial_recognition.recognize_faces(frame)
            for face in faces:
                face['timestamp'] = timestamp
                detections.append(face)
            
            # Vehicle analysis
            vehicles = vehicle_analyzer.analyze_vehicles(frame, timestamp)
            detections.extend(vehicles)
            
            # Behavior analysis
            behaviors = behavior_analyzer.analyze_movement_patterns(detections, timestamp)
            detections.extend(behaviors)
            
            all_detections.extend(detections)
        
        frame_count += 1
    
    cap.release()
    
    # Generate summary
    summary = generate_threat_summary(all_detections)
    
    return {
        'detections': all_detections,
        'summary': summary,
        'total_frames': frame_count,
        'duration': frame_count / fps
    }

def generate_threat_summary(detections):
    """Generate comprehensive threat summary for NSG reporting"""
    summary = {
        'total_threats': len(detections),
        'by_severity': {'critical': 0, 'high': 0, 'medium': 0, 'low': 0},
        'by_type': {},
        'watchlist_matches': 0,
        'weapon_detections': 0,
        'behavioral_alerts': 0,
        'vehicle_violations': 0
    }
    
    for detection in detections:
        # Count by severity
        severity = detection.get('severity', 'low')
        summary['by_severity'][severity] += 1
        
        # Count by type
        threat_type = detection.get('type', 'unknown')
        summary['by_type'][threat_type] = summary['by_type'].get(threat_type, 0) + 1
        
        # Specific NSG metrics
        if threat_type == 'face' and 'name' in detection:
            summary['watchlist_matches'] += 1
        elif threat_type == 'weapon':
            summary['weapon_detections'] += 1
        elif threat_type == 'behavior':
            summary['behavioral_alerts'] += 1
        elif threat_type == 'vehicle' and 'restricted' in detection.get('description', ''):
            summary['vehicle_violations'] += 1
    
    return summary

if __name__ == '__main__':
    print("\n" + "="*60)
    print("🚀 Enhanced Sentinel-Vision ML Service for NSG")
    print("="*60)
    print(f"Device: {device}")
    print("Enhanced Features:")
    print("  ✓ Facial Recognition with Watchlist")
    print("  ✓ Behavior Analysis")
    print("  ✓ Advanced Weapon Detection")
    print("  ✓ Vehicle Monitoring")
    print("  ✓ Voice Assistant")
    print("  ✓ Batch Processing")
    print("="*60 + "\n")
    
    app.run(host='0.0.0.0', port=5001, debug=True)