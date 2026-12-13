#!/usr/bin/env python3
"""Record the live hub (keyless path) with a Chrome CDP screencast for the demo cut.

Writes frames/ and record.json (frame times plus the start of each live scene). render.py
places the run 5 evidence stills between the live scenes. No model is called.
"""
import base64, io, json, time
from pathlib import Path
from PIL import Image
from playwright.sync_api import sync_playwright

OUT = Path(__file__).parent
FRAMES = OUT / "frames"
FRAMES.mkdir(exist_ok=True)
for f in FRAMES.glob("*.jpg"):
    f.unlink()

HUB = "https://accordmesh-hub.vercel.app"
VW, VH = 1920, 1080          # output frame size
CSS_W, CSS_H, DPR = 1600, 900, 1.2   # 20% larger text than a 1920 px layout
SCENES = json.load(open(OUT / "scenes.json"))
LIVE = {s["id"]: s["end"] - s["start"] for s in SCENES["segments"] if s["kind"] == "live"}

frames = []
marks = {}

HL_JS = """([sel, ms]) => {
  const el = typeof sel === 'string' ? document.querySelector(sel) : sel;
  if (!el) return false;
  const prev = [el.style.outline, el.style.boxShadow];
  el.style.transition = 'box-shadow .25s, outline .25s';
  el.style.outline = '4px solid #f59e0b';
  el.style.outlineOffset = '3px';
  el.style.boxShadow = '0 0 0 10px rgba(245,158,11,.25)';
  setTimeout(() => { el.style.outline = prev[0]; el.style.boxShadow = prev[1]; }, ms);
  return true;
}"""


def main():
    with sync_playwright() as p:
        browser = p.chromium.launch(channel="chrome", headless=True)
        ctx = browser.new_context(viewport={"width": CSS_W, "height": CSS_H}, device_scale_factor=DPR)
        page = ctx.new_page()
        page.goto(HUB + "/", wait_until="networkidle")
        page.wait_for_timeout(1200)

        def wait(ms):
            page.wait_for_timeout(ms)

        def until(expr, timeout=20000):
            # The site's CSP blocks Playwright's eval-based wait_for_function; evaluate is fine.
            end = time.time() + timeout / 1000
            while not page.evaluate(expr):
                if time.time() > end:
                    raise TimeoutError(expr)
                wait(100)

        def hl(sel, ms=2500):
            page.evaluate(HL_JS, [sel, ms])

        def hl_loc(loc, ms=2500):
            loc.evaluate("(el, ms) => (" + HL_JS + ")([el, ms])", ms)

        def scroll_to(y, ms=900):
            page.evaluate("([y]) => window.scrollTo({top: y, behavior: 'smooth'})", [y])
            wait(ms)

        def center(sel, ms=900):
            page.locator(sel).first.evaluate("el => el.scrollIntoView({behavior:'smooth', block:'center'})")
            wait(ms)

        def y_of(sel):
            return page.evaluate("([s]) => { const r = document.querySelector(s).getBoundingClientRect(); return r.top + window.scrollY; }", [sel])

        def scene(name):
            marks[name] = time.time()

        def fill_to(name):
            remain = marks[name] + LIVE[name] - time.time()
            if remain > 0:
                wait(int(remain * 1000))

        cdp = ctx.new_cdp_session(page)

        def on_frame(ev):
            try:
                cdp.send("Page.screencastFrameAck", {"sessionId": ev["sessionId"]})
            except Exception:
                pass
            img = Image.open(io.BytesIO(base64.b64decode(ev["data"]))).convert("RGB")
            if img.size != (VW, VH):
                img = img.resize((VW, VH), Image.LANCZOS)
            path = FRAMES / f"{len(frames):05d}.jpg"
            img.save(path, quality=92)
            frames.append((ev["metadata"]["timestamp"], str(path)))

        cdp.on("Page.screencastFrame", on_frame)
        cdp.send("Page.startScreencast", {"format": "jpeg", "quality": 92, "maxWidth": VW, "maxHeight": VH, "everyNthFrame": 1})
        wait(600)

        # ---- ask: the first consent card is on screen within about a second.
        scene("ask")
        hl("#btn-run-guided", 900); wait(500)
        page.click("#btn-run-guided")
        for origin in ["https://accordmesh-venue.vercel.app", "https://accordmesh-catering.vercel.app", "https://accordmesh-av.vercel.app"]:
            card = page.locator(f'.consent-card[data-peer-origin="{origin}"]')
            card.wait_for(state="visible", timeout=20000)
            wait(900)
            hl_loc(card, 2000)
            wait(1700)
            allow = card.locator('button[data-consent-decision="allow"]')
            hl_loc(allow, 700); wait(500)
            allow.click()
        until("""() => [...document.querySelectorAll('#peer-status-list .peer-row')].length === 3
                 && [...document.querySelectorAll('#peer-status-list .peer-row')].every(el => el.textContent.includes('signer matches pinned key'))""")
        wait(600)
        hl("#agent-story", 3500); wait(4000)
        scroll_to(y_of("#coupling-insights") - 220, 1200)
        fill_to("ask")

        # ---- catch: the cheapest room loses; a slider changes the pick.
        scene("catch")
        hl("#coupling-insights", 3500); wait(3800)
        hl("#pareto-card", 2500); wait(2000)
        scroll_to(y_of("#w-flex") - 300, 900)
        hl("#w-flex", 4000)
        for v in range(25, 61, 3):
            page.locator("#w-flex").fill(str(v))
            page.locator("#w-flex").dispatch_event("input")
            wait(120)
        page.locator("#w-flex").fill("60"); page.locator("#w-flex").dispatch_event("input")
        wait(800)
        scroll_to(y_of("#pareto-card") - 260, 900)
        hl("#pareto-card", 2500)
        fill_to("catch")

        # ---- negotiate: facility deal, then one counter round.
        scene("negotiate")
        scroll_to(0, 900)
        hl("#btn-counter-round", 900); wait(600)
        page.click("#btn-counter-round")
        fcard = page.locator('.consent-card[data-facility-consent="1"]')
        fcard.wait_for(state="visible", timeout=10000)
        hl_loc(fcard, 3000); wait(3200)
        fcard.locator('button[data-consent-decision="allow"]').click()
        ccard = page.locator('.consent-card[data-counter-consent="1"]')
        ccard.wait_for(state="visible", timeout=20000)
        wait(400)
        hl_loc(ccard, 3000); wait(3200)
        ccard.locator('button[data-consent-decision="allow"]').click()
        until("""() => document.querySelector('#agent-story [data-step="deal"]')?.classList.contains('done')""")
        scroll_to(0, 500)
        hl("#agent-story", 3000); wait(3200)
        center("#counter-round-result", 1000)
        hl("#counter-round-result", 4000)
        fill_to("negotiate")
        marks["negotiate_end"] = time.time()

        # ---- receipt (after the recorded run 5 stills): seal, then catch a tampered copy.
        page.evaluate("""() => {
            const card = document.getElementById('pareto-card');
            const root = card.shadowRoot || card;
            const btn = [...root.querySelectorAll('button.bundle-btn')].find((b) => b.dataset.bundleId.startsWith('timber-loft__'));
            if (btn) btn.click();
        }""")
        page.evaluate("() => { document.getElementById('verify-details').open = true; }")
        center("#lock-heading", 300)
        wait(400)
        scene("receipt")
        hl("#btn-lock-bundle", 1000); wait(800)
        page.click("#btn-lock-bundle")
        dialog = page.locator("dialog.confirm-dialog")
        dialog.wait_for(state="visible", timeout=5000)
        wait(2600)
        dialog.locator("button.btn-primary").click()
        until("""() => document.querySelector('#receipt-summary')?.textContent.includes('Sealed ECDSA P-256 Receipt')""", 10000)
        center("#receipt-summary", 1000)
        hl("#receipt-summary", 2500); wait(2600)
        hl("#btn-tamper-receipt", 900); wait(700)
        page.click("#btn-tamper-receipt")
        until("""() => document.querySelector('#receipt-verify-status')?.textContent.includes('REJECTED')""", 10000)
        center("#receipt-verify-status", 700)
        hl("#receipt-verify-status", 5000)
        fill_to("receipt")
        t_end = time.time()
        wait(300)
        cdp.send("Page.stopScreencast")
        status = page.locator("#receipt-verify-status").inner_text()
        summary = page.locator("#counter-round-result").inner_text()
        browser.close()

    json.dump({"marks": marks, "t_end": t_end, "frames": frames, "verify_status": status, "counter_summary": summary},
              open(OUT / "record.json", "w"), indent=1)
    print({k: round(v - marks["ask"], 2) for k, v in marks.items()}, "end", round(t_end - marks["ask"], 2), "frames", len(frames))
    print(status)


if __name__ == "__main__":
    main()
