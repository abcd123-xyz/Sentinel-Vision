import pyaudio
pa = pyaudio.PyAudio()
count = pa.get_device_count()
print(f"Found {count} audio devices:")
for i in range(count):
    info = pa.get_device_info_by_index(i)
    if info['maxInputChannels'] > 0:
        print(f"  [{i}] {info['name']} (inputs: {info['maxInputChannels']})")
pa.terminate()
print("Microphone check complete.")
