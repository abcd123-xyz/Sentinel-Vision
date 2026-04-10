"""
NSG Voice Assistant — Fully Offline Pipeline
============================================
STT  : OpenAI Whisper (already loaded in app.py — reused, no extra cost)
NLP  : spaCy en_core_web_sm for intent + entity extraction
LLM  : Ollama llama3 for complex/ambiguous queries (optional, falls back gracefully)
TTS  : pyttsx3 (Windows SAPI — offline)

NO audio ever leaves the machine. No Google, no cloud APIs.

Wake word: "sentinel"
Commands : status | threats | alert | emergency | report | search | help | zones | watchlist
"""

import threading
import queue
import json
import re
import time
import os
import requests
from datetime import datetime
from typing import Optional

# Ensure local ffmpeg.exe is on PATH
_ml_dir = os.path.dirname(os.path.abspath(__file__))
if _ml_dir not in os.environ.get('PATH', ''):
    os.environ['PATH'] = _ml_dir + os.pathsep + os.environ.get('PATH', '')

# ── TTS ───────────────────────────────────────────────────────────────────────
try:
    import pyttsx3
    TTS_AVAILABLE = True
except Exception:
    TTS_AVAILABLE = False

def _speak_worker(text: str):
    """Run TTS in its own thread — pyttsx3 must be init'd per thread on Windows."""
    try:
        engine = pyttsx3.init()
        engine.setProperty('rate', 160)
        engine.setProperty('volume', 0.85)
        engine.say(text)
        engine.runAndWait()
        engine.stop()
    except Exception as e:
        print(f"[VOICE] TTS error: {e}")

# ── Audio capture ─────────────────────────────────────────────────────────────
try:
    import pyaudio
    AUDIO_AVAILABLE = True
except ImportError:
    AUDIO_AVAILABLE = False

# ── spaCy NLP ─────────────────────────────────────────────────────────────────
try:
    import spacy
    try:
        _nlp = spacy.load("en_core_web_sm")
        SPACY_AVAILABLE = True
    except OSError:
        # Model not downloaded yet
        import subprocess, sys
        subprocess.run([sys.executable, "-m", "spacy", "download", "en_core_web_sm"],
                       capture_output=True)
        _nlp = spacy.load("en_core_web_sm")
        SPACY_AVAILABLE = True
except ImportError:
    _nlp = None
    SPACY_AVAILABLE = False

# ── Intent definitions ────────────────────────────────────────────────────────
# Each intent has: keywords (any match triggers), entities to extract, handler
INTENTS = {
    'status': {
        'patterns': ['status', 'system status', 'how is', 'health', 'online', 'running'],
        'description': 'System health and ML service status',
    },
    'threats': {
        'patterns': ['threat', 'threats', 'detection', 'detections', 'alert', 'alerts',
                     'how many', 'show threats', 'active threats', 'critical'],
        'description': 'Current threat count and severity breakdown',
    },
    'watchlist': {
        'patterns': ['watchlist', 'watch list', 'known person', 'suspect', 'person of interest'],
        'description': 'Watchlist size and recent matches',
    },
    'zones': {
        'patterns': ['zone', 'zones', 'restricted', 'perimeter', 'boundary'],
        'description': 'Restricted zone status',
    },
    'report': {
        'patterns': ['report', 'summary', 'brief', 'briefing', 'overview', 'analytics'],
        'description': 'Full threat intelligence report',
    },
    'alert': {
        'patterns': ['raise alert', 'manual alert', 'trigger alert', 'send alert'],
        'description': 'Trigger a manual alert',
    },
    'emergency': {
        'patterns': ['emergency', 'mayday', 'code red', 'lockdown', 'evacuate'],
        'description': 'Activate emergency protocol',
    },
    'help': {
        'patterns': ['help', 'commands', 'what can you do', 'options'],
        'description': 'List available commands',
    },
}


def _classify_intent(text: str) -> tuple[str, float]:
    """
    Classify intent from transcribed text.
    Returns (intent_name, confidence).
    Uses spaCy similarity if available, otherwise keyword matching.
    """
    text_lower = text.lower().strip()

    # Direct keyword matching with scoring
    scores: dict[str, float] = {}
    for intent, data in INTENTS.items():
        for pattern in data['patterns']:
            if pattern in text_lower:
                # Longer pattern match = higher confidence
                scores[intent] = max(scores.get(intent, 0), len(pattern) / len(text_lower))

    if scores:
        best = max(scores, key=lambda k: scores[k])
        return best, min(scores[best] * 2, 1.0)  # scale up

    # spaCy similarity fallback
    if SPACY_AVAILABLE and _nlp:
        doc = _nlp(text_lower)
        best_intent, best_score = 'help', 0.0
        for intent, data in INTENTS.items():
            for pattern in data['patterns']:
                pattern_doc = _nlp(pattern)
                if pattern_doc.vector_norm and doc.vector_norm:
                    sim = doc.similarity(pattern_doc)
                    if sim > best_score:
                        best_score = sim
                        best_intent = intent
        if best_score > 0.5:
            return best_intent, best_score

    return 'unknown', 0.0


def _extract_entities(text: str) -> dict:
    """Extract named entities — severity levels, time references, person names."""
    entities = {}
    text_lower = text.lower()

    # Severity
    for sev in ['critical', 'high', 'medium', 'low']:
        if sev in text_lower:
            entities['severity'] = sev
            break

    # Time references
    if 'today' in text_lower:
        entities['time'] = 'today'
    elif 'last hour' in text_lower:
        entities['time'] = 'last_hour'
    elif 'yesterday' in text_lower:
        entities['time'] = 'yesterday'

    # spaCy NER for person names
    if SPACY_AVAILABLE and _nlp:
        doc = _nlp(text)
        persons = [ent.text for ent in doc.ents if ent.label_ == 'PERSON']
        if persons:
            entities['persons'] = persons

    return entities


class VoiceAssistant:
    """
    Fully offline NSG voice assistant.
    Uses Whisper (already loaded) for STT, spaCy for NLP, pyttsx3 for TTS.
    """

    def __init__(self, api_base_url: str = "http://localhost:5000",
                 whisper_model=None):
        self.api_base = api_base_url
        self.whisper = whisper_model  # injected from app.py to avoid double-loading
        self.is_listening = False
        self._speaking = False  # pauses mic while TTS plays
        self.wake_word = "sentinel"
        self.last_command = ""
        self.command_count = 0
        self._thread: Optional[threading.Thread] = None
        self._audio_queue: queue.Queue = queue.Queue()

    # ── TTS ───────────────────────────────────────────────────────────────────

    def speak(self, text: str):
        print(f"[VOICE] {text}")
        if TTS_AVAILABLE:
            self._speaking = True
            t = threading.Thread(target=_speak_worker, args=(text,), daemon=True)
            t.start()
            t.join(timeout=10)  # wait max 10s for speech to finish
            time.sleep(0.3)     # brief pause after TTS before mic reopens
            self._speaking = False
        else:
            pass  # just printed above

    # ── Lifecycle ─────────────────────────────────────────────────────────────

    def start_listening(self, operator: str = 'Operator'):
        if self.is_listening:
            return
        if not AUDIO_AVAILABLE:
            raise RuntimeError("pyaudio not installed — run: pip install pyaudio")
        if not self.whisper:
            raise RuntimeError("Whisper model not injected")
        self.is_listening = True
        self._thread = threading.Thread(target=self._listen_loop, daemon=True)
        self._thread.start()
        now = datetime.now()
        hour = now.hour
        if hour < 12:
            greeting = "Good morning"
        elif hour < 17:
            greeting = "Good afternoon"
        else:
            greeting = "Good evening"
        self.speak(
            f"{greeting}, {operator}. "
            f"Sentinel surveillance system online. "
            f"Say Sentinel followed by your command. "
            f"Say Sentinel help for available commands."
        )

    def stop_listening(self):
        self.is_listening = False
        if self._thread:
            self._thread.join(timeout=3)
        self.speak("Sentinel going offline. Stay vigilant.")

    # ── Audio capture + Whisper STT ───────────────────────────────────────────

    def _listen_loop(self):
        """
        Silence-detection based recording.
        - Pauses mic while TTS is speaking (prevents feedback loop)
        - Plays a beep tone so user knows when to speak
        - Pre-filters with RMS before sending to Whisper (saves CPU)
        """
        import pyaudio
        import numpy as np

        pa = pyaudio.PyAudio()
        RATE              = 16000
        CHUNK             = 1024
        SILENCE_THRESHOLD = 700    # above background noise (~250 RMS on this mic)
        SILENCE_FRAMES    = 15     # ~1s of silence ends recording
        MAX_RECORD_FRAMES = 200    # max ~13s

        def play_beep(freq=880, duration_ms=120):
            """Short beep to signal ready-to-listen."""
            try:
                samples = int(RATE * duration_ms / 1000)
                buf = (np.sin(2 * np.pi * freq * np.arange(samples) / RATE) * 16000).astype(np.int16)
                out = pa.open(format=pyaudio.paInt16, channels=1, rate=RATE, output=True)
                out.write(buf.tobytes())
                out.stop_stream(); out.close()
            except Exception:
                pass

        stream = pa.open(format=pyaudio.paInt16, channels=1, rate=RATE,
                         input=True, frames_per_buffer=CHUNK)
        print("[VOICE] Microphone open — say 'Sentinel <command>'")

        while self.is_listening:
            try:
                # Don't listen while TTS is speaking
                if self._speaking:
                    time.sleep(0.1)
                    continue

                frames = []
                silent_count = 0
                recording = False
                pre_buffer = []  # keep last few frames before speech starts

                while self.is_listening and not self._speaking:
                    data = stream.read(CHUNK, exception_on_overflow=False)
                    audio_data = np.frombuffer(data, dtype=np.int16)
                    rms = int(np.sqrt(np.mean(audio_data.astype(np.float32) ** 2)))

                    if not recording:
                        pre_buffer.append(data)
                        if len(pre_buffer) > 5:
                            pre_buffer.pop(0)

                    if rms > SILENCE_THRESHOLD:
                        if not recording:
                            recording = True
                            frames.extend(pre_buffer)  # include pre-speech context
                        silent_count = 0
                        frames.append(data)
                    elif recording:
                        frames.append(data)
                        silent_count += 1
                        if silent_count >= SILENCE_FRAMES:
                            break

                    if len(frames) >= MAX_RECORD_FRAMES:
                        break

                if not frames or not recording:
                    continue

                # Quick RMS check — skip if too quiet overall (background noise)
                all_audio = np.frombuffer(b''.join(frames), dtype=np.int16)
                overall_rms = int(np.sqrt(np.mean(all_audio.astype(np.float32) ** 2)))
                if overall_rms < SILENCE_THRESHOLD * 0.6:
                    continue

                # Convert frames to float32 numpy — pass directly to Whisper (no FFmpeg needed)
                audio_np = np.frombuffer(b''.join(frames), dtype=np.int16).astype(np.float32) / 32768.0
                result = self.whisper.transcribe(audio_np, language='en',
                                                  fp16=False, verbose=False,
                                                  condition_on_previous_text=False)
                text = result.get('text', '').strip().lower()

                if not text or len(text) < 3:
                    continue

                print(f"[VOICE] Heard: '{text}'")

                if self.wake_word in text:
                    command = text.split(self.wake_word, 1)[-1].strip()
                    if command:
                        play_beep(freq=1200, duration_ms=80)  # higher beep = processing
                        self._process_command(command)
                    else:
                        play_beep()
                        self.speak("Yes? What is your command?")

            except Exception as e:
                print(f"[VOICE] Listen error: {e}")
                time.sleep(0.5)

        stream.stop_stream()
        stream.close()
        pa.terminate()

    # ── Intent processing ─────────────────────────────────────────────────────

    def _process_command(self, text: str):
        self.last_command = text
        self.command_count += 1
        print(f"[VOICE] Processing: '{text}'")

        intent, confidence = _classify_intent(text)
        entities = _extract_entities(text)

        print(f"[VOICE] Intent: {intent} (conf={confidence:.2f}) entities={entities}")

        # Low confidence — try Ollama for complex queries
        if confidence < 0.3 and self._ollama_available():
            self._handle_with_llm(text)
            return

        handlers = {
            'status':    self._handle_status,
            'threats':   self._handle_threats,
            'watchlist': self._handle_watchlist,
            'zones':     self._handle_zones,
            'report':    self._handle_report,
            'alert':     self._handle_alert,
            'emergency': self._handle_emergency,
            'help':      self._handle_help,
            'unknown':   lambda e: self.speak(
                f"Command not understood. Say 'Sentinel help' for available commands."
            ),
        }
        handlers.get(intent, handlers['unknown'])(entities)

    # ── Handlers ──────────────────────────────────────────────────────────────

    def _handle_status(self, entities: dict):
        try:
            r = requests.get(f"{self.api_base}/api/system/status",
                             timeout=5, cookies=self._get_cookies())
            if r.ok:
                d = r.json()
                self.speak(
                    f"System status: {d.get('totalThreats', 0)} total threats, "
                    f"{d.get('criticalThreats', 0)} critical. "
                    f"ML engine is {d.get('mlServiceStatus', 'unknown')}."
                )
                # Navigate to command center and show status card
                requests.post(f"{self.api_base}/api/voice/action",
                              json={"action": "navigate", "payload": {"path": "/command"}},
                              timeout=3)
            else:
                self.speak("Unable to retrieve system status.")
        except Exception:
            self.speak("System status unavailable.")

    def _handle_threats(self, entities: dict):
        try:
            r = requests.get(f"{self.api_base}/api/threats",
                             timeout=5, cookies=self._get_cookies())
            if r.ok:
                threats = r.json()
                active = [t for t in threats if not t.get('isInvestigated')]
                critical = [t for t in active if t.get('severity') == 'critical']
                high = [t for t in active if t.get('severity') == 'high']
                if entities.get('severity'):
                    filtered = [t for t in active if t.get('severity') == entities['severity']]
                    self.speak(f"{len(filtered)} {entities['severity']} severity threats active.")
                else:
                    self.speak(
                        f"{len(active)} active threats. "
                        f"{len(critical)} critical, {len(high)} high priority."
                    )
                # Navigate browser to threats page
                requests.post(f"{self.api_base}/api/voice/action",
                              json={"action": "navigate", "payload": {"path": "/threats"}},
                              timeout=3)
            else:
                self.speak("Unable to retrieve threat data.")
        except Exception:
            self.speak("Threat data unavailable.")

    def _handle_watchlist(self, entities: dict):
        try:
            r = requests.get(f"{self.api_base}/api/watchlist",
                             timeout=5, cookies=self._get_cookies())
            if r.ok:
                wl = r.json()
                active = [e for e in wl if e.get('isActive')]
                critical = [e for e in active if e.get('threatLevel') == 'critical']
                self.speak(
                    f"Watchlist has {len(wl)} entries, {len(active)} active. "
                    f"{len(critical)} marked critical threat level."
                )
                # Navigate to command center watchlist tab
                requests.post(f"{self.api_base}/api/voice/action",
                              json={"action": "navigate", "payload": {"path": "/command", "tab": "watchlist"}},
                              timeout=3)
            else:
                self.speak("Watchlist data unavailable.")
        except Exception:
            self.speak("Could not access watchlist.")

    def _handle_zones(self, entities: dict):
        try:
            r = requests.get(f"{self.api_base}/api/zones",
                             timeout=5, cookies=self._get_cookies())
            if r.ok:
                zones = r.json()
                active = [z for z in zones if z.get('isActive')]
                self.speak(
                    f"{len(active)} restricted zones active out of {len(zones)} configured."
                )
                requests.post(f"{self.api_base}/api/voice/action",
                              json={"action": "navigate", "payload": {"path": "/command", "tab": "zones"}},
                              timeout=3)
            else:
                self.speak("Zone data unavailable.")
        except Exception:
            self.speak("Could not access zone data.")

    def _handle_report(self, entities: dict):
        try:
            r = requests.get(f"{self.api_base}/api/analytics",
                             timeout=5, cookies=self._get_cookies())
            if r.ok:
                data = r.json()
                types = data.get('threatTypes', [])
                top = sorted(types, key=lambda x: x['count'], reverse=True)[:3]
                summary = ', '.join(f"{t['count']} {t['type']}" for t in top)
                self.speak(
                    f"Intelligence report: Top threat types are {summary}."
                )
                requests.post(f"{self.api_base}/api/voice/action",
                              json={"action": "navigate", "payload": {"path": "/analytics"}},
                              timeout=3)
            else:
                self.speak("Analytics unavailable.")
        except Exception:
            self.speak("Could not generate report.")

    def _handle_alert(self, entities: dict):
        self.speak("Raising manual alert. All units on standby.")
        try:
            requests.post(f"{self.api_base}/api/incidents",
                          json={"title": "Manual Voice Alert",
                                "description": f"Voice command triggered alert at {datetime.now().strftime('%H:%M:%S')} UTC",
                                "severity": "high", "createdBy": "voice-assistant"},
                          timeout=5, cookies=self._get_cookies())
            requests.post(f"{self.api_base}/api/voice/action",
                          json={"action": "alert", "payload": {"severity": "high",
                                "message": "Manual voice alert raised"}}, timeout=3)
        except Exception:
            pass

    def _handle_emergency(self, entities: dict):
        self.speak("EMERGENCY PROTOCOL ACTIVATED. All units respond immediately.")
        time.sleep(0.5)
        self.speak("Locking down restricted zones. Contact command now.")
        try:
            requests.post(f"{self.api_base}/api/incidents",
                          json={"title": "EMERGENCY — Voice Activated",
                                "description": f"Emergency protocol triggered via voice at {datetime.now().strftime('%H:%M:%S')} UTC",
                                "severity": "critical", "createdBy": "voice-assistant"},
                          timeout=5, cookies=self._get_cookies())
            # Broadcast emergency to ALL connected browser clients
            requests.post(f"{self.api_base}/api/voice/action",
                          json={"action": "emergency", "payload": {
                              "message": "EMERGENCY PROTOCOL ACTIVATED — Voice Command",
                              "timestamp": datetime.now().isoformat()
                          }}, timeout=3)
        except Exception:
            pass

    def _handle_help(self, entities: dict):
        self.speak("Available commands are:")
        time.sleep(0.3)
        self.speak("Sentinel status — system health overview.")
        time.sleep(0.3)
        self.speak("Sentinel threats — active threat count.")
        time.sleep(0.3)
        self.speak("Sentinel watchlist — watchlist summary.")
        time.sleep(0.3)
        self.speak("Sentinel report — analytics briefing.")
        time.sleep(0.3)
        self.speak("Sentinel alert — raise a manual alert.")
        time.sleep(0.3)
        self.speak("Sentinel emergency — activate emergency protocol.")

    # ── Ollama fallback for complex queries ───────────────────────────────────

    def _ollama_available(self) -> bool:
        try:
            r = requests.get("http://localhost:11434/api/tags", timeout=2)
            return r.status_code == 200
        except Exception:
            return False

    def _handle_with_llm(self, text: str):
        """Use llama3 to interpret complex/ambiguous commands."""
        try:
            # Get current system context
            status = {}
            try:
                r = requests.get(f"{self.api_base}/api/system/status", timeout=3,
                                 cookies=self._get_cookies())
                if r.ok:
                    status = r.json()
            except Exception:
                pass

            prompt = (
                f"You are an NSG surveillance system voice assistant. "
                f"Current system: {json.dumps(status)}. "
                f"The operator said: '{text}'. "
                f"Respond in 1-2 short sentences as a voice assistant would. "
                f"Be direct and factual."
            )
            r = requests.post("http://localhost:11434/api/generate",
                              json={"model": "llama3", "prompt": prompt,
                                    "stream": False,
                                    "options": {"temperature": 0.1, "num_predict": 80}},
                              timeout=15)
            if r.ok:
                response = r.json().get('response', '').strip()
                if response:
                    self.speak(response)
                    return
        except Exception as e:
            print(f"[VOICE] LLM fallback error: {e}")

        self.speak("Command not understood. Say Sentinel help for available commands.")

    def _get_cookies(self) -> dict:
        """Placeholder — in production pass the session cookie."""
        return {}

    def announce_threat(self, threat: dict):
        """Called by app.py when a high/critical threat is detected."""
        sev = threat.get('severity', 'unknown')
        ttype = threat.get('type', 'unknown')
        desc = threat.get('description', '')
        if sev in ('critical', 'high'):
            self.speak(f"Alert. {sev} level {ttype} detected. {desc[:60]}")
