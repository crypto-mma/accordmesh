# AccordMesh: Devpost submission text

> Paste each section into the matching Devpost field. Items in `<ANGLE BRACKETS>` are filled in by the entrant at submission.

**Project name:** AccordMesh

**Tagline (<= 60 chars):** The cheapest venue is not the cheapest event

**Try it:** https://accordmesh-hub.vercel.app/
**Agent network:** https://accordmesh-hub.vercel.app/accord_steward (JSON: https://accordmesh-hub.vercel.app/accord_steward.network.json)
**Code (MIT):** https://github.com/crypto-mma/accordmesh
**Video (< 2 min):** `<INSERT_FINAL_YOUTUBE_URL>` (1:52 cut with the entrant's own voice and English captions in `docs/media/accordmesh-final-1080p.en.srt`; the opening 8 s is a labelled AI-generated illustration via Veo 3.1; the facility deal and counter round ran live on the deterministic no-key path; the real-model run appears as screenshots from 2026-12-10).

> **Pre-submit gate (required by Devpost rules):** Devpost's overview requires the video to include **the entrant's own voice** explaining the project (not AI-generated). Record JD's voice-over on top of local master `accordmesh-final-1080p-nocaps.mp4` (using `docs/DEMO_SCRIPT_110S.md` and `docs/media/accordmesh-final-1080p.en.srt`), upload publicly to YouTube, and replace `<INSERT_FINAL_YOUTUBE_URL>` before submitting. Do not submit the caption-only cut without entrant narration.

### Submission media checklist
- **Project thumbnail (3:2, Devpost recommended):** `docs/media/thumbnail-1800x1200-3x2.png`
- **Architecture diagram (16:9):** `docs/media/architecture-1920x1080.png`
- **Tracked live screenshots:** `docs/screenshots/live-desktop-default-pareto.png`, `docs/screenshots/live-desktop-counter-offer.png`, `docs/screenshots/live-desktop-slider-flipped.png`, plus live LLM run captures `docs/evidence/live-llm-run/run1-02-consent-card.png` and `docs/evidence/live-llm-run/run1-03-answer.png`, `docs/evidence/live-llm-run/run3-02-facility-deal.png`, `docs/evidence/live-llm-run/run4-02-counter-round-agreed.png`, `docs/evidence/live-llm-run/run4-03-av-hold-window.png`, `docs/evidence/live-llm-run/run5-02-hold-messages-cards.png`, `docs/evidence/live-llm-run/run5-04-three-holds-verified.png`
- **Video masters (1:52, kept locally outside git):** `accordmesh-final-1080p-nocaps.mp4` (voice-over base) and `accordmesh-final-1080p.mp4` (captioned reference), matching tracked captions in `docs/media/accordmesh-final-1080p.en.srt`

---

## Inspiration

Plan a 40-person workshop with three small local businesses and you hit a hidden cost trap quickly. The cheapest room looks like an easy win until the caterer says "no kitchen? Then we bring a hotbox rig: $180 and 30 extra minutes to load in." Then the AV crew says "brick walls? You will need directional mics: $240." The cheap room can cost more than a better one. Each vendor's website is accurate, yet none of them can see the others.

`<OPTIONAL: ONE SENTENCE FROM YOUR OWN EXPERIENCE, ONLY IF TRUE>`

A marketplace could add those up, yet it charges a commission and inserts itself between the business and its customers. AccordMesh does the opposite: each business keeps its own website, and the planner's own browser adds up the interaction costs.

## What it does

AccordMesh is a planning workspace for events that span independent vendors. It runs across three demo businesses, each on its own HTTPS website and origin: a venue (HarborHall Loft), a caterer (HearthTable Kitchen), and an AV crew (PulseStage AV).

In the demo data (reproducible via `npm run bench`), the cheapest room (Timber Loft, $1,020, $200 less than the Atrium Main Hall's $1,220) produces a cheapest whole event that costs $220 more ($3,030 vs $2,810) and has a shorter free-cancellation window (3 vs 5 days) once the caterer's +$180 hotbox and AV crew's +$240 mic pack are added. AccordMesh states that catch in one sentence above the chart.

Then the vendors resolve it between themselves. HarborHall's server offers its prep room (2 warming cabinets, sink, 120 min early access) for $72, valid only if the caterer drops its hotbox. HearthTable's server fetches that offer directly from HarborHall's fixed origin, checks it against private equipment needs, and waives its $180 charge with a signed waiver naming the offer hash. HarborHall also offers acoustic drapes; PulseStage's server declines them against its own private standard and states why. Next comes one counter-offer round on what remains, where each counter includes a hash-chain proof of how close it sits to that vendor's sealed floor ("between $700 and $898" for Timber Loft). The floor itself is never sent.

The loft's cheapest event drops from $3,030 to $2,769 ($108 net from the facility deal and $153 from counters), now $41 less than the Atrium's $2,810. The page gives one answer: the Atrium combination stays recommended ($2,810, 5-day free cancellation), and it notes that the loft is $41 cheaper with only 3 days to cancel.

1. **You describe the event.** Date, guest count, diet, and access needs form a short public request (at most 140 characters). Your spending limit and private notes stay in your browser.
2. **AccordMesh asks each vendor's own agent.** Before any request leaves the page, a consent card names the vendor's origin and shows the exact text to be sent. Each vendor responds from its own site with its offers, published discounts, and coupling rules ("no kitchen adds +$180 hotbox", "echoey room adds +$240 mic pack").
3. **Deterministic code does the arithmetic.** All 27 combinations receive their knock-on surcharges. Combinations dominated on every objective are dropped, and the remaining frontier is ranked live by your sliders: total cost, cancellation flexibility, diet and access fit, and local/low-waste. The AI coordinates and explains; it never does the pricing math.
4. **Facility swap first, then one counter-offer round.** You inspect and allow the exact request. The venue's server offers a facility from private terms conditional on a named partner dropping its charge. The partner's server fetches that offer directly from the venue's server, checks private needs, and accepts or declines. Each vendor's bridge then passes one counter request for remaining surcharges to that vendor's own server, the only place its floor exists. Each server answers once per item above its floor, with an HMAC token bound to price, date, and room plus a hash-chain floor range proof. AccordMesh keeps only counters that lower its own computed price and pass proof verification, then re-ranks.
5. **You hold your pick and verify the proof.** Holding asks for confirmation and seals an ECDSA P-256 hash-chained receipt. Each vendor's hold opens on that vendor's own origin, where you enter your name and email so AccordMesh never sees them. The vendor's server accepts only its posted price or a counter it signed and returns a witness proving its floor is at or below that price. Anything else is refused. The floor is never returned.

With your own model connected (OpenRouter has free models; Otari or any OpenAI-compatible key also work), you describe the event in plain text and the 3-agent planner coordinates the vendor networks. With no key, **"Ask the 3 vendors (no AI key needed)"** and **"Negotiate with the vendors"** run the same live cross-origin calls on a fixed script (0 LLM calls) so judges can test the full mechanics without an account.

## Why this needs agents on the open web

- **No single website can answer the question.** The total depends on three independent businesses' terms interacting at once.
- **The input is messy while the arithmetic must be exact.** A request such as "40 people, vegan and halal, wheelchair access, flexible cancellation" suits an LLM for intent parsing and cross-site coordination, while deterministic code handles pricing and dominance filtering. This follows Cognizant AI Lab's deterministic-arbiter pattern and extends it from one buyer and one seller to a coalition of coupled vendors.
- **The deal depends on private facts held on separate servers.** Whether HarborHall's prep room is open and what it charges live only on HarborHall's server. Whether that room satisfies HearthTable's kitchen requirements lives only on HearthTable's server. Neither vendor alone has both facts, and the resulting conditional waiver removes a cost instead of splitting it.
- **Both sides keep private terms on their own origin.** The visitor's spending limit never leaves the browser. Each vendor's reserve floor never leaves its serverless desk: only salted SHA-256 commitments and hash-chain heads are published, counters are computed on the vendor's server, and the buyer verifies range proofs without ever learning the floor.
- **Honest boundary on what agents do.** No model sets a price. On the assistant path, `coalition_concierge` decides whether to attempt a facility swap before counters, relays short offer references within the 140-character consent card, and explains the outcome while each vendor's agent invokes its tools. Each vendor server applies deterministic rules over private terms.

## How we built it

- **Five independent HTTPS origins on Vercel:** the planner (`accordmesh-hub.vercel.app`), three vendor sites (`accordmesh-venue`, `accordmesh-catering`, `accordmesh-av`), and an unlisted rogue site (`accordmesh-rogue`) that the planner refuses to contact. All five bundle the unmodified official Open Agentic Web runtime (`cognizant-ai-labs/agentic-web@349b0905`) and pass `build_network.mjs --check` with 0 errors and 0 warnings.
- **Agent networks:** 3 planner agents (`coalition_concierge` delegating to `mandate_steward` and `negotiation_broker`) and 2 agents per vendor, kept concise so small open-weight models can run them.
- **Cross-site calls:** consent cards per origin, exact named networks, and hidden-iframe action bridges (public read-only quotes; write-window holds restricted to the planner's origin and confirmed in the vendor's own window).
- **Cryptographic trust between origins:** each vendor signs `/.well-known/agent-facts.json` covering its manifest and network; the planner verifies against keys pinned at build time (`sites/accordmesh/js/peer-key-pins.js`) and fails closed on any mismatch. Vendor floors live only in each vendor's Vercel project environment (`VENDOR_SEALED_SECRETS`, documented in `.env.example`).
- **Facility deal protocol (`packages/pareto-arbiter/src/facility-swap.js`):** venue desk issues HMAC-signed offers `contingentOn` a partner dropping a named surcharge; partner desk fetches the offer server-to-server from the fixed venue origin by hash, checks private needs, and returns a bound waiver or decline reason; hub accepts only when the hash links hold and savings beat fees.
- **Counter-offer protocol (`packages/pareto-arbiter/src/counter-offer.js`):** buyer plans one round from remaining surcharges; each vendor desk answers with an HMAC-bound counter above its floor plus a hash-chain range proof (`floor >= L` and `floor <= counter`), refusing to run if its server floor mismatches the published commitment or chains; on hold, the desk accepts only a posted price or signed counter and proves `floor <= agreedPrice`.
- **Spec §6 verification drawer:** displays each interoperability check with live evidence. **"Check the runtime's safety stops"** calls the official runtime's guards (`sites/accordmesh/js/spec-probes.js`) with a broken network, a cycle, an over-budget request, and the unlisted origin, printing each refusal verbatim. On the AI path, the consent hook blocks any model-written request containing private data or exceeding 140 characters before the card appears.
- **Verification suite (`npm run verify` and `npm run bench`):** 35 unit tests (20 package + 15 site, including consent-decline guards), official `check_partner.mjs` (7/7 live OK), deterministic benchmark (`n=200`, p50 < 0.1 ms in Node 22), and Chromium 5-origin E2E auditing **319 local / 316 live** cross-origin peer HTTP requests (0 `Authorization` headers, 0 cookies, 0 rogue requests, 0 requests before consent, 1 accepted and 1 declined facility offer, floor proof verification, 0B organizer PII returned to hub, 0px overflow at 390px mobile).

## Built for others to reuse (MIT)

- **`@accordmesh/pareto-arbiter`** (`packages/pareto-arbiter/`): zero-dependency ESM library for coupled multi-vendor constraints, 4-objective Pareto frontier, weighted Nash bargaining pick, reserve commitments, three-party facility swap, one-round counter-offers with hash-chain floor proofs, serverless vendor desk wrapper, 140-char egress guard, hash-chained ECDSA receipts, and pinned AgentFacts verification.
- **`<accord-pareto-card>`** (`packages/accord-pareto-card/`): two-line Shadow-DOM web component that renders the interactive trade-off plot on any site.
- **Public read-only bridge:** any open agentic site can call `evaluate_pareto_quotes` and `verify_coalition_receipt` on `https://accordmesh-hub.vercel.app/bridge/action-bridge.html` (`callerOrigins: ["*"]`).
- **Spec §6 probes (`sites/accordmesh/js/spec-probes.js`):** the four "stop with visible errors" checks written against the official runtime exports.

## Challenges we ran into

- **Static sites cannot keep secrets.** Our initial version computed vendor commitments in browser JS, exposing floors in public files. We moved sealing to the build step and gave each vendor one serverless desk (`api/negotiate.js`) holding its private terms.
- **Revealing floors at hold time leaked them.** An independent review showed that stateless desks plus free holds allowed anyone to extract floors, and duplicate claims could push counters onto the floor. We switched to hash-chain range proofs (`floor >= L` and `floor <= price`), merged duplicate claims, and capped concessions at a private margin share. When the same review pinned a floor by varying claims against a moving lower bound, we fixed `L` to a $100 grid line per item. The $100 band disclosure is documented plainly as a known trade-off.
- **Inline offers let a caller forge waivers.** An independent review bypassed partner checks by passing a forged offer inline. Partner desks now ignore inline offers and fetch the venue's offer server-to-server from the fixed venue origin.
- **Self-signed AgentFacts proved nothing.** Verifying a document with its own embedded key does not establish identity, so the planner pins each peer's key thumbprint at build time and fails closed.
- **Real free models behave differently from scripted tests.** We ran `nvidia/nemotron-3.5-super-vl:free` ($0 via OpenRouter OAuth PKCE, `docs/evidence/live-llm-run/`). On 2026-12-10, Run 1 logged 27 verified real model calls (`149,223` tokens, `1,709` trace events) across all 3 vendor consent cards. It surfaced two real bugs (over-long requests reported as visitor declines, and a vendor agent reading its catalog without calling `issue_sealed_quote`), both fixed and redeployed in `f859c8c`. Run 2 approved 3 fresh model-written requests (114, 102, 96 chars) before hitting OpenRouter's free daily quota (HTTP 429). On 2026-12-11, Run 3 (53 verified real calls, `293,200` tokens) got all 3 sealed quotes and the three-party facility deal on the AI path: HarborHall's agent offered its $72 prep room, HearthTable's server accepted with a waiver bound to the offer hash, and PulseStage's server declined the drapes. The model first paraphrased the forward messages without the hash, and the runtime's one-call-per-partner limit stopped its retry. It forwarded the prebuilt messages after one more visitor message. The counter cards were approved, then the free daily quota ran out. We moved the forwarding into the broker's instructions (the hub re-signed and redeployed) and ran Run 4 on 2026-12-12 (44 verified real calls, `270,633` tokens, $0, quotes from the keyless button to save the quota): the facility deal took one visitor message, HarborHall's server answered the counter round with $898 for Timber Loft ($122 off, with a floor proof) while HearthTable and PulseStage gave no counter, the model locked the $2,800 bundle, and PulseStage's agent placed a hold at $600 with its floor proof. The venue and catering holds did not go out on the AI path: a hold that carried a 64-character token did not fit the 140-character consent card. We fixed that the same day: holds now carry 16-character references that each vendor's server checks against the token it recomputes, the hub re-checks a hold a vendor agent placed, and the lock returns at once while the page asks the visitor to seal. A keyless live check on the redeployed sites placed all three token-carrying holds and verified all three floor proofs. Run 5 on 2026-12-13 (44 verified real calls, `254,860` tokens, $0) then ran the rest of the flow on the AI path: the facility deal, a counter round answered by all three vendor agents, a lock that returned in 22 ms inside a 17-second turn, and holds at all three vendors sent from the hub's own `holdMessages` (`HH-270121-1000` at $898 with the prep room, `HT-270121-2000` at $990 with the waiver, `PS-270121-3000` at $569). The hub re-checked each hold and its floor proof. The model still needed one extra visitor message to send the holds after the lock.

## What we learned

Agents earn their keep where work crosses independent websites. Inside one site, a standard form is usually faster and clearer. Across three businesses whose terms change each other's prices, browser-native agents plus a few hundred lines of deterministic arithmetic and hash-chain proofs solve a problem neither a single website nor a plain chatbot can handle.

## What's next

- Run the whole flow, quotes included, on the AI path in one session (a free model with no credits gets about 50 calls a day, so Runs 4 and 5 took their quotes from the keyless button), and have the model send the holds in the same message as the lock.
- Add a joint booking commit step so both halves of a facility deal lock atomically.
- Ground coupling rules in real local venues and caterers, and discover vendors through the Open Agentic Web directory and MIT NANDA index rather than a fixed list.

## Testing instructions for judges

**About 2 minutes, no login or API key needed (deterministic no-key mode):**
1. Open https://accordmesh-hub.vercel.app/ (optionally open DevTools -> Network). The four steps at the top fill in as you go.
2. Click **Ask the 3 vendors (no AI key needed)** and allow each of the three consent cards. Zero requests hit a vendor before you allow its card. Step 2 shows the catch: Timber Loft is the cheapest room ($1,020 vs $1,220), yet the caterer adds $180 and the AV crew adds $240, pushing its cheapest event to $3,030 ($220 more than Atrium's $2,810).
3. Click **Negotiate with the vendors**. Allow the facility card: HarborHall's server offers its $72 prep room, HearthTable's server verifies it server-to-server and waives its $180 hotbox, and PulseStage declines the drapes with a reason. Allow the counter card (which now asks only about the $240 mic pack): each vendor answers once, dropping Timber Loft to $2,769. Expand **"Each offer, and the proof that came with it"** to inspect the deal and floor proofs ($700 to $898).
4. Open **How it is verified** and click **Check the runtime's safety stops**: the official runtime refuses a broken network, a cycle, an over-budget request, and the unlisted rogue origin verbatim (0 requests to rogue).
5. In section 1, expand **"Exactly what the vendors will see"**: your $3,800 budget and private note are absent, and **"Try sending my budget anyway"** demonstrates the egress guard blocking 4 violations.
6. Select a **Timber Loft** card on the Pareto chart, click **Hold this combination**, and confirm to seal the ECDSA P-256 hash-chained receipt. Click **Check the receipt (and a tampered copy)** under **How it is verified** to see a 1-byte edit rejected. Click **Hold at HarborHall Loft**, then **Open** in the assistant panel, enter a test name and email on HarborHall's own origin, and observe that AccordMesh receives only a hold reference plus the verified floor proof.

**With your own model (real LLM agents):** open AI model settings in the assistant panel and choose **Connect with OpenRouter** (free models available), **Connect with Otari**, or any OpenAI-compatible key. Try *"40-person workshop on 2027-01-21, vegan and halal, wheelchair access, flexible cancellation. What is the best combination?"* or *"Can you charge my card automatically?"* (refused). Your key goes only to your selected provider.

## Built with

JavaScript (ES modules), Web Crypto, Web Components, Open Agentic Web runtime (Neuro SAN networks), Otari, OpenRouter, Vercel, Node.js test runner, Playwright.

## Otari (required if Otari is used)

- **Otari account email:** `<OTARI ACCOUNT EMAIL>`
- **Problem and suggestion:** `<ONE OR TWO SENTENCES FROM YOUR OWN EXPERIENCE>` (keep only if you personally experienced it)

## Significant updates during the submission period

AccordMesh was created from scratch during the submission period (`2026-11-11` to `2027-01-11`): initial commit `47dca15` on `2026-12-07`, with no prior AccordMesh codebase and no submission to any other hackathon. All five sites bundle the unmodified upstream runtime `cognizant-ai-labs/agentic-web@349b0905` verified byte-for-byte by `scripts/sync-runtime.mjs --check`.
