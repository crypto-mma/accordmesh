#!/usr/bin/env python3
"""Record the live 5-origin AccordMesh flow with Chrome CDP screencast, timed to the narration beats."""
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
VW, VH = 2134, 1067          # 90% zoom equivalent; scaled to 1920x960 later
SLOTS = [17, 19, 25, 23, 18, 8]

frames = []                  # (epoch_ts, path)
active = {"name": "main"}
beat_log = []


def on_frame(name, session):
    def handler(ev):
        try:
            session.send("Page.screencastFrameAck", {"sessionId": ev["sessionId"]})
        except Exception:
            pass
        if active["name"] != name:
            return
        ts = ev["metadata"]["timestamp"]
        img = Image.open(io.BytesIO(base64.b64decode(ev["data"]))).convert("RGB")
        if img.size != (VW, VH):
            canvas = Image.new("RGB", (VW, VH), (15, 23, 42))
            img.thumbnail((VW - 120, VH - 120))
            canvas.paste(img, ((VW - img.width) // 2, (VH - img.height) // 2))
            img = canvas
        path = FRAMES / f"{len(frames):05d}.jpg"
        img.save(path, quality=92)
        frames.append((ts, str(path)))
    return handler


HL_JS = """([sel, ms]) => {
  const el = typeof sel === 'string' ? document.querySelector(sel) : sel;
  if (!el) return false;
  const prev = [el.style.outline, el.style.boxShadow, el.style.transition];
  el.style.transition = 'box-shadow .25s, outline .25s';
  el.style.outline = '4px solid #f59e0b';
  el.style.outlineOffset = '3px';
  el.style.boxShadow = '0 0 0 10px rgba(245,158,11,.25)';
  setTimeout(() => { el.style.outline = prev[0]; el.style.boxShadow = prev[1]; }, ms);
  return true;
}"""

HL_EL_JS = "(node) => (" + HL_JS + ")([node, 2500])"


def main():
    with sync_playwright() as p:
        browser = p.chromium.launch(channel="chrome", headless=True)
        ctx = browser.new_context(viewport={"width": VW, "height": VH})
        page = ctx.new_page()
        page.goto(HUB + "/", wait_until="networkidle")
        # Placeholder BYOK profile (Otari router/model) so §6.2 reflects an active BYOK setup; key stays in a password field.
        page.evaluate("""async () => {const { upsertByokProfile, saveTabByokSetup } = await import('./runtime/byok.js');
          const cfg={router:'https://api.otari.ai/api/v1',model:'alibaba/qwen3.8-flash',key:'otk_v1_demo_placeholder'};
          upsertByokProfile({id:'demo',name:'Mozilla Otari',...cfg}); saveTabByokSetup(cfg);}""")
        page.reload(wait_until="networkidle")
        page.wait_for_timeout(1200)

        def hl(sel, ms=2500):
            page.evaluate(HL_JS, [sel, ms])

        def scroll_to(y, ms=700):
            page.evaluate("([y]) => window.scrollTo({top: y, behavior: 'smooth'})", [y])
            page.wait_for_timeout(ms)

        def center(sel, ms=700):
            page.locator(sel).first.evaluate("el => el.scrollIntoView({behavior:'smooth', block:'center'})")
            page.wait_for_timeout(ms)

        def y_of(sel):
            return page.evaluate("([s]) => { const r = document.querySelector(s).getBoundingClientRect(); return r.top + window.scrollY; }", [sel])

        cdp = ctx.new_cdp_session(page)
        cdp.on("Page.screencastFrame", on_frame("main", cdp))
        cdp.send("Page.startScreencast", {"format": "jpeg", "quality": 92, "maxWidth": VW, "maxHeight": VH, "everyNthFrame": 1})
        page.wait_for_timeout(800)

        t_start = time.time()
        deadline = [t_start]

        def beat(i):
            # wait out remaining slot time of the previous beat, then log start
            if i > 0:
                remain = deadline[0] - time.time()
                if remain > 0:
                    page.wait_for_timeout(int(remain * 1000))
            now = time.time()
            beat_log.append(now)
            deadline[0] = now + SLOTS[i]

        # ---- Beat 0 (0:00) intro: top bar + 3 vendor rows
        beat(0)
        scroll_to(0, 400)
        page.wait_for_timeout(1500)
        hl(".topbar-badges", 3500); page.wait_for_timeout(4000)
        hl(".hero-strip h1, .hero-strip h2, .hero-strip", 3000); page.wait_for_timeout(3500)
        for sel in ["text=HarborHall Loft (Venue)", "text=HearthTable Kitchen (Catering)", "text=PulseStage AV (Production)"]:
            try:
                page.locator(sel).first.evaluate(HL_EL_JS)
            except Exception:
                pass
            page.wait_for_timeout(900)

        # ---- Beat 1 (0:17) private vault + egress guard + BYOK assistant
        beat(1)
        scroll_to(y_of("#vault-heading") - 90)
        hl("input[type=number], #max-budget, .field.private", 3000); page.wait_for_timeout(3000)
        hl(".field.private.wide", 2500); page.wait_for_timeout(2500)
        hl(".egress-box", 2500); page.wait_for_timeout(1500)
        page.click("#btn-test-egress-leak"); page.wait_for_timeout(300)
        hl("#egress-test-result", 3000); page.wait_for_timeout(3500)
        hl("#assistant", 4000); page.wait_for_timeout(2000)
        page.locator("summary", has_text="AI model settings").first.click()
        page.wait_for_timeout(500)
        center("text=Connect with Otari", 800)
        try:
            page.locator("button", has_text="Connect with Otari").first.evaluate("el => { el.style.outline='4px solid #f59e0b'; el.style.outlineOffset='3px'; setTimeout(()=>el.style.outline='',3500); }")
        except Exception:
            pass
        page.wait_for_timeout(2500)
        page.locator("summary", has_text="AI model settings").first.click()

        # ---- Beat 2 (0:36) consent cards x3 -> NANDA OK -> X-Ray
        beat(2)
        scroll_to(0, 600)
        hl("#btn-run-guided", 1200); page.wait_for_timeout(900)
        page.click("#btn-run-guided")
        for origin in ["https://accordmesh-venue.vercel.app", "https://accordmesh-catering.vercel.app", "https://accordmesh-av.vercel.app"]:
            card = page.locator(f'.consent-card[data-peer-origin="{origin}"]')
            card.wait_for(state="visible", timeout=20000)
            card.evaluate("el => el.scrollIntoView({behavior:'smooth', block:'center'})")
            page.wait_for_timeout(700)
            card.evaluate(HL_EL_JS)
            page.wait_for_timeout(2100)
            card.locator('button[data-consent-decision="allow"]').click()
            page.wait_for_timeout(400)
        page.wait_for_function("""() => { const items=[...document.querySelectorAll('#peer-status-list .peer-row')];
            return items.length===3 && items.every(el=>el.textContent.includes('NANDA ECDSA OK')); }""", timeout=25000)
        center("#peer-status-list", 700)
        hl("#peer-status-list", 3000); page.wait_for_timeout(3200)
        center("#xray-heading", 800)
        hl("#xray-log", 3500); page.wait_for_timeout(3000)

        # ---- Beat 3 (1:01) Pareto frontier + coupling + slider flip
        beat(3)
        scroll_to(y_of("#pareto-heading") - 80)
        hl("#pareto-card", 3500); page.wait_for_timeout(4000)
        hl("#coupling-insights", 3500); page.wait_for_timeout(4000)
        scroll_to(y_of("#w-flex") - 140, 800)
        hl("#w-flex", 4500)
        for v in range(25, 61, 3):
            page.locator("#w-flex").fill(str(v))
            page.locator("#w-flex").dispatch_event("input")
            page.wait_for_timeout(110)
        page.locator("#w-flex").fill("60"); page.locator("#w-flex").dispatch_event("input")
        page.wait_for_timeout(1800)
        scroll_to(y_of("#pareto-heading") - 80, 800)
        page.wait_for_timeout(1500)
        center("#selected-bundle-details", 800)
        hl("#selected-bundle-details", 3000); page.wait_for_timeout(2000)

        # ---- Beat 4 (1:24) rogue fail-closed, lock + receipt + tamper, vendor-origin hold window
        beat(4)
        scroll_to(0, 500)
        page.click("#btn-test-rogue")
        page.wait_for_function("() => document.querySelector('#xray-log')?.textContent.includes('BLOCKED BEFORE FETCH')", timeout=10000)
        center("#xray-log li", 700)
        page.locator("#xray-log li").first.evaluate(HL_EL_JS)
        page.wait_for_timeout(2300)
        center("#lock-heading", 600)
        page.click("#btn-lock-bundle")
        dialog = page.locator("dialog.confirm-dialog")
        dialog.wait_for(state="visible", timeout=5000)
        page.wait_for_timeout(1500)
        dialog.locator("button.btn-primary").click()
        page.wait_for_function("() => document.querySelector('#receipt-summary')?.textContent.includes('Sealed ECDSA P-256 Receipt')", timeout=10000)
        page.wait_for_timeout(600)
        page.click("#btn-tamper-receipt")
        page.wait_for_function("() => document.querySelector('#receipt-verify-status')?.textContent.includes('REJECTED')", timeout=10000)
        hl("#receipt-verify-status", 2500); page.wait_for_timeout(1800)
        page.click("#btn-hold-venue")
        open_btn = page.locator("#ns-msgs button", has_text="Open").last
        open_btn.wait_for(state="visible", timeout=10000)
        center("#ns-msgs", 300)
        with ctx.expect_page(timeout=15000) as pinfo:
            open_btn.click()
        popup = pinfo.value
        popup.wait_for_selector('input[name="name"]', timeout=15000)
        pcdp = ctx.new_cdp_session(popup)
        pcdp.on("Page.screencastFrame", on_frame("popup", pcdp))
        pcdp.send("Page.startScreencast", {"format": "jpeg", "quality": 92, "maxWidth": VW, "maxHeight": VH, "everyNthFrame": 1})
        active["name"] = "popup"
        popup.wait_for_timeout(500)
        popup.type('input[name="name"]', "Jordan Patel", delay=25)
        popup.type('input[name="email"]', "jordan@workshop.example", delay=15)
        popup.wait_for_timeout(500)
        popup.click('button[type="submit"]')
        active["name"] = "main"
        page.wait_for_function("() => document.querySelector('#xray-log')?.textContent.includes('VENDOR_HOLD')", timeout=15000)
        center("#xray-log", 500)

        # ---- Beat 5 (1:42) 7/7 spec drawer + MIT embed snippet
        beat(5)
        center("#spec-heading", 600)
        page.locator("#spec-heading").evaluate("el => el.scrollIntoView({behavior:'smooth', block:'start'})")
        page.wait_for_timeout(500)
        hl("#spec-checklist", 3000); page.wait_for_timeout(2500)
        page.locator("summary", has_text="Open-Source Community SDK").click()
        page.wait_for_timeout(300)
        center(".code-snippet", 500)
        hl(".code-snippet", 3000)
        remain = deadline[0] - time.time()
        if remain > 0:
            page.wait_for_timeout(int(remain * 1000))
        t_end = time.time()
        page.wait_for_timeout(300)
        cdp.send("Page.stopScreencast")
        specs = page.locator("#spec-checklist li").all_inner_texts()
        browser.close()

    beats = [round(b - t_start, 3) for b in beat_log]
    json.dump({"t_start": t_start, "t_end": t_end, "beat_starts": beats, "total": round(t_end - t_start, 3),
               "frames": frames, "specs": specs}, open(OUT / "record.json", "w"), indent=1)
    print("beats", beats, "total", round(t_end - t_start, 2), "frames", len(frames))
    print("\n".join(specs))


if __name__ == "__main__":
    main()
