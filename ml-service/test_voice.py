"""
Quick test to verify the full voice pipeline works:
1. Records 5 seconds of audio
2. Transcribes with Whisper
3. Prints what it heard
Run: python test_voice.py
"""
import pyaudio
import wave
import tempfile
import os
import numpy as np

print("Loading Whisper...")
import whisper
model = whisper.load_model("base")
print("Whisper loaded.")

RATE = 16000
CHUNK = 1024
RECORD_SECONDS = 5

pa = pyaudio.PyAudio()
print(f"\nRecording for {RECORD_SECONDS} seconds... SAY SOMETHING NOW")

stream = pa.open(format=pyaudio.paInt16, channels=1, rate=RATE,
                 input=True, frames_per_buffer=CHUNK)

frames = []
for i in range(int(RATE / CHUNK * RECORD_SECONDS)):
    data = stream.read(CHUNK, exception_on_overflow=False)
    frames.append(data)
    audio_data = np.frombuffer(data, dtype=np.int16)
    rms = int(np.sqrt(np.mean(audio_data.astype(np.float32) ** 2)))
    bar = '█' * min(rms // 100, 30)
    print(f"\rRMS: {rms:5d} {bar:<30}", end='', flush=True)

stream.stop_stream()
stream.close()
pa.terminate()
print("\nRecording done. Transcribing...")

with tempfile.NamedTemporaryFile(suffix='.wav', delete=False) as tmp:
    wf = wave.open(tmp.name, 'wb')
    wf.setnchannels(1)
    wf.setsampwidth(2)
    wf.setframerate(RATE)
    wf.writeframes(b''.join(frames))
    wf.close()
    wav_path = tmp.name

result = model.transcribe(wav_path, language='en', fp16=False, verbose=False)
os.remove(wav_path)

text = result.get('text', '').strip()
print(f"\nTranscribed: '{text}'")

if 'sentinel' in text.lower():
    print("✓ Wake word detected!")
    cmd = text.lower().split('sentinel', 1)[-1].strip()
    print(f"Command: '{cmd}'")
else:
    print("✗ Wake word 'sentinel' not found in transcription")
    print("  Try speaking louder or closer to the microphone")
