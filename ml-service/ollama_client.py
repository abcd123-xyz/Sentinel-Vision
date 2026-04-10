"""
Ollama client for local LLM inference.
Handles vision analysis (llava) and threat NLP (llama3).
All inference stays on-prem — no data leaves the server.

Install Ollama: https://ollama.com/download
Then pull models:
  ollama pull llava        # vision model (~4GB)
  ollama pull llama3       # text model (~4GB)
"""

import requests
import base64
import json
import cv2
import numpy as np
from typing import Optional

OLLAMA_BASE = "http://localhost:11434"
VISION_MODEL = "llava"
TEXT_MODEL   = "llama3"

# ── Availability check ─────────────────────────────────────────────────────────

def is_ollama_available() -> bool:
    try:
        r = requests.get(f"{OLLAMA_BASE}/api/tags", timeout=2)
        return r.status_code == 200
    except Exception:
        return False

def get_available_models() -> list:
    try:
        r = requests.get(f"{OLLAMA_BASE}/api/tags", timeout=2)
        return [m['name'] for m in r.json().get('models', [])]
    except Exception:
        return []

def _model_available(name: str) -> bool:
    models = get_available_models()
    return any(name in m for m in models)

# ── Frame encoding ─────────────────────────────────────────────────────────────

def frame_to_b64(frame: np.ndarray, quality: int = 75) -> str:
    """Encode OpenCV frame to base64 JPEG."""
    _, buf = cv2.imencode('.jpg', frame, [cv2.IMWRITE_JPEG_QUALITY, quality])
    return base64.b64encode(buf).decode('utf-8')

# ── Vision analysis ────────────────────────────────────────────────────────────

def analyze_frame_context(frame: np.ndarray, yolo_detections: list) -> Optional[dict]:
    """
    Send frame + YOLO detections to llava for contextual understanding.
    Returns: { scene: str, threat_assessment: str, severity: str, confidence: float }
    
    This fixes:
    - "person running" vs "person exercising"
    - "real knife" vs "toy / kitchen knife"
    - Understanding group dynamics, intent, context
    """
    if not _model_available(VISION_MODEL):
        return None

    # Build context from YOLO detections
    det_summary = ", ".join(
        f"{d['class']} ({d['confidence']*100:.0f}%)" for d in yolo_detections
    ) if yolo_detections else "no objects detected by YOLO"

    prompt = f"""You are a surveillance security analyst for a high-security facility.

YOLO object detector found: {det_summary}

Analyze this surveillance frame and respond in JSON only:
{{
  "scene": "one sentence describing what is happening",
  "people_behavior": "describe what people are doing and if it looks suspicious",
  "threat_present": true or false,
  "threat_type": "weapon/violence/intrusion/loitering/normal/none",
  "severity": "critical/high/medium/low/none",
  "confidence": 0.0 to 1.0,
  "reasoning": "why you assessed this severity",
  "false_positive_check": "is the YOLO detection likely a false positive? explain"
}}

Be precise. A person jogging is NOT a threat. A kitchen knife on a table is NOT a threat.
A person holding a knife aggressively near others IS a threat."""

    try:
        b64 = frame_to_b64(frame)
        response = requests.post(
            f"{OLLAMA_BASE}/api/generate",
            json={
                "model": VISION_MODEL,
                "prompt": prompt,
                "images": [b64],
                "stream": False,
                "options": {"temperature": 0.1, "num_predict": 300}
            },
            timeout=15
        )
        if response.status_code != 200:
            return None

        text = response.json().get('response', '')
        # Extract JSON from response
        start = text.find('{')
        end   = text.rfind('}') + 1
        if start >= 0 and end > start:
            return json.loads(text[start:end])
    except Exception as e:
        print(f"[OLLAMA-VISION] Error: {e}")
    return None


def analyze_weapon_context(frame: np.ndarray, bbox: dict) -> Optional[dict]:
    """
    Focused weapon verification — is this actually a real weapon?
    Crops the detection region and asks llava specifically.
    """
    if not _model_available(VISION_MODEL):
        return None

    # Crop the weapon region with padding
    h, w = frame.shape[:2]
    pad = 40
    x1 = max(0, bbox['x'] - pad)
    y1 = max(0, bbox['y'] - pad)
    x2 = min(w, bbox['x'] + bbox['w'] + pad)
    y2 = min(h, bbox['y'] + bbox['h'] + pad)
    crop = frame[y1:y2, x1:x2]
    if crop.size == 0:
        return None

    prompt = """Look at this cropped image from a surveillance camera.
Is there a real weapon (knife, gun, blade) visible?

Respond in JSON only:
{
  "is_real_weapon": true or false,
  "object_description": "what you actually see",
  "confidence": 0.0 to 1.0,
  "reasoning": "brief explanation"
}

Examples of NOT weapons: toy knife, kitchen utensil on table, pen, phone, umbrella.
Examples of weapons: knife held in hand aggressively, visible firearm, blade."""

    try:
        b64 = frame_to_b64(crop)
        response = requests.post(
            f"{OLLAMA_BASE}/api/generate",
            json={
                "model": VISION_MODEL,
                "prompt": prompt,
                "images": [b64],
                "stream": False,
                "options": {"temperature": 0.05, "num_predict": 150}
            },
            timeout=10
        )
        if response.status_code != 200:
            return None
        text = response.json().get('response', '')
        start = text.find('{'); end = text.rfind('}') + 1
        if start >= 0 and end > start:
            return json.loads(text[start:end])
    except Exception as e:
        print(f"[OLLAMA-WEAPON] Error: {e}")
    return None


# ── Speech / text threat analysis ─────────────────────────────────────────────

def analyze_speech_threat(transcript: str, context: str = "") -> Optional[dict]:
    """
    Replace BERT sentiment with real threat understanding via llama3.
    Understands context, coded language, indirect threats.
    
    This fixes:
    - BERT only does positive/negative sentiment
    - llama3 understands "meet me after the event with the package" as suspicious
    - Understands coded language, indirect threats, distress signals
    """
    if not _model_available(TEXT_MODEL):
        return None

    prompt = f"""You are a security intelligence analyst. Analyze this transcript from surveillance audio.

Transcript: "{transcript}"
{f'Context: {context}' if context else ''}

Assess for security threats. Respond in JSON only:
{{
  "threat_detected": true or false,
  "threat_type": "direct_threat/coded_language/distress_call/suspicious_planning/normal",
  "severity": "critical/high/medium/low/none",
  "confidence": 0.0 to 1.0,
  "key_phrases": ["list", "of", "concerning", "phrases"],
  "reasoning": "why this is or isn't a threat",
  "recommended_action": "monitor/investigate/alert/none"
}}

Be precise. Normal conversation is NOT a threat.
Direct threats, coded planning, distress calls, weapon references ARE threats."""

    try:
        response = requests.post(
            f"{OLLAMA_BASE}/api/generate",
            json={
                "model": TEXT_MODEL,
                "prompt": prompt,
                "stream": False,
                "options": {"temperature": 0.1, "num_predict": 300}
            },
            timeout=20
        )
        if response.status_code != 200:
            return None
        text = response.json().get('response', '')
        start = text.find('{'); end = text.rfind('}') + 1
        if start >= 0 and end > start:
            return json.loads(text[start:end])
    except Exception as e:
        print(f"[OLLAMA-NLP] Error: {e}")
    return None


def generate_scene_summary(detections: list, timeline: list, duration: float) -> Optional[str]:
    """
    Generate a natural language incident summary for a processed video.
    Used in VideoDetail and incident reports.
    """
    if not _model_available(TEXT_MODEL):
        return None

    det_counts = {}
    for d in detections:
        det_counts[d['type']] = det_counts.get(d['type'], 0) + 1

    critical = [d for d in detections if d['severity'] == 'critical']
    high     = [d for d in detections if d['severity'] == 'high']

    prompt = f"""You are an NSG surveillance analyst. Write a concise incident summary report.

Video duration: {duration:.1f} seconds
Detections: {json.dumps(det_counts)}
Critical events: {len(critical)}
High severity events: {len(high)}
Timeline events: {json.dumps([e['description'] for e in timeline[:10]])}

Write a 2-3 sentence professional incident summary. Be factual and concise.
Start with the most critical finding. End with recommended action."""

    try:
        response = requests.post(
            f"{OLLAMA_BASE}/api/generate",
            json={
                "model": TEXT_MODEL,
                "prompt": prompt,
                "stream": False,
                "options": {"temperature": 0.2, "num_predict": 200}
            },
            timeout=15
        )
        if response.status_code != 200:
            return None
        return response.json().get('response', '').strip()
    except Exception as e:
        print(f"[OLLAMA-SUMMARY] Error: {e}")
    return None
