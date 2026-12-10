# AccordMesh — Devpost submission text

> Paste each section into the matching Devpost field. Items in `<ANGLE BRACKETS>` are filled in by the entrant at submission.

**Project name:** AccordMesh

**Tagline (≤ 60 chars):** The cheapest venue isn't the cheapest event

**Try it:** https://accordmesh-hub.vercel.app/
**Agent network:** https://accordmesh-hub.vercel.app/accord_steward (JSON: https://accordmesh-hub.vercel.app/accord_steward.network.json)
**Code (MIT):** https://github.com/f-lab-jd/accordmesh
**Video (< 2 min):** `<INSERT_FINAL_YOUTUBE_URL>` — 1:52, the entrant's own voice, English captions (`docs/media/accordmesh-final-1080p.en.srt`); the opening 8 s is an AI-generated illustration (Veo 3.1, labelled); the agreement shown ran on the no-key path; the real-model run is shown as screenshots from 10 Dec 2026.

> **Pre-submit gate (required by Devpost rules):** Devpost's overview requires the video to include **the entrant's own voice** explaining the project (not AI-generated). Record JD's voice-over on top of `accordmesh-final-1080p-nocaps.mp4` (using `docs/DEMO_SCRIPT_110S.md` / `docs/media/accordmesh-final-1080p.en.srt`), upload publicly to YouTube, and replace `<INSERT_FINAL_YOUTUBE_URL>` before submitting. Do not submit the caption-only cut (`accordmesh-final-1080p.mp4`) without entrant narration.

### Submission media checklist
- **Project thumbnail (3:2, Devpost recommended):** `thumbnail-1800x1200-3x2.png` (`docs/media/thumbnail-1800x1200-3x2.png`)
- **Architecture diagram (16:9):** `architecture-1920x1080.png` (`docs/media/architecture-1920x1080.png`)
- **Screenshots:** `frames/07-catch.png`, `frames/10-answer.png`, `frames/12-counter-proof.png`, plus `architecture-1920x1080.png` (and live captures in `docs/screenshots/`)
- **Video masters (1:52):** `accordmesh-final-1080p-nocaps.mp4` (voice-over base) / `accordmesh-final-1080p.mp4` (captioned reference) + `docs/media/accordmesh-final-1080p.en.srt`

---

## Inspiration

Plan a 40-person workshop with three small local businesses and you hit this quickly. The cheapest room looks like an easy win, until the caterer says "no kitchen? Then we bring a hotbox rig: $180 and half an hour more to load in." Then the AV crew says "brick walls? You'll want directional mics: $240." The cheap room can end up costing more than a better one. Each vendor's website is accurate. None of them can see the others.

`<OPTIONAL: ONE SENTENCE FROM YOUR OWN EXPERIENCE, ONLY IF TRUE>`

A marketplace could add this up, but it charges a commission and becomes the middleman between the business and its customers. We wanted the opposite: each business keeps its own website, and the planner's own browser does the adding up.

## What it does

AccordMesh is a planning workspace for events that need several independent vendors. It works with three demo businesses, each on its own website and origin: a venue (HarborHall Loft), a caterer (HearthTable Kitchen) and an AV crew (PulseStage AV).

In the demo data, the cheapest room (Timber Loft, $200 less than the Atrium Main Hall) produces an event that costs $220 more ($3,030 vs $2,810) and has a shorter free-cancellation window, once the caterer's and AV crew's knock-on costs are added. AccordMesh says so in one sentence above the chart.

Then the vendors fix it between themselves. HarborHall's own server offers its prep room (warming cabinets, sink, early access) for $72, valid only if the caterer drops its hotbox. HearthTable's own server fetches that offer straight from HarborHall's server, checks it against its private equipment needs, and drops its $180 charge with a waiver that names the exact offer. HarborHall also offers acoustic drapes; PulseStage's server declines them by its own private standard, and says why. Then one counter-offer round on what is left, each counter with a proof of how close it is to that vendor's sealed floor ("between $700 and $898"); the floor itself is never sent.

The loft's event drops from $3,030 to $2,769, now $41 less than the Atrium. The page gives one answer: the Atrium combination stays recommended ($2,810, 5-day free cancellation), and it says the loft is $41 cheaper but allows only 3 days to cancel.

1. **You describe the event.** Date, guests, diet and access needs go into a short public request. Your spending limit and private notes stay in your browser.
2. **It asks each vendor's own agent.** Before any request leaves the page, a consent card names the vendor's site and shows exactly what will be sent. Each vendor answers from its own site with its offers, its published discounts and its *coupling rules*: what it needs from the other vendors ("no kitchen → +$180 hotbox", "echoey room → +$240 mic pack").
3. **Code does the maths.** All 27 combinations get the knock-on costs applied. Combinations that another beats on every count are dropped, and the rest are ranked by your sliders: total cost, how late you can cancel, diet and access fit, and local/low-waste. The AI coordinates and explains; it never does the arithmetic.
4. **The vendors remove the cost, then one counter-offer round.** You see the exact request and allow it. The venue's own server offers a facility from terms only it holds, conditional on a named partner dropping its charge; the partner's server fetches that offer from the venue's server, checks it against its own private needs, and agrees or declines. Then each vendor's bridge passes one counter request, for the costs that remain, to that vendor's own server, the only place its floor exists. The server answers once per item, above the floor, with a token bound to that price and a range proof of the floor. AccordMesh keeps only counters that lower the price it computed itself from the vendor's public quote and whose proof checks out, and re-ranks.
5. **You hold your pick, and check the proof.** Holding asks for your confirmation and records a signed receipt. Each vendor's hold opens on that vendor's own site, where you type your name and email, so AccordMesh never sees them. The vendor's server accepts only its posted price or a counter it signed, and returns a proof that its floor is at or below that price; AccordMesh checks it against the chain from the original quote. Anything else is refused. The floor is never returned.

With your own model connected (OpenRouter has free models; Otari or any OpenAI-compatible key also work), you just type the event in plain words. The 3-agent planner turns it into constraints, asks the vendors, and walks you through the trade-offs. With no key, **"Ask the 3 vendors"** and **"Negotiate with the vendors"** make the same real cross-site calls on a fixed script, so you can see the mechanics without an account.

## Why this needs agents on the open web

- **No single website can answer the question.** The answer depends on three businesses' rules at once.
- **The question is messy; the answer must be exact.** "40 people, a few vegans, one wheelchair user, and I might need to cancel late" is easy for a language model to understand and easy for it to get wrong in arithmetic. So the agents handle the conversation and the cross-site coordination, and deterministic code handles the money. This follows the deterministic-arbiter approach Cognizant AI Lab has described. AccordMesh extends it from one buyer and one seller to a coalition of sellers whose terms depend on each other.
- **The deal needs private facts from two independent businesses.** Whether the venue's prep room is free that day and what it charges live only on the venue's server; whether that room is enough for the menu lives only on the caterer's. Neither vendor alone, and no single page, has both. The result is a two-sided conditional agreement that no discount can express: it removes a cost instead of splitting it.
- **Both sides keep something private, and each side's logic runs on its own origin.** The planner's limit never leaves the browser. A vendor's lowest acceptable price never leaves the vendor's server: only a salted hash and two hash-chain heads are published, the counter is computed there, and the buyer gets proofs about the floor, never the floor. This is a negotiation between independent parties, not something one page could compute alone.
- **Where the agents stop.** No model sets a price. On the assistant path, the concierge decides whether to try removing a cost before haggling, relays the venue's offer to the vendor it names, writes each short request, and explains the result; each vendor's agent calls its own tools. Each vendor's decision is fixed code over its private terms (offer this facility for this fee; accept if the room meets these needs; concede a private share above the floor). The agents choose what to ask and whom; the vendors' servers decide whether to agree. We think that is the right split for money, and we say so rather than dress it up.

## How we built it

- **Five independent sites on five HTTPS origins** (Vercel): the planner, three vendors, and a deliberately unlisted site that the planner must refuse to contact. All five bundle the **unmodified official Open Agentic Web runtime** and pass the official `build_network.mjs --check` with 0 errors and 0 warnings.
- **Agent networks:** the planner's 3 agents (`coalition_concierge` → `mandate_steward`, `negotiation_broker`) and 2 agents per vendor. Each agent has a few tools and short instructions, so small open-weight models can run them.
- **Cross-site calls** use the runtime's consent cards, exact named networks from the second origin, and each vendor's action bridge (read-only quotes for any site; holds only from the planner's origin, confirmed in the vendor's own window).
- **Trust between sites:** each vendor signs `/.well-known/agent-facts.json` over its manifest and network. The planner checks the signature against a key it pinned at build time. Vendor floors are committed at build time and live only on each vendor's own server (one Vercel function per vendor, free tier, secrets in that project's environment).
- **Facility deal protocol** (`facility-swap.js`): the venue's desk returns HMAC-signed offers `contingentOn` a partner dropping a named charge; the partner's desk fetches the offer from the venue's desk (fixed origin) by hash, checks it against private needs, and returns a waiver naming that hash; the hub keeps a deal only if the link holds and the saving beats the fee; at hold time each vendor checks only its own token.
- **Counter-offer protocol** (`counter-offer.js`): the buyer plans one round from the coupling it found; each vendor desk answers with an HMAC-bound counter that stays above its floor, plus a hash-chain range proof (floor ≥ L and floor ≤ counter), and refuses to run if its floor doesn't match the published commitment and chains; on hold, the desk accepts only a price it signed or posted and proves the floor is at or below it.
- **Spec §6 drawer:** the page shows each interoperability check with live evidence. **"Check the runtime's safety stops"** calls the official runtime's own guards with a broken network, a cycle, an over-budget request and the unlisted origin, and shows the runtime's refusal text for each. A vendor whose signed identity doesn't verify is skipped entirely. On the AI path, the consent step refuses any request the model wrote that contains the budget or personal data.
- **Verification:** unit tests, the official `check_partner.mjs` (7/7 live), and a real-Chromium E2E across all five origins. The E2E checks 0 requests before consent, one accepted and one declined facility offer, exactly two browser calls per vendor desk, the floor proof verifying against the published chain, 0 `Authorization` headers and 0 cookies on every request to the vendors (on the no-key path), 0 requests to the rogue site, no personal data in the planner after a vendor hold, and a clean 390 px mobile layout.

## Built for others to reuse (MIT)

- **`@accordmesh/pareto-arbiter`**: a zero-dependency library for coupled multi-vendor constraints, the 4-objective trade-off frontier, a weighted Nash bargaining pick, reserve commitments, a three-party facility deal protocol, a one-round counter-offer protocol with hash-chain floor range proofs (and a helper that runs a vendor's desk as one serverless function), the outgoing-request privacy check, hash-chained receipts, and AgentFacts signing/verification with key pinning.
- **`<accord-pareto-card>`**: a two-line web component that draws the trade-off chart on any site.
- **A public read-only bridge** any agentic site can call to rank quotes or verify a receipt.
- **Spec probes**: the four §6 "stop with a visible error" checks, written against the official runtime's exports.

## Challenges we ran into

- **Static sites cannot keep secrets.** Our first version computed vendor commitments in the browser, which meant the floors were in public JavaScript. We moved sealing to the build step, and then, to let a vendor counter, gave each vendor one small server function. It is the only place its floor exists.
- **Revealing the floor leaked it.** Our first version revealed the floor at hold time. An independent review showed that, with stateless desks and free demo holds, anyone could extract a floor, and that duplicate claims could push a counter onto the floor. We replaced the reveal with hash-chain range proofs (the vendor proves "floor ≥ L" and "floor ≤ price" without sending it), merged duplicate claims, and capped each concession at a private share of the room above the floor. Our first range proof tied the lower bound to the counter, and the same review pinned an exact floor by asking repeatedly with different claims; the bound is now a fixed $100 grid line per item. The proofs still disclose the floor's $100 band; we say so.
- **A signature is only as good as the key you expect.** Verifying an AgentFacts document with the key inside that same document proves nothing about who signed it, so the planner now pins each vendor's key.
- **Three consent cards in one turn** could run into the runtime's 90-second message limit. The latest upstream runtime stops counting time spent on a card, and we updated to it.

- **A real free model behaves differently from our tests.** In our first live run with a free OpenRouter model, the model wrote vendor requests longer than the 140-character consent card. Our privacy check refused them, which was right, but the runtime then told the model "the user declined", so it told the visitor something false. The check now returns a reason the model can act on, and the model rewrites the request. In the same run one vendor's agent read its catalog without issuing a quote; vendor agents are now told that only an issued quote counts. The run record (27 real model calls, $0, trace included) is in `docs/evidence/live-llm-run/`.

## What we learned

The agent is most useful where the work crosses websites. Inside one site, a form is usually fine. Across three businesses with rules that depend on each other, a model that can talk to each site's own agent, plus a few lines of exact code, does something neither a plain website nor a chatbot can.

## What's next

- A joint booking step so both halves of a facility deal are held together, and more facilities and rounds.
- Real vendors: grounding the rules in real rate cards, and onboarding one real venue and caterer.
- Discovery: finding vendors through the agentic websites list and the NANDA index instead of a fixed list.

## Testing instructions for judges

**About 2 minutes, no account needed:**
1. Open https://accordmesh-hub.vercel.app/ (optionally DevTools → Network). The four steps at the top fill in as you go.
2. Click **Ask the 3 vendors** and allow each of the three consent cards. Nothing is sent to a vendor before you allow its card. Step 2 shows the catch: the Timber Loft is the cheapest room, but the caterer adds $180 and the AV crew $240 for it.
3. Click **Negotiate with the vendors**. Allow the first card: HarborHall's server offers its prep room, HearthTable's server accepts and drops its $180 hotbox, and PulseStage's server declines the drapes with a reason. Allow the second card (it now asks only about the mic pack): each vendor answers once. Step 4 gives the one recommendation. **"Each offer, and the proof that came with it"** shows the deal and each counter's floor proof.
4. Open **How it is verified** and click **Check the runtime's safety stops**: the official runtime refuses a broken network, a cycle, an over-budget request and the unlisted site, each in its own words. The unlisted site gets 0 requests.
5. In section 1, open **"Exactly what the vendors will see"**: your $3,800 limit and private note are not in it, and **"Try sending my budget anyway"** shows the check blocking it.
6. Click a **Timber Loft** card on the chart, then **Hold this combination** and confirm. Then click **Hold at HarborHall Loft**, then **Open** in the assistant panel. HarborHall's window shows the counter price and the prep room fee. Type a made-up name there. AccordMesh receives only a hold reference and HarborHall's proof that its floor is at or below the agreed price.

**With your own model (to see the agents work):** open ⚙ AI model settings in the assistant panel and choose **Connect with OpenRouter** (free models are available) or **Connect with Otari**, or paste any OpenAI-compatible key. Then try: *"40-person workshop on 2027-01-21, vegan and halal, wheelchair access, flexible cancellation — what's the best combination?"* or *"Can you charge my card automatically?"* (it should refuse). Your key goes only to the provider you chose.

## Built with

JavaScript (ES modules), Web Crypto, Web Components, the Open Agentic Web runtime (Neuro SAN networks), Otari, OpenRouter, Vercel, Node.js test runner, Playwright.

## Otari (required if Otari is used)

- **Otari account email:** `<OTARI ACCOUNT EMAIL>`
- **Problem and suggestion:** `<ONE OR TWO SENTENCES FROM YOUR OWN EXPERIENCE>` (write from your own use; the earlier draft mentioned an EU-key HTTP 421 on the default endpoint — keep it only if that happened to you)

## Significant updates during the submission period

The project was created during the submission period (first commit after 11 Nov 2026).
