#!/usr/bin/env python3
"""
Real Chromium multi-origin E2E verification for AccordMesh (MVP Profile 0.3 §6 7-Point Interop).
Runs against the live 5-origin local cluster started by scripts/verify-all.mjs:
  - Caller:   http://localhost:4100
  - Venue:    http://127.0.0.1:4101
  - Catering: http://127.0.0.1:4102
  - AV:       http://127.0.0.1:4103
  - Rogue:    http://127.0.0.1:4104

Live mode (ACCORDMESH_E2E_LIVE=1) runs the same flow against the deployed HTTPS origins
(default https://accordmesh-{hub,venue,catering,av,rogue}.vercel.app, overridable via
ACCORDMESH_{CALLER,VENUE,CATERING,AV,ROGUE}_ORIGIN). Peer traffic is then audited from the
browser side (every request the Chromium context issues) instead of the local servers' logs.
"""

import time
import json
import os
import sys
from pathlib import Path
from playwright.sync_api import sync_playwright

LOG_DIR = Path(sys.argv[1]) if len(sys.argv) > 1 else Path(".logs/verify")
SCREENSHOT_DIR = Path("docs/screenshots")
PEER_KEYS = ["venue", "catering", "av", "rogue"]
LIVE = os.environ.get("ACCORDMESH_E2E_LIVE") == "1"
if LIVE:
    ORIGINS = {
        "caller": os.environ.get("ACCORDMESH_CALLER_ORIGIN", "https://accordmesh-hub.vercel.app"),
        "venue": os.environ.get("ACCORDMESH_VENUE_ORIGIN", "https://accordmesh-venue.vercel.app"),
        "catering": os.environ.get("ACCORDMESH_CATERING_ORIGIN", "https://accordmesh-catering.vercel.app"),
        "av": os.environ.get("ACCORDMESH_AV_ORIGIN", "https://accordmesh-av.vercel.app"),
        "rogue": os.environ.get("ACCORDMESH_ROGUE_ORIGIN", "https://accordmesh-rogue.vercel.app"),
    }
    SCREENSHOT_PREFIX = "live-"
else:
    ORIGINS = {
        "caller": "http://localhost:4100",
        "venue": "http://127.0.0.1:4101",
        "catering": "http://127.0.0.1:4102",
        "av": "http://127.0.0.1:4103",
        "rogue": "http://127.0.0.1:4104",
    }
    SCREENSHOT_PREFIX = ""
CALLER_URL = ORIGINS["caller"] + "/"

# Live mode: every request the browser context sends, recorded for the peer-traffic audit.
BROWSER_REQUESTS = []


def peer_logs(key):
    """Requests received by a peer origin: local server logs, or browser-side capture in live mode."""
    if not LIVE:
        return read_jsonl(LOG_DIR / f"{key}.jsonl")
    origin = ORIGINS[key]
    logs = []
    for req in BROWSER_REQUESTS:
        if req.url.startswith(origin + "/") or req.url == origin:
            headers = request_headers(req)
            logs.append({
                "url": req.url,
                "hasAuthorizationHeader": "authorization" in headers,
                "hasCookieHeader": "cookie" in headers,
            })
    return logs


HEADER_CACHE = {}


def request_headers(req):
    """Full request headers (cookies included), read once per request. A request from a page
    that has since closed (the vendor's hold window) can never deliver its extra header info,
    so it falls back to the headers known when it was sent."""
    key = id(req)
    if key in HEADER_CACHE:
        return HEADER_CACHE[key]
    try:
        closed = req.frame.page.is_closed()
    except Exception:
        closed = True
    if closed:
        headers = req.headers
    else:
        try:
            headers = req.all_headers()
        except Exception:
            headers = req.headers
    HEADER_CACHE[key] = headers
    return headers


def desk_calls(key, from_server=False):
    """Requests to a vendor's own negotiation desk (its serverless /api/negotiate). By default
    only the browser's calls; from_server=True gives other vendors' server-to-server checks
    (seen only in local runs)."""
    return [r for r in peer_logs(key)
            if (r.get("path") == "/api/negotiate" or str(r.get("url", "")).endswith("/api/negotiate"))
            and bool(r.get("fromServer")) == from_server]


def read_jsonl(path: Path):
    if not path.exists():
        return []
    lines = [line.strip() for line in path.read_text(encoding="utf-8").splitlines() if line.strip()]
    return [json.loads(line) for line in lines]


def assert_true(cond, message):
    if not cond:
        raise AssertionError(message)


def wait_until(page, expression, timeout=10000):
    """Poll a page predicate. Playwright's wait_for_function runs its predicate through eval,
    which the sites' Content-Security-Policy (script-src 'self') blocks; evaluate does not."""
    deadline = time.time() + timeout / 1000
    while True:
        if page.evaluate(expression):
            return
        if time.time() > deadline:
            raise AssertionError(f"Timed out after {timeout} ms waiting for: {expression.strip()[:120]}")
        page.wait_for_timeout(100)


def main():
    console_errors = []
    page_errors = []
    SCREENSHOT_DIR.mkdir(parents=True, exist_ok=True)

    with sync_playwright() as p:
        try:
            browser = p.chromium.launch(headless=True)
        except Exception:
            browser = p.chromium.launch(headless=True, channel="chrome")

        context = browser.new_context(viewport={"width": 1440, "height": 900})
        if LIVE:
            context.on("request", lambda req: BROWSER_REQUESTS.append(req))
        page = context.new_page()
        page.on("console", lambda msg: console_errors.append(msg.text) if msg.type == "error" else None)
        page.on("pageerror", lambda err: page_errors.append(str(err)))

        # 1a. Initial load WITHOUT a BYOK key -> §6.2 must honestly show PENDING while §6.3 shows PASS!
        page.goto(CALLER_URL, wait_until="networkidle")
        page.wait_for_selector("#agent-app", state="attached")
        page.evaluate("() => { const d = document.getElementById('assistant-details'); if (d) d.open = true; }")
        page.wait_for_selector("#agent-app", state="visible")
        page.wait_for_selector("#spec-checklist li", state="attached")
        initial_specs = page.locator("#spec-checklist li").all_text_contents()
        assert_true(initial_specs[1].startswith("NOT YET"), f"§6.2 should be NOT YET without a BYOK key, got: {initial_specs[1]}")
        assert_true(initial_specs[2].startswith("PASS"), f"§6.3 should be PASS after local actions register, got: {initial_specs[2]}")
        llm_badge = page.locator("#agent-app .ns-llmbadge").inner_text().strip()
        assert_true(llm_badge == "No key connected", f"Expected neutral no-key badge, got: {llm_badge}")
        net_resp = page.request.get(ORIGINS["caller"] + "/accord_steward")
        assert_true(net_resp.status == 200 and '"tools"' in net_resp.text(), f"Expected /accord_steward 200 JSON, got HTTP {net_resp.status}")
        print("[E2E] PASS: §6.2 honestly reports NOT YET without a BYOK key; neutral 'No key connected' badge shown; /accord_steward returns HTTP 200 JSON.")

        # 1b. Save a real-format BYOK profile (localStorage + localhost loopback cookie) via official runtime/byok.js and reload.
        page.evaluate(
            """async () => {
                const { upsertByokProfile, saveTabByokSetup } = await import('./runtime/byok.js');
                upsertByokProfile({
                    id: 'e2e-test',
                    name: 'Otari E2E Guard',
                    router: 'https://api.otari.ai/api/v1',
                    model: 'alibaba/qwen3.8-flash',
                    key: 'otk_v1_test_secret_never_leak'
                });
                saveTabByokSetup({
                    router: 'https://api.otari.ai/api/v1',
                    model: 'alibaba/qwen3.8-flash',
                    key: 'otk_v1_test_secret_never_leak'
                });
            }"""
        )
        page.reload(wait_until="networkidle")
        page.wait_for_selector("#egress-guard-badge", state="attached")
        reloaded_specs = page.locator("#spec-checklist li").all_text_contents()
        assert_true(reloaded_specs[1].startswith("PASS"), f"§6.2 should be PASS once BYOK key is configured, got: {reloaded_specs[1]}")

        # Assert Egress Guard is clean and default brief is complete (not clipped!)
        egress_text = page.locator("#egress-guard-badge").text_content()
        brief_text = page.locator("#egress-brief-preview").text_content().strip()
        assert_true("CLEAN" in egress_text and "0 bytes" in egress_text, f"Unexpected egress badge: {egress_text}")
        assert_true(len(brief_text) <= 130 and not brief_text.endswith("...") and not brief_text.endswith("…"), f"Public brief clipped or too long ({len(brief_text)}): {brief_text}")
        print(f"[E2E] PASS: Public brief clean & unclipped ({len(brief_text)}/140 chars): {brief_text}")

        # 2. Assert ZERO requests hit any peer origin before Consent Cards are approved!
        for key in PEER_KEYS:
            logs = peer_logs(key)
            assert_true(len(logs) == 0, f"Peer {key} received {len(logs)} requests BEFORE consent!")
        print("[E2E] PASS: 0 bytes / 0 requests sent to any peer origin prior to Consent Card approval.")

        # 3. Simulate a budget/PII leak attempt in Egress Guard
        page.evaluate("() => { document.querySelector('details.egress-box').open = true; }")
        page.click("#btn-test-egress-leak")
        leak_result = page.locator("#egress-test-result").text_content()
        assert_true("PRIVATE_BUDGET_LEAK" in leak_result and "PII_EMAIL" in leak_result, f"Egress leak check failed: {leak_result}")
        print(f"[E2E] PASS: Egress Guard caught simulated leak ({leak_result}).")

        # 4. Run Live 3-Origin Negotiation -> approve 3 real Consent Cards sequentially
        page.click("#btn-run-guided")
        expected_origins = [
            ORIGINS["venue"],
            ORIGINS["catering"],
            ORIGINS["av"],
        ]
        for idx, origin in enumerate(expected_origins, start=1):
            card = page.locator(f'.consent-card[data-peer-origin="{origin}"]')
            card.wait_for(state="visible", timeout=15000)
            card_text = card.inner_text()
            assert_true(origin in card_text, f"Consent Card #{idx} missing origin {origin}")
            assert_true("0B budget" in card_text and "0B notes" in card_text and "0B API key" in card_text, f"Consent Card #{idx} missing privacy summary: {card_text}")
            peer_key = PEER_KEYS[idx - 1]
            pre_logs = peer_logs(peer_key)
            assert_true(len(pre_logs) == 0, f"Peer {peer_key} contacted BEFORE Allow button was clicked!")
            card.locator('button[data-consent-decision="allow"]').click()
            print(f"[E2E] PASS: Consent Card #{idx} verified & approved for {origin} (0 prior requests).")

        # 5. Wait for all 3 peer badges to show NANDA ECDSA OK & Pareto frontier to render with ALL 3 VENUES
        wait_until(page, 
            """() => {
                const items = [...document.querySelectorAll('#peer-status-list .peer-row')];
                return items.length === 3 && items.every(el => el.textContent.includes('signer matches pinned key'));
            }""",
            timeout=20000,
        )
        frontier_info = page.evaluate(
            """() => {
                const card = document.querySelector('#pareto-card');
                const names = [...card.shadowRoot.querySelectorAll('.b-name')].map(el => el.textContent);
                const selected = card.shadowRoot.querySelector('.bundle-btn.selected')?.dataset.bundleId || '';
                const winner = card.result?.recommended?.bundleId || '';
                return { count: names.length, names, selected, winner };
            }"""
        )
        assert_true(frontier_info["count"] >= 3, f"Expected >=3 Pareto frontier cards, got {frontier_info['count']}")
        joined_names = " | ".join(frontier_info["names"])
        for venue_name in ["Atrium Main Hall", "Courtyard Studio"]:
            assert_true(venue_name in joined_names, f"Expected {venue_name} on the frontier")
        # The cheapest room loses once the other vendors' knock-on costs are added: every
        # Timber Loft combination is beaten on every count, so none is on the frontier.
        assert_true("Timber Loft" not in joined_names, f"Timber Loft should be dominated after coupling costs: {joined_names}")
        assert_true(
            frontier_info["winner"].startswith("atrium-main__"),
            f"Expected default Nash Winner on Atrium Main Hall, got {frontier_info['winner']}",
        )
        assert_true(frontier_info["selected"] == frontier_info["winner"], "Default selected bundle should track Nash Winner")
        page.evaluate("() => { const d = document.getElementById('pareto-explorer-details'); if (d) d.open = true; }")
        coupling_text = page.locator("#coupling-insights").inner_text()
        assert_true("Timber Loft is the cheapest room" in coupling_text and "$420" in coupling_text, f"Missing coupling insight: {coupling_text}")
        print(f"[E2E] PASS: Cheapest room (Timber Loft) correctly loses after +$420 knock-on costs; frontier ({frontier_info['count']} bundles), default Nash Winner = {frontier_info['winner']}.")

        # Capture Desktop Screenshot #1 (Default Pareto Frontier, Nash Winner = Atrium Main Hall $3,250)
        page.locator("#pareto-card").scroll_into_view_if_needed()
        page.screenshot(path=str(SCREENSHOT_DIR / f"{SCREENSHOT_PREFIX}desktop-default-pareto.png"), full_page=True)

        # 6. Drag Flexibility slider to 60 -> verify balanced normalized weights (26%/44%/19%/11%, NEVER 1%/99%!) AND live Nash Winner flip to Courtyard Studio ($3,550)!
        page.locator("#w-flex").fill("60")
        page.locator("#w-flex").dispatch_event("input")
        w_cost = int(page.locator("#w-cost-val").inner_text().replace("%", ""))
        w_flex = int(page.locator("#w-flex-val").inner_text().replace("%", ""))
        w_fit = int(page.locator("#w-fit-val").inner_text().replace("%", ""))
        w_eco = int(page.locator("#w-eco-val").inner_text().replace("%", ""))
        assert_true(22 <= w_cost <= 30 and 40 <= w_flex <= 48 and 15 <= w_fit <= 22 and 8 <= w_eco <= 14,
                    f"Weights not balanced after setting flex=60: cost={w_cost}%, flex={w_flex}%, fit={w_fit}%, eco={w_eco}%")

        after_flip = page.evaluate(
            """() => {
                const card = document.querySelector('#pareto-card');
                const selected = card.shadowRoot.querySelector('.bundle-btn.selected')?.dataset.bundleId || '';
                return { winner: card.result?.recommended?.bundleId || '', selected };
            }"""
        )
        assert_true(
            after_flip["winner"] == "courtyard-studio__harvest-bistro__clarity-pro",
            f"Flexibility=60 should flip Nash Winner to Courtyard Studio, got {after_flip['winner']}",
        )
        assert_true(
            after_flip["selected"] == "courtyard-studio__harvest-bistro__clarity-pro",
            f"Selected bundle should auto-follow flipped Nash Winner, got {after_flip['selected']}",
        )
        selected_details = page.locator("#selected-bundle-details").inner_text()
        assert_true("Courtyard Studio" in selected_details and "$3,550" in selected_details,
                    f"Selected bundle details did not update to Courtyard Studio $3,550: {selected_details}")
        print(f"[E2E] PASS: Flexibility=60 gave balanced weights ({w_cost}%/{w_flex}%/{w_fit}%/{w_eco}%) and flipped Nash Winner live -> Courtyard Studio ($3,550)!")

        # Capture Desktop Screenshot #2 (Post-Slider-Flip, Nash Winner = Courtyard Studio $3,550)
        page.screenshot(path=str(SCREENSHOT_DIR / f"{SCREENSHOT_PREFIX}desktop-slider-flipped.png"), full_page=True)

        # 6b. Negotiation: first a facility round (remove the knock-on cost itself), then one
        #     counter-offer round on what is left. Each card shows the exact request; nothing
        #     reaches a vendor desk before Allow; each vendor's own server decides.
        page.locator("#btn-counter-round").scroll_into_view_if_needed()
        page.click("#btn-counter-round")
        facility_card = page.locator('.consent-card[data-facility-consent="1"]')
        facility_card.wait_for(state="visible", timeout=10000)
        facility_text = facility_card.inner_text()
        assert_true("timber-loft" in facility_text and "0B budget" in facility_text and "NO_KITCHEN_HOTBOX" in facility_text,
                    f"Facility consent card does not show the exact request: {facility_text}")
        for key in ["venue", "catering", "av"]:
            assert_true(len(desk_calls(key)) == 0, f"{key} desk contacted before the facility card was allowed")
        facility_card.locator('button[data-consent-decision="allow"]').click()
        counter_card = page.locator('.consent-card[data-counter-consent="1"]')
        counter_card.wait_for(state="visible", timeout=20000)
        xray_mid = page.locator("#xray-log").text_content()
        assert_true("FACILITY_ACCEPTED" in xray_mid and "FACILITY_DECLINED" in xray_mid, "Expected one accepted and one declined facility offer")
        counter_text = counter_card.inner_text()
        assert_true("timber-loft" in counter_text and "0B budget" in counter_text, f"Counter consent card does not show the exact request: {counter_text}")
        assert_true("mic pack +$240" in counter_text and "hotbox" not in counter_text,
                    f"Counter card should ask only about the cost that is left: {counter_text}")
        counter_card.locator('button[data-consent-decision="allow"]').click()
        wait_until(page, 
            """() => document.querySelector('#agent-story [data-step="deal"]')?.classList.contains('done')""",
            timeout=20000,
        )
        counter_summary = page.locator("#counter-round-result").inner_text()
        assert_true("so the caterer drops its $180 charge" in counter_summary and "PulseStage AV declined:" in counter_summary
                    and "One counter-offer round on what was left" in counter_summary
                    and "Timber Loft's cheapest event: $3,030 → $" in counter_summary,
                    f"Unexpected negotiation summary: {counter_summary}")
        counter_items = page.locator("#counter-offer-list li").all_text_contents()
        assert_true(any(t.startswith("Deal:") for t in counter_items) and sum("→" in t for t in counter_items) >= 2,
                    f"Expected a deal and accepted counters, got {counter_items}")
        for key in ["venue", "catering", "av"]:
            assert_true(len(desk_calls(key)) == 2, f"{key} desk should see exactly two browser calls (facility step + counter), got {len(desk_calls(key))}")
        if not LIVE:
            assert_true(len(desk_calls("venue", from_server=True)) == 2,
                        "The caterer's and AV crew's servers should each fetch the venue's offer once")
        assert_true(page.locator("#btn-counter-round").is_disabled(), "Negotiate button must lock after one round")
        conclusion = page.locator("#agent-conclusion").inner_text()
        assert_true(conclusion.startswith("Recommended: "), f"Missing the single conclusion: {conclusion}")
        print(f"[E2E] PASS: Facility deal + one counter round across 3 vendor desks (2 browser calls each): {counter_summary} | {conclusion}")
        page.locator("#counter-round-result").scroll_into_view_if_needed()
        page.screenshot(path=str(SCREENSHOT_DIR / f"{SCREENSHOT_PREFIX}desktop-counter-offer.png"), full_page=True)

        # 7. Runtime safety stops: the official runtime must refuse an invalid network, a cycle,
        #    an over-budget request and the denied rogue origin, with its own error text.
        page.evaluate("() => { document.getElementById('verify-details').open = true; }")
        page.click("#btn-test-rogue")
        wait_until(page, 
            """() => (document.querySelector('#xray-log')?.textContent.match(/RUNTIME_REFUSED/g) || []).length >= 4""",
            timeout=10000,
        )
        xray_now = page.locator("#xray-log").text_content()
        for needle in ["composition cycle detected", "allowed_peers; refusing to contact it", "references missing tool", "third-party calls was reached"]:
            assert_true(needle in xray_now, f"Missing runtime refusal text '{needle}' in X-Ray")
        assert_true("PROBE_FAILED" not in xray_now, "A runtime safety probe was not refused")
        rogue_logs = peer_logs("rogue")
        assert_true(len(rogue_logs) == 0, f"Rogue origin received {len(rogue_logs)} requests (must be 0)")
        print("[E2E] PASS: Official runtime refused invalid network, cycle, over-budget request and denied rogue origin (0 rogue requests).")

        # 8b. Pick a Timber Loft bundle (the room the counters were for) so the hold uses a counter price.
        loft_id = page.evaluate("""() => {
            const card = document.getElementById('pareto-card');
            const root = card.shadowRoot || card;
            const btn = [...root.querySelectorAll('button.bundle-btn')].find((b) => b.dataset.bundleId.startsWith('timber-loft__'));
            if (!btn) return null;
            btn.click();
            return btn.dataset.bundleId;
        }""")
        assert_true(bool(loft_id), "No Timber Loft bundle on the frontier after the counter round")

        # 9. Lock Coalition Holds (irreversible confirmation dialog) -> Seal ECDSA Receipt -> 1-Byte Tamper Test
        page.click("#btn-lock-bundle")
        dialog = page.locator("dialog.confirm-dialog")
        dialog.wait_for(state="visible", timeout=5000)
        dialog.locator("button.btn-primary").click()
        wait_until(page, 
            """() => document.querySelector('#receipt-summary')?.textContent.includes('Sealed ECDSA P-256 Receipt')""",
            timeout=10000,
        )
        page.click("#btn-tamper-receipt")
        wait_until(page, 
            """() => document.querySelector('#receipt-verify-status')?.textContent.includes('REJECTED')""",
            timeout=10000,
        )
        verify_status = page.locator("#receipt-verify-status").text_content()
        assert_true("Original Receipt: VALID" in verify_status and "REJECTED" in verify_status, f"Unexpected tamper test output: {verify_status}")
        print(f"[E2E] PASS: ECDSA P-256 hash-chained receipt verified & 1-byte tamper rejected.")

        # 10. Open HarborHall's own-origin write-window popup, enter PII directly on vendor origin, confirm zero-PII holdRef return!
        page.click("#btn-hold-venue")
        open_btn = page.locator("#ns-msgs button", has_text="Open").last
        open_btn.wait_for(state="visible", timeout=10000)
        with context.expect_page(timeout=15000) as popup_info:
            open_btn.click()
        popup = popup_info.value
        popup.wait_for_selector('input[name="name"]', timeout=15000)
        assert_true(popup.url.startswith(ORIGINS["venue"] + "/"), f"Write window opened on unexpected origin: {popup.url}")
        popup.fill('input[name="name"]', "Jordan Patel")
        popup.fill('input[name="email"]', "jordan@workshop.example")
        popup.click('button[type="submit"]')
        wait_until(page, 
            """() => document.querySelector('#xray-log')?.textContent.includes('VENDOR_HOLD')""",
            timeout=15000,
        )
        xray_text = page.locator("#xray-log").text_content()
        assert_true("HH-" in xray_text, f"Missing HarborHall holdRef in X-Ray: {xray_text}")
        assert_true("jordan@workshop.example" not in xray_text and "Jordan Patel" not in xray_text, "PII leaked into AccordMesh X-Ray!")
        wait_until(page, 
            """() => document.querySelector('#xray-log')?.textContent.includes('FLOOR_PROVEN')""",
            timeout=10000,
        )
        reveal_items = page.locator("#floor-reveal-list li").all_inner_texts()
        assert_true(len(reveal_items) == 1 and "proved its floor is at most" in reveal_items[0] and "its counter-offer" in reveal_items[0] and "never sent" in reveal_items[0],
                    f"Floor proof not verified against the published chain: {reveal_items}")
        assert_true("FLOOR_PROOF_FAILED" not in page.locator("#xray-log").text_content(), "Floor proof failed")
        assert_true(len(desk_calls("venue")) == 3, "Venue desk should see exactly one facility call, one counter call and one award call")
        print(f"[E2E] PASS: Cross-origin vendor write-window confirmed hold on HarborHall's origin ({ORIGINS['venue']}), returned HH-* reference with 0B PII, and proved its floor is below the agreed price without sending it: {reveal_items[0]}")

        # 11. Spec drawer: 6 checks PASS from live evidence; §6.5 needs a real key and a runtime peer
        #     turn, so it must stay NOT YET here (step 12's header audit is the offline evidence).
        spec_items = page.locator("#spec-checklist li").all_text_contents()
        assert_true(len(spec_items) == 11, f"Expected 7 checks + 4 runtime probes, got {len(spec_items)}")
        for i, item in enumerate(spec_items[:7]):
            if i == 4:
                assert_true(item.startswith("NOT YET"), f"§6.5 must not claim PASS without a runtime peer turn: {item}")
            else:
                assert_true(item.startswith("PASS"), f"Spec §6 check not PASS: {item}")
        for item in spec_items[7:]:
            assert_true(item.startswith("Refused"), f"Runtime probe not refused: {item}")
        print("[E2E] PASS: Spec drawer shows 6/7 PASS from live evidence, §6.5 honestly NOT YET, 4/4 runtime refusals.")

        # 12. Audit ALL peer server logs for zero Authorization headers, zero Cookie leakage, and zero rogue traffic!
        total_peer_requests = 0
        for key in ["venue", "catering", "av"]:
            logs = peer_logs(key)
            assert_true(len(logs) > 0, f"Expected real cross-origin traffic to {key}, got 0")
            total_peer_requests += len(logs)
            for req in logs:
                assert_true(req["hasAuthorizationHeader"] is False, f"Authorization header leaked to {key}: {req}")
                assert_true(req["hasCookieHeader"] is False, f"Cookie header leaked to {key}: {req}")
        assert_true(len(peer_logs("rogue")) == 0, "Rogue peer received unexpected traffic!")
        print(f"[E2E] PASS: Audited {total_peer_requests} real cross-origin peer HTTP requests: 0 Authorization headers, 0 cookies, 0 rogue requests.")

        # 12b. Audit Drawer -> Live LLM Negotiation Proof loads the same-origin static file, 0px overflow.
        page.click("#auditToggleBtn")
        if not page.evaluate("() => Boolean(document.getElementById('llm-proof-details')?.open)"):
            page.click("#llm-proof-details > summary")
        wait_until(page, "() => document.getElementById('llm-proof-body')?.dataset.state === 'ready'", timeout=10000)
        proof_runs = page.locator(".am-proof-run").count()
        assert_true(proof_runs >= 1, "Live LLM proof rendered no runs")
        desk_overflow = page.evaluate("() => document.documentElement.scrollWidth - document.documentElement.clientWidth")
        assert_true(desk_overflow == 0, f"Desktop overflow with Audit Drawer + Live LLM proof open: {desk_overflow}px")
        print(f"[E2E] PASS: Audit Drawer Live LLM proof loaded same-origin ({proof_runs} runs), desktop overflow 0px.")

        # 13. Mobile 390px responsiveness check (no horizontal overflow), drawer and proof still open
        page.set_viewport_size({"width": 390, "height": 844})
        overflow = page.evaluate("() => document.documentElement.scrollWidth - document.documentElement.clientWidth")
        assert_true(overflow <= 4, f"Mobile 390px horizontal overflow detected: {overflow}px")
        print(f"[E2E] PASS: Mobile 390px viewport clean with Audit Drawer + Live LLM proof open (overflow={overflow}px).")

        # 14. Zero console / uncaught page errors
        assert_true(len(console_errors) == 0, f"Console errors detected: {console_errors}")
        assert_true(len(page_errors) == 0, f"Page errors detected: {page_errors}")
        print("[E2E] PASS: 0 browser console errors and 0 uncaught page errors.")

        # 15. Machine-readable audit summary for npm run bench (written only when every check passed).
        audit = {
            "mode": "live" if LIVE else "local",
            "command": "ACCORDMESH_E2E_LIVE=1 python3 scripts/e2e_multi_origin.py" if LIVE else "npm run verify",
            "origins": len(ORIGINS),
            "peerRequestsAudited": total_peer_requests,
            "authorizationHeaders": 0,
            "cookieHeaders": 0,
            "rogueRequests": 0,
            "requestsBeforeConsent": 0,
            "runtimeSafetyStops": 4,
            "egressLeakCodesBlocked": sorted(set(leak_result.split(": ", 1)[-1].split(", "))),
            "receiptOriginalValid": True,
            "receiptOneByteTamperRejected": True,
            "liveLlmProofRuns": proof_runs,
            "desktop1440OverflowPxWithAuditDrawer": desk_overflow,
            "mobile390OverflowPx": overflow,
            "consoleErrors": 0,
            "pageErrors": 0,
        }
        Path("docs/evidence").mkdir(parents=True, exist_ok=True)
        Path(f"docs/evidence/e2e-audit-{audit['mode']}.json").write_text(json.dumps(audit, indent=2) + "\n")
        print(f"[E2E] Wrote docs/evidence/e2e-audit-{audit['mode']}.json")

        browser.close()


if __name__ == "__main__":
    main()
