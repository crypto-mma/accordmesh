#!/usr/bin/env python3
"""Cut the live screencast (record.json) and the run 5 evidence stills into a silent 1080p MP4
plus an English .srt, following scenes.json.

Usage: python3 scripts/demo-video/render.py <out.mp4>
Live scenes carry a "LIVE" label, evidence stills a "RECORDED" label, so the two never mix.
"""
import json, shutil, subprocess, sys, textwrap
from pathlib import Path
from PIL import Image, ImageDraw, ImageFont

D = Path(__file__).parent
ROOT = D.parent.parent
OUT = Path(sys.argv[1])
OUT.parent.mkdir(parents=True, exist_ok=True)
W, H, FPS = 1920, 1080, 30
BG = (15, 23, 42)

scenes = json.load(open(D / "scenes.json"))
rec = json.load(open(D / "record.json"))
marks, frames = rec["marks"], sorted(rec["frames"])
work = D / "render-frames"
shutil.rmtree(work, ignore_errors=True)
work.mkdir()

FONT = "/System/Library/Fonts/HelveticaNeue.ttc"
bold = lambda n: ImageFont.truetype(FONT, n, index=1)
reg = lambda n: ImageFont.truetype(FONT, n, index=0)


def chip(text, fill):
    f = bold(22)
    tmp = ImageDraw.Draw(Image.new("RGB", (1, 1)))
    w = int(tmp.textlength(text, font=f)) + 36
    img = Image.new("RGBA", (w, 40), (0, 0, 0, 0))
    dr = ImageDraw.Draw(img)
    dr.rounded_rectangle([0, 0, w - 1, 39], radius=20, fill=fill)
    dr.text((18, 8), text, font=f, fill=(255, 255, 255))
    return img


LIVE_CHIP = chip("LIVE  ·  accordmesh-hub.vercel.app  ·  no AI key, fixed script", (220, 38, 38, 235))
REC_CHIP = chip("RECORDED  ·  live AI run 5 (free model, 44 real calls, $0)  ·  2026-12-13", (37, 99, 235, 235))

entries = []  # (path, duration)


def add(path, dur):
    entries.append((str(path), max(dur, 0.001)))


# ---------- live scenes: frames between two marks, fitted to the scene's slot
live_ids = [s["id"] for s in scenes["segments"] if s["kind"] == "live"]
ends = {"ask": "catch", "catch": "negotiate", "negotiate": "negotiate_end", "receipt": None}


def live(seg):
    a = marks[seg["id"]]
    b = marks[ends[seg["id"]]] if ends[seg["id"]] else rec["t_end"]
    slot = seg["end"] - seg["start"]
    scale = min(1.0, slot / (b - a))  # speed up only if the recording ran long
    idx = max([i for i, (ts, _) in enumerate(frames) if ts <= a] or [0])
    seq = [(max(ts - a, 0.0) * scale, p) for ts, p in frames[idx:] if ts < b]
    seq[0] = (0.0, seq[0][1])
    for i, (t, p) in enumerate(seq):
        nxt = seq[i + 1][0] if i + 1 < len(seq) else slot
        img = Image.open(p).convert("RGB")
        img.paste(LIVE_CHIP, ((W - LIVE_CHIP.width) // 2, 8), LIVE_CHIP)
        out = work / f"{seg['id']}-{i:05d}.jpg"
        img.save(out, quality=92)
        add(out, nxt - t)


# ---------- evidence stills: full view, then a slow zoom onto the region that matters
BOX = (60, 150, 1240, 1020)  # x0, y0, x1, y1 on the canvas


def fit(rect, aspect):
    x, y, w, h = rect
    if w / h > aspect:
        nh = w / aspect; y -= (nh - h) / 2; h = nh
    else:
        nw = h * aspect; x -= (nw - w) / 2; w = nw
    return [x, y, w, h]


def ease(u):
    return u * u * (3 - 2 * u)


def still(seg):
    src = Image.open(ROOT / seg["image"]).convert("RGB")
    bw, bh = BOX[2] - BOX[0], BOX[3] - BOX[1]
    aspect = bw / bh
    full = fit([0, 0, src.width, src.height], aspect)
    pad = 24
    cx, cy, cw, ch = seg["crop"]
    tight = fit([cx - pad, cy - pad, cw + 2 * pad, ch + 2 * pad], aspect)
    base = Image.new("RGB", (W, H), BG)
    dr = ImageDraw.Draw(base)
    base.paste(REC_CHIP, ((W - REC_CHIP.width) // 2, 8), REC_CHIP)
    y = 230
    for line in textwrap.wrap(seg["title"], 22, break_on_hyphens=False):
        dr.text((1300, y), line, font=bold(46), fill=(255, 255, 255)); y += 58
    y += 24
    for line in textwrap.wrap(seg["note"], 26):
        dr.text((1300, y), line, font=reg(38), fill=(203, 213, 225)); y += 52
    dr.text((1300, 940), "Screenshot from the run's evidence folder:", font=reg(24), fill=(148, 163, 184))
    dr.text((1300, 974), seg["image"].split("/")[-1], font=reg(24), fill=(148, 163, 184))
    n = int(round((seg["end"] - seg["start"]) * FPS))
    padded = Image.new("RGB", (src.width * 3, src.height * 3), (255, 255, 255))
    padded.paste(src, (src.width, src.height))
    for i in range(n):
        t = i / FPS
        u = ease(min(max((t - 1.2) / 2.2, 0.0), 1.0))
        x, yv, w, h = [full[k] + (tight[k] - full[k]) * u for k in range(4)]
        view = padded.crop((int(x + src.width), int(yv + src.height), int(x + w + src.width), int(yv + h + src.height))).resize((bw, bh), Image.LANCZOS)
        frame = base.copy()
        frame.paste(view, (BOX[0], BOX[1]))
        ImageDraw.Draw(frame).rectangle([BOX[0] - 2, BOX[1] - 2, BOX[2] + 1, BOX[3] + 1], outline=(37, 99, 235), width=3)
        out = work / f"{seg['id']}-{i:05d}.jpg"
        frame.save(out, quality=92)
        add(out, 1 / FPS)


def end_card(seg):
    img = Image.new("RGB", (W, H), BG)
    dr = ImageDraw.Draw(img)
    def centered(text, y, font, fill):
        dr.text(((W - dr.textlength(text, font=font)) / 2, y), text, font=font, fill=fill)
    centered("AccordMesh", 330, bold(110), (255, 255, 255))
    centered("accordmesh-hub.vercel.app", 490, bold(52), (147, 197, 253))
    centered("Five independent websites  ·  consent before contact  ·  signed receipts", 600, reg(36), (203, 213, 225))
    centered("github.com/crypto-mma/accordmesh  ·  MIT", 700, reg(32), (148, 163, 184))
    out = work / "end.jpg"
    img.save(out, quality=92)
    add(out, seg["end"] - seg["start"])


for seg in scenes["segments"]:
    {"live": live, "still": still, "card": end_card}[seg["kind"]](seg)

total = scenes["segments"][-1]["end"]
with open(work / "list.txt", "w") as f:
    for p, d in entries:
        f.write(f"file '{p}'\nduration {d:.4f}\n")
    f.write(f"file '{entries[-1][0]}'\n")
subprocess.run(["ffmpeg", "-y", "-hide_banner", "-loglevel", "error", "-f", "concat", "-safe", "0", "-i", str(work / "list.txt"),
                "-vf", f"fps={FPS},format=yuv420p", "-c:v", "libx264", "-preset", "slow", "-crf", "18",
                "-movflags", "+faststart", "-an", "-t", f"{total:.3f}", str(OUT)], check=True)


def ts(x):
    h, r = divmod(x, 3600); m, s = divmod(r, 60)
    return f"{int(h):02d}:{int(m):02d}:{int(s):02d},{int(round((s - int(s)) * 1000)):03d}"


srt = OUT.with_suffix(".en.srt")
with open(srt, "w") as f:
    for n, (s, e, text) in enumerate(scenes["cues"], 1):
        f.write(f"{n}\n{ts(s)} --> {ts(e)}\n" + "\n".join(textwrap.wrap(text, 64)) + "\n\n")
shutil.rmtree(work)
print("wrote", OUT, "and", srt, "total", total)
