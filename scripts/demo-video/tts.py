#!/usr/bin/env python3
"""Generate per-beat TTS (macOS `say`, Samantha @185 wpm) and store durations in beats.json."""
import json, subprocess
from pathlib import Path
D = Path(__file__).parent
beats = json.load(open(D / "beats.json"))
for i, b in enumerate(beats):
    out = D / f"b{i}.aiff"
    subprocess.run(["say", "-v", "Samantha", "-r", "185", "-o", str(out), b["text"]], check=True)
    b["audio"] = round(float(subprocess.check_output(
        ["ffprobe", "-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", str(out)])), 3)
json.dump(beats, open(D / "beats.json", "w"), indent=1)
print([b["audio"] for b in beats])
