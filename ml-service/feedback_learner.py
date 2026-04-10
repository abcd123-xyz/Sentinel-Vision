"""
Feedback-based learning system.
When operators mark threats as investigated (confirmed) or dismiss them (false positive),
this module records the feedback and adjusts per-class confidence thresholds over time.

This is NOT deep learning fine-tuning — it's adaptive threshold calibration,
which is practical, fast, and doesn't require a GPU or labelled dataset.

How it works:
- Every confirmed threat → lower the confidence threshold for that class (catch more)
- Every false positive dismissed → raise the threshold for that class (be more selective)
- Thresholds are persisted in SQLite and loaded on startup
- Over time the system self-calibrates to your specific environment
"""

import sqlite3
import os
import json
from datetime import datetime

FEEDBACK_DB = os.path.join(os.path.dirname(__file__), "feedback.db")

# Default confidence thresholds per class
# Weapon thresholds are intentionally LOW — better to flag and verify than miss
DEFAULT_THRESHOLDS = {
    'knife':      0.25,   # low — knives are hard to detect on webcam, verify with context
    'scissors':   0.30,
    'person':     0.40,
    'car':        0.45,
    'truck':      0.45,
    'bus':        0.45,
    'motorcycle': 0.45,
    'bicycle':    0.50,
    'backpack':   0.45,
    'handbag':    0.50,
    'suitcase':   0.45,
}

# How much to adjust threshold per feedback event
LEARNING_RATE = 0.02
MIN_THRESHOLD = 0.25
MAX_THRESHOLD = 0.90


def _init_db():
    conn = sqlite3.connect(FEEDBACK_DB)
    conn.execute("""
        CREATE TABLE IF NOT EXISTS feedback (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            class_name TEXT NOT NULL,
            threat_type TEXT NOT NULL,
            was_confirmed INTEGER NOT NULL,  -- 1=real threat, 0=false positive
            confidence_at_detection REAL NOT NULL,
            ollama_verified INTEGER DEFAULT 0,
            recorded_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
        )
    """)
    conn.execute("""
        CREATE TABLE IF NOT EXISTS thresholds (
            class_name TEXT PRIMARY KEY,
            threshold REAL NOT NULL,
            confirmed_count INTEGER DEFAULT 0,
            false_positive_count INTEGER DEFAULT 0,
            last_updated TIMESTAMP DEFAULT CURRENT_TIMESTAMP
        )
    """)
    # Seed defaults if empty
    for cls, thresh in DEFAULT_THRESHOLDS.items():
        conn.execute(
            "INSERT OR IGNORE INTO thresholds (class_name, threshold) VALUES (?, ?)",
            (cls, thresh)
        )
    conn.commit()
    conn.close()


_init_db()


def get_threshold(class_name: str) -> float:
    """Get current confidence threshold for a class."""
    conn = sqlite3.connect(FEEDBACK_DB)
    row = conn.execute(
        "SELECT threshold FROM thresholds WHERE class_name = ?", (class_name,)
    ).fetchone()
    conn.close()
    if row:
        return row[0]
    return DEFAULT_THRESHOLDS.get(class_name, 0.45)


def get_all_thresholds() -> dict:
    """Return all current thresholds as a dict."""
    conn = sqlite3.connect(FEEDBACK_DB)
    rows = conn.execute("SELECT class_name, threshold, confirmed_count, false_positive_count FROM thresholds").fetchall()
    conn.close()
    return {r[0]: {'threshold': r[1], 'confirmed': r[2], 'false_positives': r[3]} for r in rows}


def record_feedback(
    class_name: str,
    threat_type: str,
    was_confirmed: bool,
    confidence_at_detection: float,
    ollama_verified: bool = False
):
    """
    Record operator feedback and update threshold.
    
    was_confirmed=True  → operator confirmed it was a real threat
    was_confirmed=False → operator dismissed it as a false positive
    """
    conn = sqlite3.connect(FEEDBACK_DB)

    # Record the feedback event
    conn.execute(
        """INSERT INTO feedback (class_name, threat_type, was_confirmed, confidence_at_detection, ollama_verified)
           VALUES (?, ?, ?, ?, ?)""",
        (class_name, threat_type, int(was_confirmed), confidence_at_detection, int(ollama_verified))
    )

    # Get current threshold
    row = conn.execute(
        "SELECT threshold, confirmed_count, false_positive_count FROM thresholds WHERE class_name = ?",
        (class_name,)
    ).fetchone()

    if row:
        current = row[0]
        confirmed_count = row[1]
        fp_count = row[2]

        if was_confirmed:
            # Real threat confirmed — slightly lower threshold to catch similar cases
            new_threshold = max(MIN_THRESHOLD, current - LEARNING_RATE)
            confirmed_count += 1
        else:
            # False positive — raise threshold to be more selective
            new_threshold = min(MAX_THRESHOLD, current + LEARNING_RATE)
            fp_count += 1

        conn.execute(
            """UPDATE thresholds SET threshold=?, confirmed_count=?, false_positive_count=?, last_updated=CURRENT_TIMESTAMP
               WHERE class_name=?""",
            (round(new_threshold, 3), confirmed_count, fp_count, class_name)
        )
    else:
        # New class — insert with default
        default = DEFAULT_THRESHOLDS.get(class_name, 0.45)
        new_threshold = max(MIN_THRESHOLD, default - LEARNING_RATE) if was_confirmed \
                        else min(MAX_THRESHOLD, default + LEARNING_RATE)
        conn.execute(
            "INSERT INTO thresholds (class_name, threshold) VALUES (?, ?)",
            (class_name, round(new_threshold, 3))
        )

    conn.commit()
    conn.close()
    print(f"[LEARN] {class_name}: threshold updated (confirmed={was_confirmed})")


def get_feedback_stats() -> dict:
    """Return learning statistics for the health endpoint."""
    conn = sqlite3.connect(FEEDBACK_DB)
    total = conn.execute("SELECT COUNT(*) FROM feedback").fetchone()[0]
    confirmed = conn.execute("SELECT COUNT(*) FROM feedback WHERE was_confirmed=1").fetchone()[0]
    fp = conn.execute("SELECT COUNT(*) FROM feedback WHERE was_confirmed=0").fetchone()[0]
    thresholds = get_all_thresholds()
    conn.close()
    return {
        'total_feedback_events': total,
        'confirmed_threats': confirmed,
        'false_positives': fp,
        'accuracy_rate': round(confirmed / total, 3) if total > 0 else None,
        'current_thresholds': thresholds
    }
