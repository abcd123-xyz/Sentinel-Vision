"""
Sentinel-Vision ML Service v4 — Intelligent Pipeline
YOLOv8m + DeepSORT + Whisper + Ollama (llava/llama3) + Adaptive Learning

Fixes:
1. Context understanding via llava vision model (real knife vs toy, running vs exercising)
2. Real threat NLP via llama3 (replaces BERT sentiment workaround)
3. Adaptive confidence thresholds that learn from operator feedback
4. Natural language descriptions for every detection
"""

from flask import Flask, request, jsonify
from flask_cors import CORS
import cv2
import numpy as np
from ultralytics import YOLO
import whisper
import torch
import os, json, time, threading, base64, subprocess, pickle, sqlite3
import tempfile
from deep_sort_realtime.deepsort_tracker import DeepSort

# ── Ensure local ffmpeg.exe is on PATH (bundled in ml-service/) ───────────────
_ml_dir = os.path.dirname(os.path.abspath(__file__))
if _ml_dir not in os.environ.get('PATH', ''):
    os.environ['PATH'] = _ml_dir + os.pathsep + os.environ.get('PATH', '')

from ollama_client import (
    is_ollama_available, analyze_frame_context, analyze_weapon_context,
    analyze_speech_threat, generate_scene_summary, VISION_MODEL, TEXT_MODEL
)
from feedback_learner import (
    get_threshold, get_all_thresholds, record_feedback, get_feedback_stats
)

app = Flask(__name__)
CORS(app)

# ── Device ─────────────────────────────────────────────────────────────────────
device = "cuda" if torch.cuda.is_available() else "cpu"
print(f"[INIT] Device: {device}")

# ── Models ─────────────────────────────────────────────────────────────────────
print("[INIT] Loading YOLOv8m...")
yolo_model = YOLO('yolov8m.pt')
print("[INIT] ✓ YOLOv8m (COCO — persons, vehicles, bags)")

# Threat-specific model: Gun, Knife, Grenade, Explosion
# Trained on security surveillance dataset — much better than COCO for weapons
THREAT_MODEL_PATH = os.path.join(os.path.dirname(__file__), 'threat_model.pt')
if os.path.exists(THREAT_MODEL_PATH):
    threat_model = YOLO(THREAT_MODEL_PATH)
    THREAT_MODEL_AVAILABLE = True
    print(f"[INIT] ✓ Threat model (Gun/Knife/Grenade/Explosion) — classes: {list(threat_model.names.values())}")
else:
    threat_model = None
    THREAT_MODEL_AVAILABLE = False
    print("[INIT] ⚠ threat_model.pt not found — weapon detection uses COCO only")

print("[INIT] Loading Whisper base...")
whisper_model = whisper.load_model("base", device=device)
print("[INIT] ✓ Whisper")

# ── Ollama (local LLM) ─────────────────────────────────────────────────────────
OLLAMA_AVAILABLE = is_ollama_available()
if OLLAMA_AVAILABLE:
    print(f"[INIT] ✓ Ollama available — vision={VISION_MODEL}, text={TEXT_MODEL}")
else:
    print("[INIT] ⚠ Ollama not running — context analysis disabled")
    print("[INIT]   Install: https://ollama.com/download")
    print(f"[INIT]   Then: ollama pull {VISION_MODEL} && ollama pull {TEXT_MODEL}")

# ── Face recognition (optional) ───────────────────────────────────────────────
try:
    import face_recognition as _fr
    FACE_RECOGNITION_AVAILABLE = True
    print("[INIT] ✓ face_recognition")
except ImportError:
    _fr = None
    FACE_RECOGNITION_AVAILABLE = False
    print("[INIT] ⚠ face_recognition not installed")

# ── Voice assistant (optional) ─────────────────────────────────────────────────
try:
    from voice_assistant import VoiceAssistant
    _voice = VoiceAssistant(whisper_model=whisper_model)  # reuse loaded Whisper
    VOICE_AVAILABLE = True
    print("[INIT] ✓ VoiceAssistant (offline: Whisper STT + spaCy NLP + pyttsx3 TTS)")
except Exception as e:
    _voice = None
    VOICE_AVAILABLE = False
    print(f"[INIT] ⚠ VoiceAssistant unavailable: {e}")

print("[INIT] All models ready.\n")

# ── Constants ──────────────────────────────────────────────────────────────────
WEAPON_CLASSES  = {'knife', 'scissors'}
VEHICLE_CLASSES = {'car', 'truck', 'bus', 'motorcycle', 'bicycle'}
PERSON_CLASS    = 'person'
BAG_CLASSES     = {'backpack', 'handbag', 'suitcase'}

LOITER_FRAME_THRESHOLD = 60
SPEED_SPIKE_THRESHOLD  = 80
CROWD_THRESHOLD        = 5

# ── Tracker registry ───────────────────────────────────────────────────────────
_trackers:    dict = {}
_track_state: dict = {}

def get_tracker(vid: str) -> DeepSort:
    if vid not in _trackers:
        _trackers[vid]    = DeepSort(max_age=30, n_init=3, nms_max_overlap=0.7)
        _track_state[vid] = {}
    return _trackers[vid]

def reset_tracker(vid: str):
    _trackers.pop(vid, None)
    _track_state.pop(vid, None)

# ── Watchlist DB ───────────────────────────────────────────────────────────────
WATCHLIST_DB = os.path.join(os.path.dirname(__file__), "watchlist.db")

def _init_watchlist_db():
    conn = sqlite3.connect(WATCHLIST_DB)
    conn.execute("""
        CREATE TABLE IF NOT EXISTS watchlist (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            name TEXT NOT NULL,
            threat_level TEXT NOT NULL DEFAULT 'medium',
            face_encoding BLOB,
            notes TEXT,
            added_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
        )
    """)
    conn.commit()
    conn.close()

_init_watchlist_db()

def _load_known_faces():
    conn = sqlite3.connect(WATCHLIST_DB)
    rows = conn.execute("SELECT name, threat_level, face_encoding FROM watchlist WHERE face_encoding IS NOT NULL").fetchall()
    conn.close()
    encodings, names, levels = [], [], []
    for name, level, blob in rows:
        try:
            encodings.append(pickle.loads(blob))
            names.append(name); levels.append(level)
        except Exception:
            pass
    return encodings, names, levels

# ── Core helpers ───────────────────────────────────────────────────────────────

def classify_detection(cls: str):
    c = cls.lower()
    if c in WEAPON_CLASSES:   return 'weapon'
    if c in VEHICLE_CLASSES:  return 'vehicle'
    if c in BAG_CLASSES:      return 'bag'
    if c == PERSON_CLASS:     return 'face'
    return None

def base_severity(t: str, conf: float) -> str:
    if t == 'weapon':  return 'critical' if conf > 0.85 else 'high' if conf > 0.65 else 'medium'
    if t == 'vehicle': return 'medium'
    if t == 'face':    return 'low' if conf < 0.8 else 'medium'
    if t == 'speech':  return 'high' if conf > 0.8 else 'medium'
    return 'low'

def compute_threat_score(detections: list, rules: list) -> float:
    score = 0.0
    for d in detections:
        w = {'weapon':40,'face':5,'vehicle':10,'bag':8,'speech':20}.get(d['type'], 5)
        score += w * d['confidence']
    for r in rules:
        score += {'CRITICAL':30,'HIGH':20,'LOITERING':15,'SUSPICIOUS':10,'CROWD':12}.get(r, 5)
    return min(score, 100.0)

def apply_rules(raw_dets: list, track_states: dict, audio_threats: list) -> list:
    triggered = []
    classes   = {d['class'] for d in raw_dets}
    persons   = sum(1 for d in raw_dets if d['class'] == PERSON_CLASS)
    if (classes & WEAPON_CLASSES) and PERSON_CLASS in classes:
        triggered.append({'rule':'PERSON_WITH_WEAPON','severity':'critical',
                          'description':'Person detected with weapon — CRITICAL THREAT'})
    if persons >= CROWD_THRESHOLD:
        triggered.append({'rule':'CROWD_DENSITY','severity':'high',
                          'description':f'High crowd density: {persons} persons in frame'})
    for tid, st in track_states.items():
        if st.get('frames_stationary',0) >= LOITER_FRAME_THRESHOLD:
            triggered.append({'rule':'LOITERING','severity':'medium',
                              'description':f'Track {tid} stationary {st["frames_stationary"]} frames',
                              'track_id':tid})
        speeds = st.get('speed_history',[])
        if len(speeds) >= 3 and sum(speeds[-3:])/3 > SPEED_SPIKE_THRESHOLD:
            triggered.append({'rule':'SUDDEN_MOVEMENT','severity':'medium',
                              'description':f'Track {tid} sudden speed spike','track_id':tid})
    for at in audio_threats:
        if PERSON_CLASS in classes:
            triggered.append({'rule':'AUDIO_VISION_FUSION','severity':'high',
                              'description':f'Threat keyword + person visible: "{at.get("text","")[:60]}"'})
    return triggered

def update_track_state(vid: str, tid: int, center: tuple) -> dict:
    states = _track_state.setdefault(vid, {})
    key = str(tid)
    if key not in states:
        states[key] = {'frames_stationary':0,'last_center':center,'speed_history':[],'trajectory':[center]}
        return states[key]
    prev = states[key]['last_center']
    dist = ((center[0]-prev[0])**2+(center[1]-prev[1])**2)**0.5
    states[key]['speed_history'].append(dist)
    if len(states[key]['speed_history']) > 30: states[key]['speed_history'].pop(0)
    states[key]['frames_stationary'] = states[key]['frames_stationary']+1 if dist < 8 else 0
    states[key]['last_center'] = center
    states[key]['trajectory'].append(center)
    if len(states[key]['trajectory']) > 200: states[key]['trajectory'].pop(0)
    return states[key]

def run_yolo_and_track(frame: np.ndarray, tracker: DeepSort, vid: str):
    """
    Dual-model detection:
    1. YOLOv8m (COCO) — persons, vehicles, bags at adaptive thresholds
    2. Threat model (YOLOv8n-threat) — Gun, Knife, Grenade, Explosion
       trained specifically on security surveillance data
    Results are merged before tracking.
    """
    raw_dets, ds_input = [], []

    # ── Model 1: YOLOv8m COCO ─────────────────────────────────────────────────
    results = yolo_model(frame, verbose=False, conf=0.15)
    for r in results:
        for box in r.boxes:
            cid   = int(box.cls[0]); conf_ = float(box.conf[0])
            cname = r.names[cid]
            ttype = classify_detection(cname)
            if ttype is None: continue
            if conf_ < get_threshold(cname): continue
            x1,y1,x2,y2 = [int(v) for v in box.xyxy[0].tolist()]
            raw_dets.append({'type':ttype,'class':cname,'confidence':round(conf_,3),
                             'boundingBox':{'x':x1,'y':y1,'w':x2-x1,'h':y2-y1},
                             'source':'yolov8m'})
            if cname in (PERSON_CLASS,*BAG_CLASSES):
                ds_input.append(([x1,y1,x2-x1,y2-y1], conf_, cname))

    # ── Model 2: Threat-specific model ────────────────────────────────────────
    # Runs at low conf — this model was trained on weapons so it's reliable
    if THREAT_MODEL_AVAILABLE:
        # Map threat model class names to our internal types
        THREAT_CLASS_MAP = {
            'gun':       ('weapon', 0.30),
            'knife':     ('weapon', 0.25),
            'grenade':   ('weapon', 0.25),
            'explosion': ('weapon', 0.20),
        }
        t_results = threat_model(frame, verbose=False, conf=0.15)
        for r in t_results:
            for box in r.boxes:
                cid   = int(box.cls[0]); conf_ = float(box.conf[0])
                cname = r.names[cid].lower()
                if cname not in THREAT_CLASS_MAP: continue
                ttype, min_conf = THREAT_CLASS_MAP[cname]
                if conf_ < min_conf: continue
                x1,y1,x2,y2 = [int(v) for v in box.xyxy[0].tolist()]
                raw_dets.append({'type':ttype,'class':cname,'confidence':round(conf_,3),
                                 'boundingBox':{'x':x1,'y':y1,'w':x2-x1,'h':y2-y1},
                                 'source':'threat_model'})
                ds_input.append(([x1,y1,x2-x1,y2-y1], conf_, cname))

    # ── DeepSORT tracking ──────────────────────────────────────────────────────
    tracks = []
    if ds_input:
        try:
            for t in tracker.update_tracks(ds_input, frame=frame):
                if not t.is_confirmed(): continue
                ltrb = t.to_ltrb()
                cx,cy = int((ltrb[0]+ltrb[2])/2), int((ltrb[1]+ltrb[3])/2)
                st = update_track_state(vid, t.track_id, (cx,cy))
                tracks.append({'track_id':t.track_id,'class':t.get_det_class() or 'person',
                               'bbox':{'x':int(ltrb[0]),'y':int(ltrb[1]),'w':int(ltrb[2]-ltrb[0]),'h':int(ltrb[3]-ltrb[1])},
                               'center':[cx,cy],'frames_stationary':st['frames_stationary'],
                               'speed':round(st['speed_history'][-1],1) if st['speed_history'] else 0,
                               'trajectory':st['trajectory'][-20:]})
        except Exception as e:
            print(f"[TRACK] {e}")
    return raw_dets, tracks


def enrich_detections_with_context(frame: np.ndarray, raw_dets: list, rules: list) -> list:
    """
    For each detection, optionally enrich with Ollama context analysis.
    - Weapon detections → verify with llava (real vs false positive)
    - All detections → get natural language description
    - Adjusts severity based on LLM assessment
    """
    enriched = []
    sev_order = ['low','medium','high','critical']

    for d in raw_dets:
        det = dict(d)
        sev = d.get('severity') or base_severity(d['type'], d['confidence'])
        if any(r['rule'] == 'PERSON_WITH_WEAPON' for r in rules): sev = 'critical'

        llm_context = None

        if OLLAMA_AVAILABLE and d['type'] == 'weapon' and d.get('boundingBox'):
            # Verify weapon with focused crop analysis
            weapon_check = analyze_weapon_context(frame, d['boundingBox'])
            if weapon_check:
                llm_context = weapon_check
                if not weapon_check.get('is_real_weapon', True):
                    # LLM says false positive — downgrade severity and flag it
                    sev = 'low'
                    det['false_positive_likely'] = True
                    det['description'] = (
                        f"[YOLOv8m→llava] Possible false positive: "
                        f"{weapon_check.get('object_description','unknown object')} "
                        f"(YOLO conf {d['confidence']*100:.0f}%, "
                        f"LLM conf {weapon_check.get('confidence',0)*100:.0f}%)"
                    )
                else:
                    # Confirmed weapon — use LLM confidence to adjust severity
                    llm_conf = weapon_check.get('confidence', d['confidence'])
                    sev = base_severity('weapon', llm_conf)
                    det['description'] = (
                        f"[YOLOv8m+llava] {weapon_check.get('object_description', d['class'])} "
                        f"confirmed ({llm_conf*100:.0f}% confidence)"
                    )

        if not det.get('description'):
            det['description'] = d.get('description') or f"[YOLOv8m] {d['class']} ({d['confidence']*100:.1f}%)"

        det['severity'] = sev
        if llm_context:
            det['llm_context'] = llm_context
        enriched.append(det)

    return enriched


def recognize_faces_in_frame(frame: np.ndarray) -> list:
    if not FACE_RECOGNITION_AVAILABLE: return []
    encodings, names, levels = _load_known_faces()
    if not encodings: return []
    try:
        locs  = _fr.face_locations(frame)
        fencs = _fr.face_encodings(frame, locs)
        dets  = []
        for (top,right,bottom,left), fenc in zip(locs, fencs):
            dists   = _fr.face_distance(encodings, fenc)
            matches = _fr.compare_faces(encodings, fenc, tolerance=0.6)
            if matches:
                idx = int(np.argmin(dists))
                if matches[idx]:
                    conf = float(1 - dists[idx])
                    dets.append({'type':'face','class':'person','confidence':round(conf,3),
                                 'severity': levels[idx] if levels[idx] in ('low','medium','high','critical') else 'medium',
                                 'boundingBox':{'x':left,'y':top,'w':right-left,'h':bottom-top},
                                 'watchlist_match': names[idx],
                                 'description':f"[FaceRec] Watchlist match: {names[idx]} ({conf*100:.1f}%)"})
        return dets
    except Exception as e:
        print(f"[FACE] {e}"); return []

# ── /health ────────────────────────────────────────────────────────────────────

@app.route('/health', methods=['GET'])
def health():
    conn = sqlite3.connect(WATCHLIST_DB)
    wl_size = conn.execute("SELECT COUNT(*) FROM watchlist").fetchone()[0]
    conn.close()
    fb_stats = get_feedback_stats()
    return jsonify({
        'status': 'healthy',
        'models': {
            'yolo': 'yolov8m',
            'threat_model': 'YOLOv8n-threat (Gun/Knife/Grenade/Explosion)' if THREAT_MODEL_AVAILABLE else 'unavailable',
            'whisper': 'base',
            'ollama_vision': VISION_MODEL if OLLAMA_AVAILABLE else 'unavailable',
            'ollama_text': TEXT_MODEL if OLLAMA_AVAILABLE else 'unavailable',
            'tracker': 'deepsort',
            'face_recognition': 'active' if FACE_RECOGNITION_AVAILABLE else 'unavailable',
            'voice_assistant': ('active' if (_voice and _voice.is_listening) else 'inactive') if VOICE_AVAILABLE else 'unavailable',
            'adaptive_learning': 'active',
        },
        'device': device,
        'watchlist_size': wl_size,
        'ollama_available': OLLAMA_AVAILABLE,
        'learning_stats': fb_stats,
        'version': '4.0-intelligent'
    })

# ── /detect/frame ──────────────────────────────────────────────────────────────

@app.route('/detect/frame', methods=['POST'])
def detect_frame():
    if 'frame' not in request.files:
        return jsonify({'error': 'No frame'}), 400
    ts  = float(request.form.get('timestamp', 0))
    vid = request.form.get('video_id', 'live')
    # Whether to run Ollama context analysis (slower, skip for high-fps live feeds)
    use_llm = request.form.get('use_llm', 'false').lower() == 'true'

    nparr = np.frombuffer(request.files['frame'].read(), np.uint8)
    frame = cv2.imdecode(nparr, cv2.IMREAD_COLOR)
    if frame is None:
        return jsonify({'error': 'Invalid image'}), 400

    tracker  = get_tracker(vid)
    raw_dets, tracks = run_yolo_and_track(frame, tracker, vid)

    face_matches = recognize_faces_in_frame(frame)
    raw_dets = [d for d in raw_dets if d['type'] != 'face'] + face_matches + \
               [d for d in raw_dets if d['type'] == 'face' and not face_matches]

    track_states = _track_state.get(vid, {})
    rules = apply_rules(raw_dets, track_states, [])

    # Enrich with Ollama context if requested (or if weapon detected — always verify weapons)
    has_weapon = any(d['type'] == 'weapon' for d in raw_dets)
    if use_llm or (OLLAMA_AVAILABLE and has_weapon):
        detections = enrich_detections_with_context(frame, raw_dets, rules)
    else:
        detections = []
        for d in raw_dets:
            sev = d.get('severity') or base_severity(d['type'], d['confidence'])
            if any(r['rule'] == 'PERSON_WITH_WEAPON' for r in rules): sev = 'critical'
            detections.append({**d, 'severity': sev, 'timestamp': ts,
                               'description': d.get('description') or f"[YOLOv8m] {d['class']} ({d['confidence']*100:.1f}%)"})

    # Add timestamps
    for d in detections:
        d['timestamp'] = ts

    return jsonify({
        'detections': detections,
        'tracks': tracks,
        'rules': rules,
        'threat_score': round(compute_threat_score(raw_dets, [r['rule'] for r in rules]), 1),
        'person_count': sum(1 for d in raw_dets if d['class'] == PERSON_CLASS),
        'ollama_used': OLLAMA_AVAILABLE and (use_llm or has_weapon)
    })

# ── /detect/video ──────────────────────────────────────────────────────────────

@app.route('/detect/video', methods=['POST'])
def detect_video():
    if 'video' not in request.files:
        return jsonify({'error': 'No video'}), 400
    vid = request.form.get('video_id', f'vid_{int(time.time())}')
    reset_tracker(vid)
    tracker = get_tracker(vid)

    with tempfile.NamedTemporaryFile(suffix='.mp4', delete=False) as tmp:
        request.files['video'].save(tmp.name)
        vpath = tmp.name

    try:
        cap    = cv2.VideoCapture(vpath)
        fps    = cap.get(cv2.CAP_PROP_FPS) or 25
        W      = int(cap.get(cv2.CAP_PROP_FRAME_WIDTH))  or 640
        H      = int(cap.get(cv2.CAP_PROP_FRAME_HEIGHT)) or 480
        sample = max(1, int(fps / 2))

        all_dets, timeline, heatmap_acc = [], [], np.zeros((H, W), dtype=np.float32)
        fidx, last_ev_ts = 0, -5.0
        # Run Ollama on every 10th sampled frame (not every frame — too slow)
        ollama_frame_interval = 10
        ollama_frame_count = 0

        while cap.isOpened():
            ret, frame = cap.read()
            if not ret: break
            if fidx % sample == 0:
                ts = round(fidx / fps, 2)
                raw_dets, tracks = run_yolo_and_track(frame, tracker, vid)
                face_matches = recognize_faces_in_frame(frame)
                raw_dets = [d for d in raw_dets if d['type'] != 'face'] + face_matches + \
                           [d for d in raw_dets if d['type'] == 'face' and not face_matches]

                for t in tracks:
                    cx,cy = t['center']
                    if 0 <= cy < H and 0 <= cx < W:
                        cv2.circle(heatmap_acc, (cx,cy), 20, 1, -1)

                rules = apply_rules(raw_dets, _track_state.get(vid,{}), [])

                # Use Ollama on weapon detections always, and periodically for scene context
                has_weapon = any(d['type'] == 'weapon' for d in raw_dets)
                use_ollama = OLLAMA_AVAILABLE and (has_weapon or ollama_frame_count % ollama_frame_interval == 0)

                if use_ollama and raw_dets:
                    frame_dets = enrich_detections_with_context(frame, raw_dets, rules)
                    # Also get full scene context periodically
                    if ollama_frame_count % ollama_frame_interval == 0:
                        scene = analyze_frame_context(frame, raw_dets)
                        if scene and scene.get('threat_present'):
                            # Scene-level threat detected by LLM — add as a detection
                            frame_dets.append({
                                'type': 'face',
                                'class': 'scene_analysis',
                                'confidence': scene.get('confidence', 0.7),
                                'severity': scene.get('severity', 'medium'),
                                'timestamp': ts,
                                'boundingBox': None,
                                'description': f"[llava] {scene.get('scene','')} — {scene.get('reasoning','')}",
                                'llm_context': scene
                            })
                else:
                    frame_dets = []
                    for d in raw_dets:
                        sev = d.get('severity') or base_severity(d['type'], d['confidence'])
                        if any(r['rule']=='PERSON_WITH_WEAPON' for r in rules): sev='critical'
                        frame_dets.append({**d,'severity':sev,'timestamp':ts,
                                           'description': d.get('description') or f"[YOLOv8m] {d['class']} at {ts:.1f}s ({d['confidence']*100:.1f}%)",
                                           'tracks':[t['track_id'] for t in tracks]})

                all_dets.extend(frame_dets)
                ollama_frame_count += 1

                for rule in rules:
                    if ts - last_ev_ts >= 3.0:
                        timeline.append({'timestamp':ts,'event':rule['rule'],
                                         'severity':rule['severity'],'description':rule['description']})
                        last_ev_ts = ts
                if raw_dets:
                    sev_order = ['low','medium','high','critical']
                    best = max((d['severity'] for d in frame_dets),
                               key=lambda s: sev_order.index(s), default='low')
                    timeline.append({'timestamp':ts,'event':'DETECTION','severity':best,
                                     'description':f"{len(raw_dets)} object(s) detected"})
            fidx += 1
        cap.release()

        # Heatmap
        hb64 = None
        if heatmap_acc.max() > 0:
            norm = cv2.normalize(heatmap_acc, None, 0, 255, cv2.NORM_MINMAX).astype(np.uint8)
            _, buf = cv2.imencode('.png', cv2.applyColorMap(norm, cv2.COLORMAP_JET))
            hb64 = base64.b64encode(buf).decode()

        # Deduplicate timeline
        buckets: dict = {}
        sev_order = ['low','medium','high','critical']
        for ev in sorted(timeline, key=lambda e: e['timestamp']):
            b = int(ev['timestamp'])
            if b not in buckets or sev_order.index(ev['severity']) > sev_order.index(buckets[b]['severity']):
                buckets[b] = ev
        clean_timeline = sorted(buckets.values(), key=lambda e: e['timestamp'])

        # Generate LLM incident summary
        duration = round(fidx / fps, 2)
        summary = generate_scene_summary(all_dets, clean_timeline, duration) if OLLAMA_AVAILABLE else None

        return jsonify({'detections': all_dets, 'timeline': clean_timeline,
                        'heatmap': hb64, 'totalFrames': fidx,
                        'duration': duration, 'fps': round(fps,1),
                        'resolution': {'width':W,'height':H},
                        'incident_summary': summary,
                        'ollama_used': OLLAMA_AVAILABLE})
    except Exception as e:
        return jsonify({'error': str(e)}), 500
    finally:
        reset_tracker(vid)
        if os.path.exists(vpath): os.remove(vpath)

# ── /transcribe (Whisper + llama3 instead of BERT) ────────────────────────────

@app.route('/transcribe', methods=['POST'])
def transcribe_audio():
    if 'audio' not in request.files:
        return jsonify({'error': 'No audio'}), 400
    with tempfile.NamedTemporaryFile(suffix='.wav', delete=False) as tmp:
        request.files['audio'].save(tmp.name); apath = tmp.name
    try:
        result   = whisper_model.transcribe(apath)
        segments = result.get('segments', [])
        threats  = []

        for seg in segments:
            text = seg['text'].strip()
            if not text: continue

            if OLLAMA_AVAILABLE:
                # Use llama3 for real threat understanding — not BERT sentiment
                llm_result = analyze_speech_threat(text)
                if llm_result and llm_result.get('threat_detected'):
                    sev = llm_result.get('severity', 'medium')
                    conf = llm_result.get('confidence', 0.7)
                    key_phrases = llm_result.get('key_phrases', [])
                    threats.append({
                        'type': 'speech',
                        'timestamp': seg['start'],
                        'text': text,
                        'confidence': round(conf, 3),
                        'severity': sev,
                        'threat_type': llm_result.get('threat_type', 'unknown'),
                        'key_phrases': key_phrases,
                        'recommended_action': llm_result.get('recommended_action', 'monitor'),
                        'description': f"[Whisper+llama3] {llm_result.get('threat_type','threat')}: \"{text[:80]}\"",
                        'llm_reasoning': llm_result.get('reasoning', '')
                    })
            else:
                # Fallback: keyword matching only (no BERT — it was misleading)
                THREAT_KEYWORDS = [
                    'weapon','gun','knife','attack','threat','kill','hurt',
                    'bomb','explosive','danger','help','emergency','shoot','fire',
                    'hostage','explosive','grenade','ambush','assassin'
                ]
                text_lower = text.lower()
                matched = [kw for kw in THREAT_KEYWORDS if kw in text_lower]
                if matched:
                    threats.append({
                        'type': 'speech',
                        'timestamp': seg['start'],
                        'text': text,
                        'confidence': 0.6,
                        'severity': 'high' if any(k in matched for k in ['gun','bomb','kill','shoot']) else 'medium',
                        'key_phrases': matched,
                        'description': f"[Whisper+keywords] Suspicious speech: \"{text[:80]}\""
                    })

        return jsonify({'transcript': result['text'], 'threats': threats, 'segments': len(segments)})
    finally:
        if os.path.exists(apath): os.remove(apath)

# ── /feedback — operator confirms or dismisses a detection ────────────────────

@app.route('/feedback', methods=['POST'])
def submit_feedback():
    """
    Called when operator marks a threat as investigated (confirmed)
    or dismisses it (false positive). Updates adaptive thresholds.
    
    Body: { class_name, threat_type, was_confirmed, confidence, ollama_verified? }
    """
    data = request.get_json() or {}
    class_name  = data.get('class_name', 'person')
    threat_type = data.get('threat_type', 'face')
    confirmed   = bool(data.get('was_confirmed', True))
    confidence  = float(data.get('confidence', 0.5))
    ollama_ver  = bool(data.get('ollama_verified', False))

    record_feedback(class_name, threat_type, confirmed, confidence, ollama_ver)
    stats = get_feedback_stats()
    return jsonify({
        'success': True,
        'message': f"Threshold for '{class_name}' updated",
        'new_threshold': stats['current_thresholds'].get(class_name, {}).get('threshold'),
        'learning_stats': stats
    })

@app.route('/feedback/stats', methods=['GET'])
def feedback_stats():
    return jsonify(get_feedback_stats())

@app.route('/feedback/thresholds', methods=['GET'])
def feedback_thresholds():
    return jsonify(get_all_thresholds())

# ── /extract-audio ─────────────────────────────────────────────────────────────

@app.route('/extract-audio', methods=['POST'])
def extract_audio():
    if 'video' not in request.files:
        return jsonify({'error': 'No video'}), 400
    with tempfile.NamedTemporaryFile(suffix='.mp4', delete=False) as tv:
        request.files['video'].save(tv.name); vpath = tv.name
    apath = vpath.replace('.mp4', '.wav')
    try:
        subprocess.run(['ffmpeg','-i',vpath,'-vn','-acodec','pcm_s16le',
                        '-ar','16000','-ac','1',apath,'-y'], capture_output=True, check=True)
        with open(apath,'rb') as f: data = f.read()
        return data, 200, {'Content-Type':'audio/wav'}
    except Exception as e:
        return jsonify({'error': str(e)}), 500
    finally:
        for p in [vpath, apath]:
            if os.path.exists(p): os.remove(p)

# ── /watchlist/sync ────────────────────────────────────────────────────────────

@app.route('/watchlist/sync', methods=['POST'])
def watchlist_sync():
    name  = request.form.get('name')
    level = request.form.get('threat_level', 'medium')
    notes = request.form.get('notes', '')
    if not name: return jsonify({'error': 'name required'}), 400
    encoding_blob = None
    if FACE_RECOGNITION_AVAILABLE and 'photo' in request.files:
        with tempfile.NamedTemporaryFile(suffix='.jpg', delete=False) as tmp:
            request.files['photo'].save(tmp.name); ipath = tmp.name
        try:
            img  = _fr.load_image_file(ipath)
            encs = _fr.face_encodings(img)
            if encs: encoding_blob = pickle.dumps(encs[0])
        except Exception as e:
            print(f"[FACE] {e}")
        finally:
            if os.path.exists(ipath): os.remove(ipath)
    conn = sqlite3.connect(WATCHLIST_DB)
    conn.execute("INSERT INTO watchlist (name, threat_level, face_encoding, notes) VALUES (?,?,?,?)",
                 (name, level, encoding_blob, notes))
    conn.commit(); conn.close()
    return jsonify({'success': True, 'face_encoded': encoding_blob is not None})

# ── /stream ────────────────────────────────────────────────────────────────────

_live_streams: dict = {}

@app.route('/stream/start', methods=['POST'])
def stream_start():
    data = request.get_json() or {}
    url  = data.get('url', '0')
    sid  = data.get('stream_id', f'stream_{int(time.time())}')
    if sid in _live_streams and _live_streams[sid].get('active'):
        return jsonify({'stream_id': sid, 'status': 'already_running'})
    _live_streams[sid] = {'url': url, 'active': True, 'latest': None}
    t = threading.Thread(target=_stream_worker, args=(sid, url), daemon=True)
    t.start(); _live_streams[sid]['thread'] = t
    return jsonify({'stream_id': sid, 'status': 'started'})

@app.route('/stream/stop', methods=['POST'])
def stream_stop():
    data = request.get_json() or {}
    sid  = data.get('stream_id')
    if sid in _live_streams: _live_streams[sid]['active'] = False
    return jsonify({'stream_id': sid, 'status': 'stopped'})

@app.route('/stream/latest/<sid>', methods=['GET'])
def stream_latest(sid: str):
    entry = _live_streams.get(sid)
    if not entry: return jsonify({'error': 'Stream not found'}), 404
    return jsonify(entry.get('latest') or {'detections':[],'tracks':[],'rules':[],'threat_score':0})

def _stream_worker(sid: str, url: str):
    src = int(url) if str(url).isdigit() else url
    cap = cv2.VideoCapture(src)
    tracker = get_tracker(sid)
    fidx = 0
    while _live_streams.get(sid, {}).get('active'):
        ret, frame = cap.read()
        if not ret: time.sleep(0.1); continue
        if fidx % 5 == 0:
            ts = time.time()
            raw_dets, tracks = run_yolo_and_track(frame, tracker, sid)
            face_matches = recognize_faces_in_frame(frame)
            raw_dets = [d for d in raw_dets if d['type']!='face'] + face_matches + \
                       [d for d in raw_dets if d['type']=='face' and not face_matches]
            rules = apply_rules(raw_dets, _track_state.get(sid,{}), [])
            # Always verify weapons via Ollama in live feed
            has_weapon = any(d['type']=='weapon' for d in raw_dets)
            if OLLAMA_AVAILABLE and has_weapon:
                dets = enrich_detections_with_context(frame, raw_dets, rules)
            else:
                dets = []
                for d in raw_dets:
                    sev = d.get('severity') or base_severity(d['type'], d['confidence'])
                    if any(r['rule']=='PERSON_WITH_WEAPON' for r in rules): sev='critical'
                    dets.append({**d,'severity':sev,'timestamp':ts,
                                 'description': d.get('description') or f"[LIVE] {d['class']} ({d['confidence']*100:.1f}%)"})
            for d in dets: d['timestamp'] = ts
            _live_streams[sid]['latest'] = {'detections':dets,'tracks':tracks,'rules':rules,
                                            'threat_score':round(compute_threat_score(raw_dets,[r['rule'] for r in rules]),1),
                                            'timestamp':ts}
        fidx += 1
    cap.release(); reset_tracker(sid)

# ── /voice ─────────────────────────────────────────────────────────────────────

@app.route('/voice/start', methods=['POST'])
def voice_start():
    if not VOICE_AVAILABLE: return jsonify({'success':False,'message':'Voice assistant unavailable'}), 503
    try:
        data = request.get_json() or {}
        operator = data.get('operator', 'Operator')
        _voice.start_listening(operator=operator)
        return jsonify({'success':True,'message':'Voice assistant activated'})
    except Exception as e: return jsonify({'success':False,'message':str(e)}), 500

@app.route('/voice/stop', methods=['POST'])
def voice_stop():
    if not VOICE_AVAILABLE: return jsonify({'success':False,'message':'Voice assistant unavailable'}), 503
    try: _voice.stop_listening(); return jsonify({'success':True,'message':'Voice assistant deactivated'})
    except Exception as e: return jsonify({'success':False,'message':str(e)}), 500

# ── Entry point ────────────────────────────────────────────────────────────────

if __name__ == '__main__':
    print("="*60)
    print("  Sentinel-Vision ML Service v4 — Intelligent Pipeline")
    print(f"  Device  : {device}")
    print(f"  YOLO    : YOLOv8m (COCO) + {'Threat model (Gun/Knife/Grenade)' if THREAT_MODEL_AVAILABLE else 'NO threat model'}")
    print(f"  Vision  : {'llava via Ollama' if OLLAMA_AVAILABLE else 'disabled — install Ollama'}")
    print(f"  NLP     : {'llama3 via Ollama' if OLLAMA_AVAILABLE else 'keyword fallback'}")
    print(f"  Learning: adaptive threshold calibration (feedback_learner)")
    print(f"  FaceRec : {'enabled' if FACE_RECOGNITION_AVAILABLE else 'disabled'}")
    print(f"  Voice   : {'enabled' if VOICE_AVAILABLE else 'disabled'}")
    print("  Port    : 5001")
    print("="*60)
    app.run(host='0.0.0.0', port=5001, debug=False, threaded=True)
