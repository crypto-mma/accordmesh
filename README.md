# AccordMesh — the cheapest venue isn't the cheapest event

> An open agentic website for the Open Agentic Web Challenge (Cognizant AI Lab · Mozilla · MIT NANDA · AWS).
> Conforms to the Open Agentic Web minimum viable specification, MVP Profile 0.3. MIT licensed.

Planning a 30–80 person workshop with an independent venue, caterer and AV crew means three websites that cannot see each other. Their terms interact, and nobody adds them up for you:

- **HarborHall's Timber Loft** is the cheapest room. It has no kitchen, so **HearthTable Kitchen** must bring an insulated hotbox rig (**+$180**, 30 extra minutes to load in).
- Its brick walls echo, so **PulseStage AV** adds a directional mic and dampening pack (**+$240**, 20 more minutes).
- In the demo data, the Timber Loft is **$200 cheaper** than the Atrium Main Hall, but its cheapest whole event costs **$220 more** ($3,030 vs $2,810) and has a shorter free-cancellation window. You would only find out after three separate quotes.

A booking marketplace could work this out, but it takes a commission and owns the customer. **AccordMesh** does it in your browser instead. It asks each vendor's own agent on the vendor's own site, only after you approve each one. Code (not the AI) then adds up the knock-on costs and ranks all 27 combinations by what you care about. Your spending limit and private notes never leave the page.

Then it does what a single vendor's site cannot: it gets the vendors to **fix the problem between themselves**, then haggles over what is left.

1. **A three-party deal that removes the cost.** HarborHall's own server decides, from terms only it holds (availability, fee), whether it can lend something that makes another vendor's charge unnecessary. It offers its prep room (2 warming cabinets, sink, 120 minutes early access) for $72, valid only if the caterer drops its hotbox. HearthTable's own server fetches that offer straight from HarborHall's server, checks it against its own private equipment needs, and drops its $180 charge. Its waiver names the exact offer by hash, so neither half counts without the other. HarborHall also offers acoustic drapes for the echo; PulseStage's server declines them because they do not cut the echo enough by its own private standard, and its charge stands.
2. **One counter-offer on what is left.** Each vendor's own server prices a counter against a reserve floor it committed to before you asked, never goes below it, and attaches a **proof of how close the counter is to that floor** ("between $700 and $898"), checked against hash chains published with its quote. The floor itself is never sent.

In the demo data, the Timber Loft's cheapest event drops from **$3,030 to $2,769** ($108 from the deal, the rest from counters), now **$41 less** than the Atrium's $2,810. The page gives **one answer**: the recommendation stays the Atrium combination ($2,810, 5-day free cancellation), and it says the loft is $41 cheaper but allows only 3 days to cancel. The pick is a weighted Nash bargaining score that also counts what each vendor keeps.

## Try it

**Start here: <https://accordmesh-hub.vercel.app/>**

| Site | What it is | Agent network |
|---|---|---|
| <https://accordmesh-hub.vercel.app/> | AccordMesh: the planner's workspace (3 agents) | `https://accordmesh-hub.vercel.app/accord_steward` |
| <https://accordmesh-venue.vercel.app/> | HarborHall Loft, a venue (2 agents) | `https://accordmesh-venue.vercel.app/harborhall_venue` |
| <https://accordmesh-catering.vercel.app/> | HearthTable Kitchen, a caterer (2 agents) | `https://accordmesh-catering.vercel.app/hearthtable_catering` |
| <https://accordmesh-av.vercel.app/> | PulseStage AV, an AV crew (2 agents) | `https://accordmesh-av.vercel.app/pulsestage_av` |
| <https://accordmesh-rogue.vercel.app/> | A deliberately unlisted site the planner must refuse to contact | `https://accordmesh-rogue.vercel.app/shady_events` |

The vendors are demo businesses with sample data. Each runs on its own origin, so the browser enforces real CORS, per-origin consent and storage isolation between them. Every `/<network>` URL above serves its `.network.json` directly (HTTP 200) and works with `check_partner.mjs`.

**Two ways to use it**

1. **With your own model (the real agent experience).** In the assistant panel, connect OpenRouter (it offers free models), Otari, or any OpenAI-compatible key. Then just describe the event, for example *"40-person workshop on 21 January, vegan and halal options, wheelchair access, and I'd rather be able to cancel late."* The concierge delegates to two narrow agents. They ask each vendor's network (a consent card appears for each origin), and the arbiter code does the arithmetic. Your key goes only to the provider you chose; vendor networks run on your router in your browser and never receive it.
2. **No key at all.** Click **Ask the 3 vendors**, then **Negotiate with the vendors**. It makes the same real cross-origin calls (consent cards, manifest and network fetches, signature checks, each vendor's action bridge and each vendor's own negotiation server) on a fixed script, without the AI. Use it to see the mechanics; use option 1 to see the agents.

## What happens, step by step

1. **Describe the event.** Guest count, date and needs form a short public request (at most 140 characters). Your budget limit and private note stay in the page's private context and are checked out of every outgoing request.
2. **Ask the vendors.** For each vendor origin, a consent card shows the destination and the exact request before anything is sent. Each vendor's bridge answers with its rooms, menus or rigs, its published discounts and its **coupling rules** (what it needs from the other vendors).
3. **Compare.** `@accordmesh/pareto-arbiter` applies the coupling rules to all 27 combinations, drops any that another beats on every count (cost, ease of cancelling, diet and access fit, local/low-waste), and suggests the best fit for your priority sliders. It is deterministic and runs in about a millisecond, so the sliders update live.
4. **Negotiate: first remove the cost, then ask for one counter-offer.** A consent card shows the exact facility request (room, date, guests, which charges to remove). The venue's bridge passes it to its own server (`/api/negotiate`), which answers from its private facility terms with signed offers, each `contingentOn` the partner dropping a named charge. AccordMesh passes each offer to that partner as a short reference (room, date, guests, code, offer hash), which fits the 140-character consent preview. The partner's own server fetches the full offer from the venue's server (a fixed origin, never one from the request), checks the hash, compares the facility with its private needs, and returns a signed waiver naming that hash, or a reason it declines. AccordMesh keeps a deal only if the waiver names the offer and saves more than the facility costs. Then, for the counter-offer, AccordMesh picks the cheapest room that adds costs at the other vendors and shows you the exact request (room, date, guests, what the other vendors add; nothing about your budget). After you allow it, each vendor's bridge passes it to that vendor's own server (`/api/negotiate`). That server is the only place the vendor's floor, its private counter policy and its token key exist. It answers once per item, never at or below the floor, with an HMAC token bound to the price, date and room, and a range proof: two hash-chain witnesses showing the floor is at most the counter and at least the floor rounded down to a fixed $100 grid line. AccordMesh keeps a counter only if it lowers the price it computed itself from that vendor's public quote and both witnesses check out against the chains in the original quote, then re-ranks everything.
5. **Hold, and check the proof.** Holding a combination asks for your confirmation, then records a signed receipt. Each vendor's hold opens **on that vendor's own site**: you type your name and email there, and AccordMesh only gets back a hold reference. Before placing the hold, the vendor's server checks the agreed price: exactly its posted price, or a counter it signed for that date, room and guest count. Anything else is refused. If it accepts, it returns a witness that its floor is at or below that price; AccordMesh checks it against the chain published with the original quote. The floor is never returned.

## What is enforced, and by what

Claims here are limited to what the code does. Each is covered by the tests or the browser E2E below.

- **Consent before contact.** No request reaches a vendor before you allow its card (the E2E counts requests on each origin before and after).
- **Your private context stays local.** The budget figure is applied by code; the AI model is told only whether a budget is set and how many combinations fit, never the number. Every outgoing request is checked for the budget, the private note, emails, phone numbers and key-like strings. The no-key path does this before it sends anything. On the AI path the consent hook does it, so a request the model wrote that leaks is refused before the card is even shown. Vendors never receive `sly_data`.
- **Your key stays with your provider.** Peer networks run on the caller's router in the caller's browser (official runtime), so a vendor never gets the key. The browser E2E audits every request to the vendor origins (about 140 per run, 0 `Authorization` headers, 0 cookies). That run uses the no-key path, so it checks the cross-site plumbing, not a live model turn.
- **Vendor floors and private terms stay on the vendor's server.** Floors, salts, chain seeds, the counter policy, facility fees and availability, each partner's equipment needs and the token key live in a gitignored file on the builder's machine and, per vendor, in that vendor's own Vercel project as one environment variable (`scripts/push-vendor-secrets.sh` pipes it without printing). The public sites ship only salted SHA-256 commitments, the two hash-chain heads per item and the cap on posted discounts; `build:check` fails if a floor, salt, seed, policy or key appears in a shipped file. The desk refuses to run if its floor does not match both the commitment and the chains the public site ships. (Earlier commits in this repository shipped demo floors in client JS; those values are retired.)
- **One counter-offer round, checked at both ends.** A counter is always above the floor and gives away at most a private share of the room between the lowest posted price and the floor, so repeated or inflated claims cannot walk it down to the floor (unit tests try duplicates and $10^9 claims). The same request always gets the same counter, and the proven lower bound is a fixed $100 grid line per item, so changing the claims between asks moves the counter but cannot narrow the floor below that $100 band. The hub accepts one answer per vendor per round, on both the no-key and the assistant path. The buyer ignores any "counter" that does not lower its own computed price, names another room, has no token, or whose range proof fails. On hold, the returned price must be one the hub agreed (its own posted price or an accepted counter) and the floor proof must verify against the chain published before the request; the browser E2E checks this on the live origins.
- **A facility deal binds both halves.** The partner's waiver carries the SHA-256 hash of the venue's whole offer (fee and token included) and an HMAC from the partner; the venue's offer carries the venue's HMAC. At hold time each vendor checks only its own token (the venue its facility and fee, the partner its waiver for that room, date and offer), so a forged or edited half is refused. Unit tests cover a waiver naming another offer, an edited offer, a fee above the saving and a closed day.
- **Vendor identity is pinned, and fails closed.** Each vendor publishes a signed `/.well-known/agent-facts.json` covering its manifest and network. The planner checks the signature against a key thumbprint pinned at build time (`js/peer-key-pins.js`). If the document is missing, signed with another key or doesn't match the served files, that vendor is skipped and none of its quotes are used.
- **The runtime's own safety stops.** **Check the runtime's safety stops** calls the official runtime's guard functions (its network validator, cycle check, per-query call limits and peer-policy gate) with four bad inputs: a network that references a missing agent, a composition cycle, a fifth third-party call in one query, and the unlisted rogue origin. The drawer shows each refusal in the runtime's own words. The rogue origin receives 0 requests.
- **Receipts.** The receipt is a hash chain of each step, signed with a key generated in your browser for that session. It shows the record was not edited after signing. It is not a third-party notarisation.

## Why agents, if the numbers are computed?

On purpose, no model sets a price: every number above comes from code on one side or the other, and the floor proofs let the buyer check the vendors' side. What the agents add is the part code cannot do well:

- **The deal needs private facts from two independent businesses.** Whether the venue's prep room is free that day and what it charges live only on the venue's server; whether that room is enough for the menu lives only on the caterer's. No single page, and neither vendor alone, has both, and the result is a two-sided conditional agreement no discount can express. The parties cannot be removed; that is the point.
- **On the assistant path**, the concierge turns a plain request into the mandate, decides whether to try removing a cost before haggling, relays the venue's offer to the vendor it names, writes each 140-character request, and explains the result. Each vendor's agent calls its own tools.

Limit, stated plainly: each vendor's decision is a fixed rule over its private terms (offer this facility for this fee; accept if the room meets these needs; concede a private share down to the floor), not an LLM deciding. The agents choose what to ask and whom; the vendors' servers decide whether to agree. The no-key button and the agents call exactly the same tools.

## Built to be reused (MIT)

- **`@accordmesh/pareto-arbiter`** (`packages/pareto-arbiter/`): a zero-dependency ESM library for browsers and Node 22+. It covers coupled constraints across vendors, a 4-objective Pareto frontier, a weighted Nash bargaining pick, reserve commitments, a one-round counter-offer protocol with hash-chain floor range proofs (`counter-offer.js`, plus `vendor-desk.js` to run a vendor's desk as one serverless function), the egress check, hash-chained receipts, and AgentFacts signing/verification with key pinning.
- **`<accord-pareto-card>`** (`packages/accord-pareto-card/`): a Shadow-DOM web component that draws the trade-off chart. Two lines to embed:

  ```html
  <script type="module" src="https://accordmesh-hub.vercel.app/vendor/accord-pareto-card/accord-pareto-card.js"></script>
  <accord-pareto-card data-title="Best trade-offs"></accord-pareto-card>
  ```

- **A public read-only bridge.** Any open agentic website can call `evaluate_pareto_quotes` and `verify_coalition_receipt` on `https://accordmesh-hub.vercel.app/bridge/action-bridge.html` (`effect: "read"`, `callerOrigins: ["*"]`).
- **Spec probes** (`sites/accordmesh/js/spec-probes.js`): the four "stop with a visible error" checks from spec §6, written against the official runtime's exports so other sites can run them too.

## Spec §6 checks

| §6 check | How AccordMesh shows it |
|---|---|
| Two-agent network + manifest on HTTPS | 3-agent caller, 2-agent vendors; official `build_network.mjs --check`: 0 errors, 0 warnings on all 5 sites |
| Default router, plus BYOK | Published default `alibaba/qwen3.8-flash` via Otari; OpenRouter, Otari or a custom key from the assistant settings |
| Internal agent + grounded capability | `coalition_concierge` delegates to `mandate_steward` and `negotiation_broker`; 6 local site actions, the irreversible one confirmed by the visitor |
| Approved load of an exact named network from a second origin | Consent card per vendor origin, then the exact network (e.g. `harborhall_venue`) runs locally |
| Second site never receives the key | Peers run on the caller's router; E2E header audit: 0 `Authorization`, 0 cookies |
| Private context absent at the peer | Outgoing request checked; `sly_data` never forwarded |
| Stop an invalid network, a cycle, an over-budget request and a denied origin | Runtime's own refusals shown in the drawer (see above) |

All five sites bundle the **unmodified official runtime** from `cognizant-ai-labs/agentic-web` (commit `349b0905`, checked byte for byte by `scripts/sync-runtime.mjs --check`). They also publish `agent-manifest.json`, `<network>.network.json`, `links.json`, `agent-mcp.json`, `.well-known/nsdeploy.json`, `.well-known/agent-card.json` (A2A) and `.well-known/agent-facts.json`.

## Run and verify locally

Requires Node.js 22+. No npm packages are needed for build and unit tests. Browser E2E needs Python Playwright and Chromium.

```bash
npm run build          # build all 5 sites, seal vendor floors, sign AgentFacts, pin peer keys
npm run build:check    # official build_network --check, runtime integrity, no floor/salt shipped, pins match
npm test               # package and site tests
npm run verify         # build check + check_partner.mjs (7) + unit tests + real-Chromium 5-origin E2E
npm run dev:multi-origin   # caller on http://localhost:4100, peers on http://127.0.0.1:4101..4104
```

Local dev serves the caller on `localhost` and the peers on `127.0.0.1`, so a key cookie on `localhost` can never reach a peer.

## Deploy

Each site directory is its own Vercel project, so each site gets a distinct HTTPS origin. The three vendor projects also run one Vercel function each (`api/negotiate.js`, free tier). `./scripts/deploy-vercel.sh` runs the build check, gives each vendor project its own secrets, deploys the five projects, checks that each vendor desk refuses a bogus award, and re-runs `check_partner.mjs` against the live origins.

## Limits, stated plainly

- The vendors are demo businesses with sample prices. The coupling rules are the kind real venues, caterers and AV crews quote (kitchen access, load-in time, room acoustics), but these numbers are illustrative.
- Negotiation is one facility round and one counter round. There is no back-and-forth beyond that, and each vendor's rules are fixed code. The demo has two facilities (prep room, drapes) for one room.
- A partner's decline names which of its needs the venue's offer misses (for example, too little echo reduction). Because the partner always fetches the offer from the venue's own server, a caller cannot vary the offer to probe the exact thresholds. An earlier build accepted an offer inside the request; an independent review forged a waiver that way, and the inline path is now ignored on every vendor server.
- A facility deal is held as two separate holds, each checked by its own vendor. They are not atomic: a visitor could hold one half and not the other. A real deployment would need a joint booking step.
- The range proofs disclose something on purpose: the floor's $100 band, and that it is below the counter. That is the price of a checkable counter. An earlier version tied the lower bound to the counter, which let repeated asks with different claims pin the exact floor; an independent review found that, and the bound is now fixed per item.
- The vendor desks are stateless. "One round" is enforced by the hub, not the vendor; a caller that ignores the hub can ask again with different claims, but the answer is bounded by the room share above and never reaches the floor.
- The venue cannot verify the other vendors' surcharge claims; it accepts only codes its own room can cause, capped at $500 each, and never goes below its floor either way.
- The buyer's estimate of each vendor's share of the deal (used by the Nash pick) comes from public discount caps, not the hidden floors.
- Without a key, the agents do not run; the no-key button replays the protocol steps.
- **Real-model runs so far** ([record](docs/evidence/live-llm-run/README.md)): on 10 Dec 2026 a free OpenRouter model (`nvidia/nemotron-3.5-super-vl:free`, $0) ran the assistant on the live sites. It wrote its own vendor requests within the 140-character card, and all three vendor agents answered behind consent cards (27 model calls). Two vendors issued quotes and one only read its catalog. That run found two bugs, both fixed and redeployed: an over-long request was reported to the model as "the user declined", and a vendor agent could answer without issuing a quote. A second run hit OpenRouter's free daily quota. The facility deal, counter round and hold have run live only on the no-key path so far.

## Architecture & submission visuals

![AccordMesh architecture](docs/media/architecture-1920x1080.png)

- **Architecture diagram:** [docs/media/architecture-1920x1080.png](docs/media/architecture-1920x1080.png)
- **Devpost thumbnail (3:2):** [docs/media/thumbnail-1800x1200-3x2.png](docs/media/thumbnail-1800x1200-3x2.png)

## Demo video

- **YouTube (Public, < 2 min):** `<INSERT_FINAL_YOUTUBE_URL>`
- **Format & disclosure:** 1:52 cut (`accordmesh-final-1080p-nocaps.mp4` base for JD's own voice-over / `accordmesh-final-1080p.mp4` captioned preview; English captions in [docs/media/accordmesh-final-1080p.en.srt](docs/media/accordmesh-final-1080p.en.srt), shot-by-shot script in [docs/DEMO_SCRIPT_110S.md](docs/DEMO_SCRIPT_110S.md)). The opening 8 s is an AI-generated illustration (Veo 3.1, labelled); the real-model run is shown as screenshots from 10 Dec 2026; the facility deal and counter round are recorded live on the no-key path.
- **Entrant voice requirement:** Devpost requires the entrant's own voice explaining the project (no AI voice). JD records narration over `accordmesh-final-1080p-nocaps.mp4` before uploading to YouTube and replacing `<INSERT_FINAL_YOUTUBE_URL>`.
