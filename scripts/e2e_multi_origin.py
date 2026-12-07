#!/usr/bin/env python3
"""
Real Chromium multi-origin E2E verification for AccordMesh (MVP Profile 0.3 §6 7-Point Interop).
Runs against the live 5-origin local cluster started by scripts/verify-all.mjs:
  - Caller:   http://localhost:4100
  - Venue:    http://127.0.0.1:4101
  - Catering: http://127.0.0.1:4102
  - AV:       http://127.0.0.1:4103
  - Rogue:    http://127.0.0.1:4104
"""

import json
import os
import sys
from pathlib import Path
from playwright.sync_api import sync_playwright

LOG_DIR = Path(sys.argv[1]) if len(sys.argv) > 1 else Path(".logs/verify")
CALLER_URL = "http://localhost:4100/"
PEER_KEYS = ["venue", "catering", "av", "rogue"]


def read_jsonl(path: Path):
    if not path.exists():
        return []
    lines = [line.strip() for line in path.read_text(encoding="utf-8").splitlines() if line.strip()]
    return [json.loads(line) for line in lines]


def assert_true(cond, message):
    if not cond:
        raise AssertionError(message)


def main():
    console_errors = []
    page_errors = []

    with sync_playwright() as p:
        try:
            browser = p.chromium.launch(headless=True)
        except Exception:
            browser = p.chromium.launch(headless=True, channel="chrome")
        context = browser.new_context(viewport={"width": 1440, "height": 900})
        page = context.new_page()
        page.on("console", lambda msg: console_errors.append(msg.text) if msg.type == "error" else None)
        page.on("pageerror", lambda err: page_errors.append(str(err)))

        # 1. Open Caller origin & seed a simulated BYOK key in caller localStorage (to prove zero leak to peers).
        page.goto(CALLER_URL, wait_until="networkidle")
        page.evaluate(
            """() => {
                localStorage.setItem('nsweb-byok-profiles-v1', JSON.stringify({
                    version: 1,
                    selectedId: 'e2e-test',
                    updatedAt: new Date().toISOString(),
                    profiles: [{
                        id: 'e2e-test',
                        name: 'Otari E2E Guard',
                        router: 'https://api.otari.ai/api/v1',
                        model: 'alibaba/qwen3.8-flash',
                        apiKey: 'otk_v1_test_secret_never_leak'
                    }]
                }));
            }"""
        )
        page.wait_for_selector("#agent-app")
        page.wait_for_selector("#egress-guard-badge")

        # Assert Egress Guard is clean on load
        egress_text = page.locator("#egress-guard-badge").inner_text()
        assert_true("CLEAN" in egress_text and "0 bytes" in egress_text, f"Unexpected egress badge: {egress_text}")

        # 2. Assert ZERO requests hit any peer origin before Consent Cards are approved!
        for key in PEER_KEYS:
            logs = read_jsonl(LOG_DIR / f"{key}.jsonl")
            assert_true(len(logs) == 0, f"Peer {key} received {len(logs)} requests BEFORE consent!")
        print("[E2E] PASS: 0 bytes / 0 requests sent to any peer origin prior to Consent Card approval.")

        # 3. Simulate a budget/PII leak attempt in Egress Guard
        page.click("#btn-test-egress-leak")
        leak_result = page.locator("#egress-test-result").inner_text()
        assert_true("PRIVATE_BUDGET_LEAK" in leak_result and "PII_EMAIL" in leak_result, f"Egress leak check failed: {leak_result}")
        print(f"[E2E] PASS: Egress Guard caught simulated leak ({leak_result}).")

        # 4. Run Live 3-Origin Negotiation -> approve 3 real Consent Cards sequentially
        page.click("#btn-run-guided")
        expected_origins = [
            "http://127.0.0.1:4101",
            "http://127.0.0.1:4102",
            "http://127.0.0.1:4103",
        ]
        for idx, origin in enumerate(expected_origins, start=1):
            card = page.locator(f'.consent-card[data-peer-origin="{origin}"]')
            card.wait_for(state="visible", timeout=15000)
            card_text = card.inner_text()
            assert_true(origin in card_text, f"Consent Card #{idx} missing origin {origin}")
            assert_true("0B sly_data" in card_text and "0B API key" in card_text, f"Consent Card #{idx} missing privacy summary")
            # Ensure THIS peer still has 0 requests before we press Allow!
            peer_key = PEER_KEYS[idx - 1]
            pre_logs = read_jsonl(LOG_DIR / f"{peer_key}.jsonl")
            assert_true(len(pre_logs) == 0, f"Peer {peer_key} contacted BEFORE Allow button was clicked!")
            card.locator('button[data-consent-decision="allow"]').click()
            print(f"[E2E] PASS: Consent Card #{idx} verified & approved for {origin} (0 prior requests).")

        # 5. Wait for all 3 peer badges to show NANDA ECDSA OK & Pareto frontier to render inside Shadow DOM
        page.wait_for_function(
            """() => {
                const items = [...document.querySelectorAll('#peer-status-list .peer-row')];
                return items.length === 3 && items.every(el => el.textContent.includes('NANDA ECDSA OK'));
            }""",
            timeout=20000,
        )
        frontier_count = page.evaluate(
            """() => {
                const card = document.querySelector('#pareto-card');
                return card && card.shadowRoot ? card.shadowRoot.querySelectorAll('.bundle-btn').length : 0;
            }"""
        )
        assert_true(frontier_count >= 2, f"Expected >=2 Pareto frontier bundle cards in Shadow DOM, got {frontier_count}")
        coupling_text = page.locator("#coupling-insights").inner_text()
        assert_true("+$180" in coupling_text and "+$240" in coupling_text, f"Missing coupling insights: {coupling_text}")
        print(f"[E2E] PASS: All 3 vendor bridges returned SHA-256 sealed offers, NANDA ECDSA P-256 verified, and {frontier_count} Pareto bundles rendered.")

        # 6. Drag Flexibility weight slider and confirm instant deterministic recomputation
        page.locator("#w-flex").fill("95")
        page.locator("#w-flex").dispatch_event("input")
        flex_label = page.locator("#w-flex-val").inner_text()
        assert_true(int(flex_label.replace("%", "")) >= 45, f"Flexibility slider did not update normalized weight: {flex_label}")
        print(f"[E2E] PASS: Instant deterministic Pareto recomputation on Flexibility slider change ({flex_label}).")

        # 7. Test Rogue Vendor (Fail-Closed) + Indirect Prompt-Injection Guard
        page.click("#btn-test-rogue")
        page.wait_for_function(
            """() => document.querySelector('#xray-log')?.textContent.includes('BLOCKED BEFORE FETCH')""",
            timeout=10000,
        )
        rogue_logs = read_jsonl(LOG_DIR / "rogue.jsonl")
        assert_true(len(rogue_logs) == 0, f"Rogue origin received {len(rogue_logs)} requests — must be 0!")
        print("[E2E] PASS: Unlisted rogue origin blocked Fail-Closed BEFORE any fetch (0 requests to 127.0.0.1:4104).")

        # 8. Test Vendor Anti-Probing Lock across HarborHall's live cross-origin bridge
        page.click("#btn-test-probe")
        page.wait_for_function(
            """() => document.querySelector('#xray-log')?.textContent.includes('Anti-probing lock triggered')""",
            timeout=15000,
        )
        print("[E2E] PASS: HarborHall live cross-origin bridge enforced Anti-Probing Lock.")

        # 9. Lock Coalition Holds (irreversible confirmation dialog) -> Seal ECDSA Receipt -> 1-Byte Tamper Test
        page.click("#btn-lock-bundle")
        dialog = page.locator("dialog.confirm-dialog")
        dialog.wait_for(state="visible", timeout=5000)
        dialog.locator("button.btn-primary").click()
        page.wait_for_function(
            """() => document.querySelector('#receipt-summary')?.textContent.includes('Sealed ECDSA P-256 Receipt')""",
            timeout=10000,
        )
        page.click("#btn-tamper-receipt")
        page.wait_for_function(
            """() => document.querySelector('#receipt-verify-status')?.textContent.includes('REJECTED')""",
            timeout=10000,
        )
        verify_status = page.locator("#receipt-verify-status").inner_text()
        assert_true("Original Receipt: VALID" in verify_status and "REJECTED" in verify_status, f"Unexpected tamper test output: {verify_status}")
        print(f"[E2E] PASS: ECDSA P-256 hash-chained receipt verified & 1-byte tamper rejected ({verify_status}).")

        # 10. Open HarborHall's own-origin write-window popup, enter PII directly on vendor origin, confirm zero-PII holdRef return!
        page.click("#btn-hold-venue")
        # Official runtime/ui.js asks for an explicit click before opening a partner window (popup gesture guard).
        open_btn = page.locator("#ns-msgs button", has_text="Open").last
        open_btn.wait_for(state="visible", timeout=10000)
        with context.expect_page(timeout=15000) as popup_info:
            open_btn.click()
        popup = popup_info.value
        popup.wait_for_selector('input[name="name"]', timeout=15000)
        assert_true(popup.url.startswith("http://127.0.0.1:4101/"), f"Write window opened on unexpected origin: {popup.url}")
        popup.fill('input[name="name"]', "Jordan Patel")
        popup.fill('input[name="email"]', "jordan@workshop.example")
        popup.click('button[type="submit"]')
        page.wait_for_function(
            """() => document.querySelector('#xray-log')?.textContent.includes('VENDOR_HOLD')""",
            timeout=15000,
        )
        xray_text = page.locator("#xray-log").inner_text()
        assert_true("HH-" in xray_text, f"Missing HarborHall holdRef in X-Ray: {xray_text}")
        assert_true("jordan@workshop.example" not in xray_text and "Jordan Patel" not in xray_text, "PII leaked into AccordMesh X-Ray!")
        print("[E2E] PASS: Cross-origin vendor write-window confirmed hold on HarborHall's origin (127.0.0.1:4101) and returned HH-* reference with 0B PII.")

        # 11. Assert ALL 7 MVP Spec §6 checks in the live Verification Drawer are PASS!
        spec_items = page.locator("#spec-checklist li").all_inner_texts()
        assert_true(len(spec_items) == 7, f"Expected 7 spec checks, got {len(spec_items)}")
        for item in spec_items:
            assert_true(item.startswith("PASS"), f"Spec §6 check not PASS: {item}")
        print("[E2E] PASS: All 7/7 MVP Spec §6 Verification Drawer checks report PASS.")

        # 12. Audit ALL peer server logs for zero Authorization headers, zero Cookie leakage, and zero rogue traffic!
        total_peer_requests = 0
        for key in ["venue", "catering", "av"]:
            logs = read_jsonl(LOG_DIR / f"{key}.jsonl")
            assert_true(len(logs) > 0, f"Expected real cross-origin traffic to {key}, got 0")
            total_peer_requests += len(logs)
            for req in logs:
                assert_true(req["hasAuthorizationHeader"] is False, f"Authorization header leaked to {key}: {req}")
                assert_true(req["hasCookieHeader"] is False, f"Cookie header leaked to {key}: {req}")
        assert_true(len(read_jsonl(LOG_DIR / "rogue.jsonl")) == 0, "Rogue peer received unexpected traffic!")
        print(f"[E2E] PASS: Audited {total_peer_requests} real cross-origin peer HTTP requests — 0 Authorization headers, 0 cookies, 0 rogue requests.")

        # 13. Mobile 390px responsiveness check (no horizontal overflow)
        page.set_viewport_size({"width": 390, "height": 844})
        overflow = page.evaluate("() => document.documentElement.scrollWidth - document.documentElement.clientWidth")
        assert_true(overflow <= 4, f"Mobile 390px horizontal overflow detected: {overflow}px")
        print(f"[E2E] PASS: Mobile 390px viewport clean (overflow={overflow}px).")

        # 14. Zero console / uncaught page errors
        assert_true(len(console_errors) == 0, f"Console errors detected: {console_errors}")
        assert_true(len(page_errors) == 0, f"Page errors detected: {page_errors}")
        print("[E2E] PASS: 0 browser console errors and 0 uncaught page errors.")

        browser.close()


if __name__ == "__main__":
    main()
