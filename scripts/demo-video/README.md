# Demo video pipeline (docs/DEMO_SCRIPT_110S.md)

```bash
python3 scripts/demo-video/tts.py        # narration per beat (macOS say)
python3 scripts/demo-video/record.py     # Chrome CDP screencast of the live vercel.app flow, timed to beats
python3 scripts/demo-video/render.py docs/media   # captions + voiceover -> docs/media/accordmesh-demo-1080p.mp4 (+ .srt)
```

Headless Chrome has no address bar, so the vendor write-window popup frames were labelled
with their origin (`https://accordmesh-venue.vercel.app`) in a post-processing step before rendering.
A placeholder BYOK profile (Otari router + model, dummy key kept in a password field) is set so
the §6.2 check reflects an active BYOK setup; the guided flow makes no LLM calls.
