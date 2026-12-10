#!/usr/bin/env python3
"""Assemble screencast frames + caption bar + TTS voiceover into a 1080p MP4 and a 1280x720 thumbnail."""
import json, subprocess, sys
from pathlib import Path
from PIL import Image, ImageDraw, ImageFont

D = Path(__file__).parent
OUT_DIR = Path(sys.argv[1])
OUT_DIR.mkdir(parents=True, exist_ok=True)
rec = json.load(open(D / "record.json"))
beats = json.load(open(D / "beats.json"))
t0, t1 = rec["t_start"], rec["t_end"]
total = t1 - t0
starts = rec["beat_starts"] + [total]
AUDIO_LEAD = 0.4

# ---------- video frames concat list (relative to t0)
frames = sorted(rec["frames"])
first_idx = max([i for i, (ts, _) in enumerate(frames) if ts <= t0] or [0])
seq = [(max(ts - t0, 0.0), p) for ts, p in frames[first_idx:] if ts < t1]
seq[0] = (0.0, seq[0][1])
with open(D / "frames.txt", "w") as f:
    for i, (t, p) in enumerate(seq):
        nxt = seq[i + 1][0] if i + 1 < len(seq) else total
        f.write(f"file '{p}'\nduration {max(nxt - t, 0.001):.4f}\n")
    f.write(f"file '{seq[-1][1]}'\n")

# ---------- caption bar images
FONT = "/System/Library/Fonts/HelveticaNeue.ttc"
font = ImageFont.truetype(FONT, 40, index=1)   # bold
small = ImageFont.truetype(FONT, 24, index=0)
CAP_DIR = D / "caps"
CAP_DIR.mkdir(exist_ok=True)


def bar(text, idx):
    img = Image.new("RGB", (1920, 120), (15, 23, 42))
    dr = ImageDraw.Draw(img)
    dr.rectangle([0, 0, 1920, 4], fill=(37, 99, 235))
    w = dr.textlength(text, font=font)
    dr.text(((1920 - w) / 2, 26), text, font=font, fill=(255, 255, 255))
    tag = "AccordMesh · live on 5 independent *.vercel.app origins"
    dr.text((24, 84), tag, font=small, fill=(148, 163, 184))
    gh = "github.com/crypto-mma/accordmesh · MIT"
    dr.text((1920 - 24 - dr.textlength(gh, font=small), 84), gh, font=small, fill=(148, 163, 184))
    p = CAP_DIR / f"cap{idx:02d}.png"
    img.save(p)
    return str(p)


cap_seq = []
for i, b in enumerate(beats):
    s, e = starts[i], starts[i + 1]
    lines = b["caption"]
    if len(lines) == 1:
        cap_seq.append((s, e, bar(lines[0], i * 2)))
    else:
        mid = s + AUDIO_LEAD + b["audio"] * 0.5
        cap_seq.append((s, mid, bar(lines[0], i * 2)))
        cap_seq.append((mid, e, bar(lines[1], i * 2 + 1)))
with open(D / "caps.txt", "w") as f:
    for s, e, p in cap_seq:
        f.write(f"file '{p}'\nduration {e - s:.4f}\n")
    f.write(f"file '{cap_seq[-1][2]}'\n")

# ---------- voiceover mix
inputs, filt = [], []
for i, b in enumerate(beats):
    inputs += ["-i", str(D / f"b{i}.aiff")]
    ms = int((starts[i] + AUDIO_LEAD) * 1000)
    filt.append(f"[{i + 2}:a]aresample=48000,adelay={ms}|{ms}[a{i}]")
mix = "".join(f"[a{i}]" for i in range(len(beats)))
filt.append(f"{mix}amix=inputs={len(beats)}:normalize=0,apad,atrim=0:{total:.3f},loudnorm=I=-16:TP=-1.5[aout]")
filt.append("[0:v]scale=1920:960:flags=lanczos,fps=30,format=yuv420p[vtop]")
filt.append("[1:v]fps=30,format=yuv420p[vcap]")
filt.append("[vtop][vcap]vstack=inputs=2,trim=0:" + f"{total:.3f}" + ",setpts=PTS-STARTPTS[vout]")

mp4 = OUT_DIR / "accordmesh-demo-1080p.mp4"
cmd = ["ffmpeg", "-y", "-hide_banner", "-loglevel", "error",
       "-f", "concat", "-safe", "0", "-i", str(D / "frames.txt"),
       "-f", "concat", "-safe", "0", "-i", str(D / "caps.txt"),
       *inputs,
       "-filter_complex", ";".join(filt),
       "-map", "[vout]", "-map", "[aout]",
       "-c:v", "libx264", "-preset", "slow", "-crf", "20", "-pix_fmt", "yuv420p", "-movflags", "+faststart",
       "-c:a", "aac", "-b:a", "160k", "-ac", "2", "-t", f"{total:.3f}", str(mp4)]
subprocess.run(cmd, check=True)

# ---------- SRT sidecar (same captions)
def ts(x):
    h, r = divmod(x, 3600); m, s = divmod(r, 60)
    return f"{int(h):02d}:{int(m):02d}:{int(s):02d},{int(round((s - int(s)) * 1000)):03d}"
captions = []
for i, b in enumerate(beats):
    s, e = starts[i], starts[i + 1]
    if len(b["caption"]) == 1:
        captions.append((s, e, b["caption"][0]))
    else:
        mid = s + AUDIO_LEAD + b["audio"] * 0.5
        captions += [(s, mid, b["caption"][0]), (mid, e, b["caption"][1])]
with open(OUT_DIR / "accordmesh-demo-1080p.srt", "w") as f:
    for n, (s, e, t) in enumerate(captions, 1):
        f.write(f"{n}\n{ts(s)} --> {ts(e)}\n{t}\n\n")
print("wrote", mp4, "total", round(total, 3))
