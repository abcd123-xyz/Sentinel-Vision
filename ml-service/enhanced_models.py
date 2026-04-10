"""
Enhanced ML Models for NSG Surveillance Requirements
Includes facial recognition, behavior analysis, and advanced threat detection
"""

import cv2
import numpy as np
from ultralytics import YOLO
import face_recognition
import torch
import torch.nn as nn
from transformers import pipeline
import pickle
import os
from typing import List, Dict, Any, Tuple
import sqlite3
from datetime import datetime

class FacialRecognitionSystem:
    """Advanced facial recognition with watchlist management"""
    
    def __init__(self, watchlist_db_path: str = "watchlist.db"):
        self.watchlist_db = watchlist_db_path
        self.known_faces = []
        self.known_names = []
        self.known_threat_levels = []
        self._init_database()
        self._load_watchlist()
    
    def _init_database(self):
        """Initialize watchlist database"""
        conn = sqlite3.connect(self.watchlist_db)
        cursor = conn.cursor()
        cursor.execute('''
            CREATE TABLE IF NOT EXISTS watchlist (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                name TEXT NOT NULL,
                threat_level TEXT NOT NULL,
                face_encoding BLOB NOT NULL,
                added_date TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
                notes TEXT
            )
        ''')
        conn.commit()
        conn.close()
    
    def add_to_watchlist(self, name: str, image_path: str, threat_level: str, notes: str = ""):
        """Add person to watchlist"""
        image = face_recognition.load_image_file(image_path)
        encodings = face_recognition.face_encodings(image)
        
        if not encodings:
            raise ValueError("No face found in image")
        
        encoding = encodings[0]
        
        conn = sqlite3.connect(self.watchlist_db)
        cursor = conn.cursor()
        cursor.execute('''
            INSERT INTO watchlist (name, threat_level, face_encoding, notes)
            VALUES (?, ?, ?, ?)
        ''', (name, threat_level, pickle.dumps(encoding), notes))
        conn.commit()
        conn.close()
        
        self._load_watchlist()
    
    def _load_watchlist(self):
        """Load watchlist from database"""
        self.known_faces = []
        self.known_names = []
        self.known_threat_levels = []
        
        conn = sqlite3.connect(self.watchlist_db)
        cursor = conn.cursor()
        cursor.execute('SELECT name, threat_level, face_encoding FROM watchlist')
        
        for name, threat_level, encoding_blob in cursor.fetchall():
            encoding = pickle.loads(encoding_blob)
            self.known_faces.append(encoding)
            self.known_names.append(name)
            self.known_threat_levels.append(threat_level)
        
        conn.close()
    
    def recognize_faces(self, frame: np.ndarray) -> List[Dict]:
        """Recognize faces in frame against watchlist"""
        face_locations = face_recognition.face_locations(frame)
        face_encodings = face_recognition.face_encodings(frame, face_locations)
        
        detections = []
        
        for (top, right, bottom, left), face_encoding in zip(face_locations, face_encodings):
            matches = face_recognition.compare_faces(self.known_faces, face_encoding, tolerance=0.6)
            face_distances = face_recognition.face_distance(self.known_faces, face_encoding)
            
            if matches and len(face_distances) > 0:
                best_match_index = np.argmin(face_distances)
                if matches[best_match_index]:
                    name = self.known_names[best_match_index]
                    threat_level = self.known_threat_levels[best_match_index]
                    confidence = 1 - face_distances[best_match_index]
                    
                    detections.append({
                        'type': 'face',
                        'name': name,
                        'threat_level': threat_level,
                        'confidence': float(confidence),
                        'boundingBox': {
                            'x': left,
                            'y': top,
                            'w': right - left,
                            'h': bottom - top
                        }
                    })
        
        return detections


class BehaviorAnalyzer:
    """Analyze suspicious behaviors and activities"""
    
    def __init__(self):
        self.person_tracker = {}
        self.loitering_threshold = 30  # seconds
        self.suspicious_movements = []
    
    def analyze_movement_patterns(self, detections: List[Dict], timestamp: float) -> List[Dict]:
        """Analyze movement patterns for suspicious behavior"""
        behaviors = []
        
        for detection in detections:
            if detection['type'] == 'face':
                person_id = self._get_person_id(detection)
                
                # Track person movement
                if person_id not in self.person_tracker:
                    self.person_tracker[person_id] = {
                        'first_seen': timestamp,
                        'last_seen': timestamp,
                        'positions': [detection['boundingBox']],
                        'movement_pattern': []
                    }
                else:
                    tracker = self.person_tracker[person_id]
                    tracker['last_seen'] = timestamp
                    tracker['positions'].append(detection['boundingBox'])
                    
                    # Check for loitering
                    duration = timestamp - tracker['first_seen']
                    if duration > self.loitering_threshold:
                        movement_distance = self._calculate_movement_distance(tracker['positions'])
                        if movement_distance < 50:  # pixels
                            behaviors.append({
                                'type': 'behavior',
                                'behavior': 'loitering',
                                'person_id': person_id,
                                'duration': duration,
                                'severity': 'medium',
                                'confidence': 0.8,
                                'description': f"Person loitering for {duration:.1f} seconds"
                            })
                    
                    # Check for erratic movement
                    if len(tracker['positions']) > 5:
                        if self._is_erratic_movement(tracker['positions']):
                            behaviors.append({
                                'type': 'behavior',
                                'behavior': 'erratic_movement',
                                'person_id': person_id,
                                'severity': 'high',
                                'confidence': 0.7,
                                'description': "Erratic movement pattern detected"
                            })
        
        return behaviors
    
    def _get_person_id(self, detection: Dict) -> str:
        """Generate unique ID for person tracking"""
        bbox = detection['boundingBox']
        return f"person_{bbox['x']}_{bbox['y']}"
    
    def _calculate_movement_distance(self, positions: List[Dict]) -> float:
        """Calculate total movement distance"""
        if len(positions) < 2:
            return 0
        
        total_distance = 0
        for i in range(1, len(positions)):
            prev = positions[i-1]
            curr = positions[i]
            distance = np.sqrt((curr['x'] - prev['x'])**2 + (curr['y'] - prev['y'])**2)
            total_distance += distance
        
        return total_distance
    
    def _is_erratic_movement(self, positions: List[Dict]) -> bool:
        """Detect erratic movement patterns"""
        if len(positions) < 5:
            return False
        
        # Calculate direction changes
        direction_changes = 0
        for i in range(2, len(positions)):
            prev_dir = np.arctan2(positions[i-1]['y'] - positions[i-2]['y'], 
                                positions[i-1]['x'] - positions[i-2]['x'])
            curr_dir = np.arctan2(positions[i]['y'] - positions[i-1]['y'], 
                                positions[i]['x'] - positions[i-1]['x'])
            
            angle_diff = abs(curr_dir - prev_dir)
            if angle_diff > np.pi/2:  # 90 degrees
                direction_changes += 1
        
        return direction_changes > len(positions) * 0.3


class WeaponDetector:
    """Enhanced weapon detection with custom training"""
    
    def __init__(self, model_path: str = "yolov8n.pt"):
        self.model = YOLO(model_path)
        self.weapon_classes = {
            'knife': {'severity': 'critical', 'confidence_threshold': 0.7},
            'gun': {'severity': 'critical', 'confidence_threshold': 0.8},
            'rifle': {'severity': 'critical', 'confidence_threshold': 0.8},
            'pistol': {'severity': 'critical', 'confidence_threshold': 0.8},
            'sword': {'severity': 'high', 'confidence_threshold': 0.6},
            'scissors': {'severity': 'medium', 'confidence_threshold': 0.5}
        }
    
    def detect_weapons(self, frame: np.ndarray) -> List[Dict]:
        """Detect weapons with enhanced accuracy"""
        results = self.model(frame, verbose=False)
        detections = []
        
        for r in results:
            boxes = r.boxes
            for box in boxes:
                cls = int(box.cls[0])
                conf = float(box.conf[0])
                class_name = r.names[cls].lower()
                
                if class_name in self.weapon_classes:
                    weapon_config = self.weapon_classes[class_name]
                    if conf >= weapon_config['confidence_threshold']:
                        x1, y1, x2, y2 = box.xyxy[0].tolist()
                        
                        detections.append({
                            'type': 'weapon',
                            'class': class_name,
                            'confidence': conf,
                            'severity': weapon_config['severity'],
                            'boundingBox': {
                                'x': int(x1),
                                'y': int(y1),
                                'w': int(x2 - x1),
                                'h': int(y2 - y1)
                            },
                            'description': f"Weapon detected: {class_name} ({conf*100:.1f}% confidence)"
                        })
        
        return detections


class VehicleAnalyzer:
    """Analyze vehicles for suspicious activities"""
    
    def __init__(self):
        self.vehicle_tracker = {}
        self.restricted_zones = []  # Define restricted areas
    
    def analyze_vehicles(self, frame: np.ndarray, timestamp: float) -> List[Dict]:
        """Analyze vehicles for suspicious behavior"""
        # Use YOLO to detect vehicles
        model = YOLO('yolov8n.pt')
        results = model(frame, verbose=False)
        
        detections = []
        vehicle_classes = ['car', 'truck', 'bus', 'motorcycle']
        
        for r in results:
            boxes = r.boxes
            for box in boxes:
                cls = int(box.cls[0])
                conf = float(box.conf[0])
                class_name = r.names[cls].lower()
                
                if class_name in vehicle_classes and conf > 0.5:
                    x1, y1, x2, y2 = box.xyxy[0].tolist()
                    
                    # Check if vehicle is in restricted zone
                    is_restricted = self._check_restricted_zone(x1, y1, x2, y2)
                    
                    detection = {
                        'type': 'vehicle',
                        'class': class_name,
                        'confidence': conf,
                        'severity': 'high' if is_restricted else 'medium',
                        'boundingBox': {
                            'x': int(x1),
                            'y': int(y1),
                            'w': int(x2 - x1),
                            'h': int(y2 - y1)
                        },
                        'description': f"Vehicle detected: {class_name}"
                    }
                    
                    if is_restricted:
                        detection['description'] += " (IN RESTRICTED ZONE)"
                    
                    detections.append(detection)
        
        return detections
    
    def _check_restricted_zone(self, x1: float, y1: float, x2: float, y2: float) -> bool:
        """Check if vehicle is in restricted zone"""
        # Implement zone checking logic
        # For now, return False - this would be configured per deployment
        return False
    
    def add_restricted_zone(self, zone: Dict):
        """Add restricted zone for vehicle monitoring"""
        self.restricted_zones.append(zone)


class AudioThreatAnalyzer:
    """Enhanced audio analysis for threat detection"""
    
    def __init__(self):
        self.threat_classifier = pipeline(
            "text-classification",
            model="distilbert-base-uncased-finetuned-sst-2-english"
        )
        
        # Enhanced threat keywords
        self.threat_keywords = {
            'weapons': ['gun', 'knife', 'weapon', 'shoot', 'stab', 'kill'],
            'violence': ['attack', 'hurt', 'fight', 'violence', 'assault'],
            'explosives': ['bomb', 'explosive', 'blast', 'detonate'],
            'emergency': ['help', 'emergency', 'police', 'fire', 'ambulance'],
            'suspicious': ['suspicious', 'strange', 'weird', 'unusual']
        }
    
    def analyze_audio_threats(self, transcript: str, segments: List[Dict]) -> List[Dict]:
        """Enhanced audio threat analysis"""
        threats = []
        
        for segment in segments:
            text = segment['text'].lower()
            threat_score = 0
            threat_categories = []
            
            # Check for threat keywords
            for category, keywords in self.threat_keywords.items():
                if any(keyword in text for keyword in keywords):
                    threat_categories.append(category)
                    threat_score += 1
            
            if threat_score > 0:
                # Use BERT for sentiment analysis
                sentiment = self.threat_classifier(segment['text'])[0]
                
                severity = 'low'
                if threat_score >= 3 or 'weapons' in threat_categories:
                    severity = 'critical'
                elif threat_score >= 2 or 'violence' in threat_categories:
                    severity = 'high'
                elif threat_score >= 1:
                    severity = 'medium'
                
                threats.append({
                    'type': 'speech',
                    'timestamp': segment['start'],
                    'text': segment['text'],
                    'confidence': sentiment['score'],
                    'severity': severity,
                    'categories': threat_categories,
                    'description': f"Audio threat detected: {', '.join(threat_categories)}"
                })
        
        return threats