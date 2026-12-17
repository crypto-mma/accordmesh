# Demo video pipeline

> **Current published v4 demo video (1:49 / 109.1s, silent 1080p 30fps with burned-in English captions, zero AI voice):** <https://youtu.be/ZAzCwJYua3U> (live v4 Decision-first UI at `https://accordmesh-hub.vercel.app`, including mobile 390px and Audit Drawer Run 6 53/53).
> The scripts below are the earlier Run 5 screencast pipeline kept for reference.

```bash
python3 scripts/demo-video/record.py                 # Chrome CDP screencast of the live hub (keyless path), timed to scenes.json
python3 scripts/demo-video/render.py out/demo.mp4    # silent 1080p MP4 + out/demo.en.srt
```

`scenes.json` holds the timeline and the English subtitle cues. Live scenes are recorded on
https://accordmesh-hub.vercel.app with no AI key (the page's fixed-script buttons) and carry a
"LIVE" label. The AI-path scenes are screenshots from live LLM run 5
(`docs/evidence/live-llm-run/run5-*.png`) and carry a "RECORDED" label; the renderer zooms
into the part each scene is about. No model is called and no key is used while recording.

The hub's Content-Security-Policy blocks `eval`, so the recorder polls with `page.evaluate`
instead of Playwright's `wait_for_function`.
