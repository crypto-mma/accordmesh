# AccordMesh: the cheapest venue is not the cheapest event

> An open agentic website for the Open Agentic Web Challenge (Cognizant AI Lab, Mozilla, MIT NANDA, AWS).
> Conforms to the Open Agentic Web minimum viable specification, MVP Profile 0.3. MIT licensed.

Planning a 30 to 80 person workshop with an independent venue, caterer, and AV crew spans three websites that cannot see each other. Their terms interact, and nobody adds them up for you.

- **HarborHall's Timber Loft** is the cheapest room. It has no kitchen, so **HearthTable Kitchen** must bring an insulated hotbox rig (**+$180**, 30 extra minutes to load in).
- Its brick walls echo, so **PulseStage AV** adds a directional mic and dampening pack (**+$240**, 20 more minutes).
- In the demo data (verified by `npm run bench`), the Timber Loft room is **$200 cheaper** than the Atrium Main Hall ($1,020 vs $1,220), but its cheapest whole event costs **$220 more** ($3,030 vs $2,810) and has a shorter free-cancellation window (3 vs 5 days).

A booking marketplace could add those up, yet it takes a commission and owns the customer. **AccordMesh** runs in your browser instead. It asks each vendor's own agent on that vendor's own site, only after you approve a consent card for each origin. Deterministic code adds up the knock-on costs and ranks all 27 combinations by your priorities. Your spending limit and private notes stay in your browser.

Then AccordMesh gets the vendors to remove a coupling cost between themselves, and runs one counter-offer round on what remains.

1. **Three-party facility deal that removes a cost.** HarborHall's server checks private terms only it holds (availability, fee) and offers its prep room (2 warming cabinets, sink, 120 minutes early access) for $72, conditional on the caterer dropping its hotbox charge. HearthTable's server fetches that offer directly from HarborHall's server, checks it against private equipment needs, and waives its $180 charge with a signed waiver naming the offer hash. HarborHall also offers acoustic drapes for the echo. PulseStage's server declines them against its own private standard, and its $240 charge stands.
2. **One counter-offer round on what remains.** Each vendor's server prices a counter against a reserve floor sealed before you asked, stays strictly above that floor, and attaches a hash-chain range proof ("between $700 and $898" for Timber Loft). The floor itself is never sent.

In the demo data (`npm run bench`), the Timber Loft's cheapest event drops from **$3,030 to $2,769** ($108 net from the facility deal and $153 from counters), now **$41 less** than the Atrium's $2,810. The page gives one answer: the recommendation stays the Atrium combination ($2,810, 5-day free cancellation), and it states that the loft is $41 cheaper with 3 days to cancel. A weighted Nash bargaining score picks the recommendation while counting each vendor's margin.

## Try it

**Live hub (no login, no API key required): <https://accordmesh-hub.vercel.app/>**

| Site | Role | Agent network (HTTP 200 JSON) |
|---|---|---|
| <https://accordmesh-hub.vercel.app/> | AccordMesh planner workspace (3 agents) | `https://accordmesh-hub.vercel.app/accord_steward` |
| <https://accordmesh-venue.vercel.app/> | HarborHall Loft venue (2 agents) | `https://accordmesh-venue.vercel.app/harborhall_venue` |
| <https://accordmesh-catering.vercel.app/> | HearthTable Kitchen caterer (2 agents) | `https://accordmesh-catering.vercel.app/hearthtable_catering` |
| <https://accordmesh-av.vercel.app/> | PulseStage AV crew (2 agents) | `https://accordmesh-av.vercel.app/pulsestage_av` |
| <https://accordmesh-rogue.vercel.app/> | Unlisted site the planner refuses to contact | `https://accordmesh-rogue.vercel.app/shady_events` |

The vendors are demo businesses with sample data. Each site runs on its own HTTPS origin, so the browser enforces real CORS, per-origin consent, and storage isolation. Every `/<network>` URL serves its `.network.json` directly with HTTP 200 and passes `check_partner.mjs`.

### First 60 seconds (no login, no key)

1. Open <https://accordmesh-hub.vercel.app/> and click **Ask the 3 vendors (no AI key needed)**. Allow the three consent cards. Each card shows the destination origin, the exact 115-character request, and 0 bytes of budget, notes, or key. Step 2 shows the $420 knock-on catch ($3,030 vs $2,810).
2. Click **Negotiate with the vendors**. Allow the facility card, then the counter-offer card. HarborHall lends its $72 prep room so HearthTable drops its $180 hotbox, PulseStage declines drapes with a reason, and sealed-floor counters cut Timber Loft to $2,769 ($700 to $898 floor proof).
3. Click a **Timber Loft** card, click **Hold this combination**, confirm, then open **How it is verified** to run **Check the receipt (and a tampered copy)** (rejects a 1-byte edit) and **Check the runtime's safety stops** (4 official runtime refusals, 0 requests to the rogue origin). Under section 1, **Try sending my budget anyway** blocks a simulated budget and email leak.

### Two ways to run

1. **With your own model (real LLM agents).** Open assistant settings and connect OpenRouter (free models available), Otari, or any OpenAI-compatible key. Describe the event in plain text, for example *"40-person workshop on 21 January 2027, vegan and halal options, wheelchair access, and I'd rather be able to cancel late."* The concierge delegates to two narrow agents, each vendor origin prompts a consent card, and deterministic code computes the numbers. Your key goes only to the provider you picked.
2. **Without a key (deterministic cross-origin mode).** Click **Ask the 3 vendors** and **Negotiate with the vendors**. This executes the same live cross-origin calls (consent cards, manifest and network fetches, pinned signature checks, hidden-iframe action bridges, and each vendor's `/api/negotiate` server) on a fixed script with 0 LLM calls.

## Official judging criteria to verifiable evidence

Cognizant Open Agentic Web Challenge uses a Pass/Fail conformance gate (Stage One) followed by four equally weighted criteria at 25% each (Stage Two).

| Official criterion (verbatim) | Live URL, code, and audit evidence |
|---|---|
| **Stage One (Pass/Fail).** *"whether the Project is a conforming open agentic website as described in Submission Requirements"* | 5 live HTTPS origins (`accordmesh-{hub,venue,catering,av,rogue}.vercel.app`), unmodified upstream runtime `cognizant-ai-labs/agentic-web@349b0905` (`scripts/sync-runtime.mjs --check`), `npm run build:check` (0 errors, 0 warnings across all 5 sites), `check_partner.mjs` 7/7 live OK. |
| **Technological Implementation (25%).** *"How well is the project built, and how effectively does it use the open agentic web specification?"* | 3-agent caller ([accord_steward.hocon](sites/accordmesh/accord_steward.hocon)) and 2-agent vendor peers; deterministic coupled arbiter ([arbiter.js#L90-L445](packages/pareto-arbiter/src/arbiter.js#L90-L445)); hash-chain floor proofs ([sealed-bid.js#L276-L311](packages/pareto-arbiter/src/sealed-bid.js#L276-L311), [counter-offer.js#L116-L328](packages/pareto-arbiter/src/counter-offer.js#L116-L328)); ECDSA P-256 hash-chained receipt ([receipt.js#L54-L186](packages/pareto-arbiter/src/receipt.js#L54-L186)); 140-char egress guard ([egress-guard.js#L19-L120](packages/pareto-arbiter/src/egress-guard.js#L19-L120), [site.js#L158-L193](sites/accordmesh/site.js#L158-L193)); pinned NANDA AgentFacts ([agent-facts.js#L93-L153](packages/pareto-arbiter/src/agent-facts.js#L93-L153)); 4 official runtime probes ([spec-probes.js#L27-L109](sites/accordmesh/js/spec-probes.js#L27-L109)); `npm run verify` passes 36 unit tests plus 319 local / 316 live audited peer HTTP requests (0 `Authorization` headers, 0 cookies, 0 rogue requests). |
| **Design (25%).** *"complete, coherent product experience not just a technical proof of concept"* | Opens without login or key at <https://accordmesh-hub.vercel.app/>; 4-step visible story above the fold ([index.html#L30-L39](sites/accordmesh/index.html#L30-L39)); plain-language coupling catch and single conclusion ([workspace.js#L52-L140](sites/accordmesh/js/workspace.js#L52-L140)); live 4-slider Pareto re-ranking in Shadow DOM ([accord-pareto-card.js](packages/accord-pareto-card/src/accord-pareto-card.js)); 390px mobile layout verified at 0px overflow; live screenshots in `docs/screenshots/`. |
| **Potential Impact (25%).** *"credible, specific case for solving a real problem for a real audience … Does the project include any tools or services the Entrant built and shared with the community"* | Lets independent venues, caterers, and AV crews resolve cross-vendor surcharges directly on their own websites without aggregator lock-in. Ships 4 reusable MIT tools: `@accordmesh/pareto-arbiter` ([packages/pareto-arbiter/](packages/pareto-arbiter/README.md)), `<accord-pareto-card>` ([packages/accord-pareto-card/](packages/accord-pareto-card/README.md)), public read-only bridge ([bridge-actions.js](sites/accordmesh/bridge/bridge-actions.js), `callerOrigins: ["*"]`), and [spec-probes.js](sites/accordmesh/js/spec-probes.js). |
| **Quality of the Idea (25%).** *"creative, non-obvious use of an open agentic website … genuine understanding of the problem space"* | Extends deterministic arbitration from 1-to-1 quotes to a 3-vendor coalition where private facts on separate origins resolve coupling costs: a non-price facility swap ([facility-swap.js#L136-L225](packages/pareto-arbiter/src/facility-swap.js#L136-L225)) removes a $180 surcharge via server-to-server hash verification, then 1-round sealed-floor counters ([venue](sites/accordmesh-venue/api/negotiate.js), [catering](sites/accordmesh-catering/api/negotiate.js), [av](sites/accordmesh-av/api/negotiate.js)) negotiate what remains without exposing private budgets or vendor floors. |

## Verification modes: deterministic no-key vs real LLM runs

Every number in this repository traces to a local command or recorded log. We separate scripted cross-origin runs from live LLM runs explicitly.

| Path | Runs recorded | What executed and verified | Reproducible command or log |
|---|---|---|---|
| **Deterministic no-key mode** (0 LLM calls, live 5-origin plumbing) | Local E2E + Live Vercel E2E | All 3 vendor consent cards, pinned NANDA verification, +$420 coupling catch ($3,030 vs $2,810), facility deal ($72 prep room waives $180 hotbox; AV declines drapes), 1-round counters ($3,030 to $2,769, floor proof $700 to $898), ECDSA receipt + 1-byte tamper rejection, vendor write-window hold (0B organizer PII to hub), 4 runtime safety stops, 0 `Authorization` headers, 0 cookies, 0 rogue requests across **319 local / 316 live** peer HTTP requests. | `npm run verify` (local), `ACCORDMESH_E2E_LIVE=1 python3 scripts/e2e_multi_origin.py` (live), `npm run bench` (demo math + `n=200` arbiter timing: p50 < 0.1 ms, p95 < 0.2 ms in Node 22). |
| **Real LLM mode (full negotiation, OpenRouter free tier, $0)** | **6 runs**: 3 on 2026-12-10 (`Run 0` hit HTTP 429 on the default model; `Run 1` + `Run 2` on `nvidia/nemotron-3.5-super-vl:free`), `Run 3` on 2026-12-11, `Run 4` on 2026-12-12 and `Run 5` on 2026-12-13 | **Run 1:** 27 verified real model calls (`149,223` tokens, `1,709` trace events, `$0`; hub 13, venue 6, catering 5, AV 3). The model wrote 3 requests under 140 chars, all 3 consent cards were approved, all 3 vendor agents answered, and 2 of 3 issued sealed quotes (the 2 bugs found were fixed and redeployed in `f859c8c`). **Run 2:** 3 new requests (114, 102, 96 chars) approved behind consent cards, then halted mid-run by OpenRouter HTTP 429 (`free-models-per-day`). **Run 3:** 53 verified real model calls (`293,200` tokens, `3,328` trace events, `$0`). All 3 vendors issued sealed quotes, the model ran the arbiter, and the **facility deal ran on the AI path**: HarborHall's agent offered the $72 prep room and $50 drapes, HearthTable's server accepted with a hash-bound waiver ($180 hotbox dropped), PulseStage's server declined. It took one extra visitor message to forward the offers with their hash. The counter cards were approved, then HTTP 429 again before any vendor answered. **Run 4** (quotes from the keyless button to save the free quota, then the model's own steps): 44 verified real model calls (`270,633` tokens, `$0`, no 429). After the broker prompt fix the facility deal took one visitor message; in the **counter round on the AI path** HarborHall's server countered Timber Loft at $898 ($122 off, with a floor proof), HearthTable answered with no counter and PulseStage gave none, bringing Timber Loft's cheapest event from $3,030 to $2,800. The model locked that bundle and **PulseStage's agent placed a hold** (`PS-270121-3000`, $600, with its floor proof). The venue and catering holds did not go out: their token-carrying requests (175 and 211 chars) exceeded the consent card. **Fixed after run 4** (`a7307d0`): holds carry 16-char token references each vendor checks (134, 128 and 87 chars), hex tokens no longer trip the phone check, the hub re-checks holds placed by vendor agents, and the lock no longer waits out the 90 s deadline; a keyless live check placed all three token-carrying holds and the page checked all three floor proofs. **Run 5** (2026-12-13, 44 verified real calls, `254,860` tokens, `$0`, no 429): facility deal, a counter round answered by all three vendor agents (HarborHall $898, PulseStage $569, HearthTable no counter), the lock in a 17 s turn (the call returns in 22 ms; the page seals on the visitor's click), and **holds at all three vendors on the AI path** from the hub's `holdMessages` (`HH-270121-1000`, `HT-270121-2000`, `PS-270121-3000`), each re-checked by the hub with a valid floor proof. | `docs/evidence/live-llm-run/README.md`, `run1`, `run3`, `run4` and `run5` traces (summarized by `npm run bench`), screenshots `run0` to `run5`. |
| **Mozilla Otari integration & endpoint probe** (`jdaiaiaiai@gmail.com`) | Verified 2026-12-13 (`https://api.otari.ai/api/v1`) | Authenticated `GET /api/v1/models` returned HTTP 200 (**370 models**, **181 tool-capable**, including AccordMesh default `alibaba/qwen3.8-flash` and `openai/gpt-oss-120b`), browser CORS preflight passed (`access-control-allow-origin: *`), and the live hub (`accordmesh-hub.vercel.app`) auto-detected the Otari key (`https://api.otari.ai/api/v1`, `alibaba/qwen3.8-flash`) with 0 CSP errors and 0 vendor requests on failure. An initial smoke completion (`chatcmpl-832c16fd52cef76d` on `openai/gpt-oss-120b`, 86 tokens, `$0.000014`) succeeded with tight `max_tokens` consumed by reasoning tokens (leaving `content` `null`); subsequent `POST /api/v1/chat/completions` calls returned HTTP 402 `insufficient_funds` at `$0.00` balance, including `$0.00`-priced `ternary-bonsai-27b`. Full multi-agent negotiation runs therefore stayed on OpenRouter's free tier above. | [docs/evidence/live-otari-run/README.md](docs/evidence/live-otari-run/README.md), [probe-summary.json](docs/evidence/live-otari-run/probe-summary.json). |

### Mozilla Otari account and developer feedback

- **Otari account email:** `jdaiaiaiai@gmail.com`
- **Feedback:** Allowing `$0.00`-priced models (such as `ternary-bonsai-27b`) to run at a `$0.00` balance, or auto-granting a small starter credit on signup, would let developers verify a first end-to-end agent tool call before adding billing instead of hitting HTTP 402 `insufficient_funds`. On `openai/gpt-oss-120b`, documenting how `max_tokens` is shared with reasoning tokens (which left `content` `null` on our 86-token smoke call `chatcmpl-832c16fd52cef76d`) would also save debugging time for browser-native OpenAI-compatible clients.

## What happens, step by step

1. **Describe the event.** Guest count, date, and needs form a short public request (at most 140 characters). Your budget limit and private note stay in the page's private context and are checked out of every outgoing request.
2. **Ask the vendors.** For each vendor origin, a consent card shows the destination and the exact request before anything is sent. Each vendor's bridge answers with its rooms, menus, or rigs, its published discounts, and its **coupling rules** (what it needs from the other vendors).
3. **Compare.** `@accordmesh/pareto-arbiter` applies the coupling rules to all 27 combinations, drops any combination dominated on all four objectives (cost, ease of cancelling, diet and access fit, local/low-waste), and suggests the best fit for your priority sliders. It is deterministic and takes under 1 ms in Node 22 (`npm run bench` measures `n=200` runs at p50 ~0.07 ms, p95 ~0.18 ms), so sliders update live.
4. **Negotiate: remove a cost first, then ask for one counter-offer.** A consent card shows the exact facility request (room, date, guests, which charges to remove). The venue's bridge passes it to its server (`/api/negotiate`), which answers from private facility terms with signed offers, each `contingentOn` the partner dropping a named charge. AccordMesh passes each offer to that partner as a short reference (room, date, guests, code, offer hash) that fits the 140-character consent preview. The partner's server fetches the full offer directly from the venue's fixed origin, checks the hash, compares the facility with private needs, and returns a signed waiver naming that hash or a decline reason. AccordMesh keeps a deal only if the waiver names the offer and saves more than the facility costs. Then, for the counter-offer, AccordMesh picks the cheapest room that adds costs at other vendors and shows the exact request (nothing about your budget). After you allow it, each vendor's bridge calls its own server (`/api/negotiate`), the only place its floor, private counter policy, and token key exist. Each server answers once per item, strictly above its floor, with an HMAC token bound to the price, date, and room, plus two hash-chain witnesses proving the floor is at most the counter and at least a fixed $100 grid line. AccordMesh keeps a counter only if it lowers the buyer's computed price and both witnesses verify against the chains in the original quote.
5. **Hold and check the proof.** Holding asks for confirmation and records a signed receipt. Each vendor's hold opens on that vendor's own site, where you enter your name and email so AccordMesh receives only a hold reference. Before placing the hold, the vendor's server verifies the agreed price is either its posted price or a counter it signed for that date, room, and headcount. Anything else is refused. If accepted, it returns a witness that its floor is at or below that price, checked against the original quote's chain. The floor is never returned.

## What is enforced, and by what

Claims here are limited to what the code enforces, covered by `npm test` (21 package + 15 site tests) and `npm run verify`.

- **Consent before contact.** No request reaches a vendor before you allow its card. Declining a vendor sends 0 requests to that origin, and declining facility and counter cards sends 0 requests to `/api/negotiate` (verified by unit tests and Chromium E2E).
- **Private context stays local.** Code applies the budget ceiling. The AI model receives only whether a budget is set and how many combinations fit, never the number. Every outgoing request is checked for the budget, private note, emails, phone numbers, and key-like strings. On the AI path, the consent hook (`sites/accordmesh/site.js#L158-L193`) refuses a leaky or over-140-character request before the card appears and returns a rewrite reason without echoing the private value. Vendors never receive `sly_data`.
- **Your key stays with your provider.** Peer networks run on the caller's router in the caller's browser (official runtime), so a vendor never receives the key. Browser E2E audits every cross-origin peer request (**319** per run in local `npm run verify`, **316** browser-issued requests in live `ACCORDMESH_E2E_LIVE=1 python3 scripts/e2e_multi_origin.py`): 0 `Authorization` headers, 0 cookies, 0 rogue requests. Those E2E runs use the no-key path and audit the cross-site plumbing rather than a live model turn. Each site's pages also send a Content-Security-Policy (`sites/*/vercel.json`): scripts only from the site itself, network calls only to the three vendor origins, OpenRouter and Otari, and frames only from the vendor bridges, so even injected script could not post the key elsewhere. The live E2E runs under it with 0 console errors.
- **Vendor floors and private terms stay on each vendor's server.** Floors, salts, chain seeds, counter policy, facility fees, partner needs, and token keys live in gitignored `.vendor-secrets.json` on the builder's machine and, per vendor, in that vendor's Vercel project as `VENDOR_SEALED_SECRETS` (`scripts/push-vendor-secrets.sh` pipes it without printing). Public sites ship only salted SHA-256 commitments, two hash-chain heads per item, and posted discount caps. `npm run build:check` fails if any floor, salt, seed, policy, or key appears in a shipped file. Each desk refuses to run if its floor mismatches the published commitment or chains. (Demo floors from earlier repository commits are retired.)
- **One counter-offer round, checked at both ends.** A counter stays above the floor and concedes at most a private share of the margin above the floor, so duplicate or $10^9$ claims cannot walk it down to the floor (covered in `packages/pareto-arbiter/test/counter-offer.test.mjs`). The proven lower bound is a fixed $100 grid line per item, so varying claims cannot narrow the floor below that $100 band. The hub accepts one answer per vendor per round on both no-key and assistant paths, and ignores counters that fail price, room, token, or range-proof checks. On hold, the returned price must match a hub-agreed price and its floor proof must verify against the pre-request chain.
- **Facility deals bind both halves.** The partner checks the venue's full offer against its SHA-256 hash (fee and token included), and its waiver is an HMAC bound to that offer's hash. The partner desk always fetches the venue offer server-to-server from the fixed venue origin and ignores inline offers. Unit tests cover mismatched offer hashes, edited offers, fees above savings, and closed weekdays (`packages/pareto-arbiter/test/facility-swap.test.mjs`).
- **Vendor identity is pinned and fails closed.** Each vendor signs `/.well-known/agent-facts.json` over its manifest and network. The planner verifies the signature against a key thumbprint pinned at build time (`sites/accordmesh/js/peer-key-pins.js`). Any missing, mismatched, or tampered document causes that vendor to be skipped with none of its quotes used.
- **Official runtime safety stops.** **Check the runtime's safety stops** calls the official runtime's guards (`sites/accordmesh/js/spec-probes.js`) with four bad inputs: a network naming a missing agent, a composition cycle, a fifth third-party call in one query, and the unlisted rogue origin. The drawer prints each refusal in the runtime's own words, and the rogue origin receives 0 requests.
- **Hash-chained receipts.** Each step appends to a SHA-256 hash chain signed with an in-browser session ECDSA P-256 key (`packages/pareto-arbiter/src/receipt.js`). **Check the receipt (and a tampered copy)** proves a 1-byte edit fails verification. It proves post-signing integrity, not third-party notarization.

## Why agents, if code computes the numbers?

No model sets a price. Every dollar figure comes from deterministic code on the buyer or vendor side, and hash-chain proofs let the buyer verify vendor bounds. Agents handle what static forms and single sites cannot:

- **Private facts live on separate businesses' servers.** Whether HarborHall's prep room is open and what it charges live only on HarborHall's server. Whether that prep room satisfies HearthTable's kitchen requirements lives only on HearthTable's server. Neither vendor alone holds both facts, and the outcome is a two-sided conditional waiver no posted discount expresses.
- **Natural-language intake and cross-site coordination.** On the assistant path, `coalition_concierge` translates a visitor's free-text request into mandate fields, decides whether to attempt a facility swap before counters, relays short offer references within the 140-character consent card, and explains the trade-offs while each vendor's agent calls its own tools.

Boundary stated plainly: each vendor's server applies deterministic rules to private terms rather than calling an LLM. Agents choose whom to ask and what to request; vendor servers decide whether to accept or concede. The no-key buttons and the agents invoke the same cross-origin tools.

## Built to be reused (MIT)

- **`@accordmesh/pareto-arbiter`** (`packages/pareto-arbiter/`): zero-dependency ESM library for browsers and Node 22+. Covers coupled constraints, 4-objective Pareto frontier, weighted Nash pick, reserve commitments, three-party facility swap (`facility-swap.js`), one-round counter-offers with hash-chain floor range proofs (`counter-offer.js`), serverless vendor desk wrapper (`vendor-desk.js`), 140-character egress guard (`egress-guard.js`), hash-chained ECDSA receipts (`receipt.js`), and pinned AgentFacts verification (`agent-facts.js`).
- **`<accord-pareto-card>`** (`packages/accord-pareto-card/`): Shadow-DOM web component rendering the interactive trade-off plot.

  ```html
  <script type="module" src="https://accordmesh-hub.vercel.app/vendor/accord-pareto-card/accord-pareto-card.js"></script>
  <accord-pareto-card data-title="Best trade-offs"></accord-pareto-card>
  ```

- **Public read-only action bridge.** Any open agentic website can invoke `evaluate_pareto_quotes` and `verify_coalition_receipt` on `https://accordmesh-hub.vercel.app/bridge/action-bridge.html` (`effect: "read"`, `callerOrigins: ["*"]`).
- **Spec §6 probes** (`sites/accordmesh/js/spec-probes.js`): the four "stop with visible errors" checks from MVP Profile 0.3 §6 against the official runtime exports.

## Spec §6 interoperability checks

| §6 check | Evidence in AccordMesh |
|---|---|
| Two-agent network + manifest on HTTPS | 3-agent caller, 2-agent vendors; official `build_network.mjs --check` passes with 0 errors and 0 warnings across all 5 sites |
| Default router plus BYOK | Published default `alibaba/qwen3.8-flash` via Otari; OpenRouter, Otari, or any OpenAI-compatible key via assistant settings |
| Internal agent + grounded capability | `coalition_concierge` delegates to `mandate_steward` and `negotiation_broker`; 6 local site actions; the receipt is sealed only on the visitor's own click |
| Approved load of an exact named network from a second origin | Consent card per vendor origin, then exact named network (for example `harborhall_venue`) runs locally |
| Second site never receives the key | Peers run on caller's router; E2E header audit records 0 `Authorization` headers and 0 cookies across 319 local / 316 live peer requests |
| Private context absent at peer | Outgoing request checked by `egress-guard.js` and AI consent hook; `sly_data` never forwarded |
| Stop invalid network, cycle, over-budget request, denied origin | Official runtime refusals displayed verbatim in **How it is verified** (`sites/accordmesh/js/spec-probes.js`); 0 requests to rogue origin |

## Submission-period build boundary and reuse

- **Created inside the submission period:** initial commit `47dca15` on `2026-12-07` (Open Agentic Web Challenge submission period: `2026-11-11` to `2027-01-11`). No prior AccordMesh codebase existed before `2026-12-07`, and this repository has not been submitted to another hackathon.
- **Unmodified upstream runtime:** all five sites bundle the unmodified official runtime from `cognizant-ai-labs/agentic-web` commit `349b090563e4` (`tools/agentic-web/UPSTREAM_COMMIT.txt`), verified byte-for-byte by `scripts/sync-runtime.mjs --check`. Each site publishes `agent-manifest.json`, `<network>.network.json`, `links.json`, `agent-mcp.json`, `.well-known/nsdeploy.json`, `.well-known/agent-card.json` (A2A), and `.well-known/agent-facts.json`.

## Run and verify locally

Requires Node.js 22+. No npm packages are needed for build, benchmark, or unit tests. Browser E2E requires Python Playwright and Chromium/Chrome. See [`.env.example`](.env.example) for environment variable names (no real keys or secrets; visitor LLM keys stay browser-local).

```bash
npm run build          # build all 5 sites, seal vendor floors, sign AgentFacts, pin peer keys
npm run build:check    # official build_network --check, runtime integrity, no floor/salt shipped, pins match
npm test               # 21 package tests + 15 site tests
npm run bench          # reproduce demo pricing math, arbiter latency (n=200), and Run 1 / Run 3 / Run 4 / Run 5 trace stats
npm run verify         # build:check + check_partner.mjs (7/7) + unit tests + Chromium 5-origin E2E (319 peer requests)
npm run dev:multi-origin   # caller on http://localhost:4100, peers on http://127.0.0.1:4101..4104
ACCORDMESH_E2E_LIVE=1 python3 scripts/e2e_multi_origin.py   # live 5-origin Vercel E2E (316 peer requests)
```

Local dev serves the caller on `localhost` and peers on `127.0.0.1`, isolating loopback cookies between caller and vendors.

## Deploy

Each site directory is a separate Vercel project with its own HTTPS origin. The three vendor projects each run one serverless function (`api/negotiate.js`, free tier) backed by `VENDOR_SEALED_SECRETS` (format in [`.env.example`](.env.example)). `./scripts/deploy-vercel.sh` runs `build:check`, pipes each vendor's secrets without printing, deploys all five projects, checks that each vendor desk refuses a bogus award, and runs `check_partner.mjs` (7/7) against the live origins.

## Limits, stated plainly

- The vendors are demo businesses with sample prices. Coupling rules reflect real venue, catering, and AV interactions (kitchen access, load-in time, room acoustics), while the dollar figures are illustrative demo data.
- Negotiation covers one facility round and one counter round, governed by fixed code on each vendor server. The demo defines two facilities (prep room, acoustic drapes) for one room.
- A partner's decline explains which private requirement the venue offer missed. Because the partner desk always fetches the offer from the fixed venue origin, a caller cannot vary offers to probe private thresholds. An earlier build accepted inline offers; an independent review forged a waiver that way, and inline offers are now ignored on every vendor server.
- A facility deal is held as two separate vendor holds, not one atomic transaction. A visitor could hold one half without the other; production use would require a joint booking commit.
- Range proofs intentionally disclose the floor's fixed $100 grid band and that the floor is at or below the counter. An earlier version tied the lower bound to the counter, allowing repeated queries to pin an exact floor; the bound is now fixed per item.
- Vendor desks are stateless. The hub enforces the single counter round; a caller bypassing the hub can re-query with altered claims, though concessions stay capped by a private margin share and never reach the floor.
- The venue cannot independently verify another vendor's surcharge amount. It accepts only surcharge codes its room can cause, capped at $500 each, and stays above its floor regardless.
- The Nash pick estimates each vendor's margin from public discount caps rather than hidden floors.
- Without a visitor key, no LLM runs; the no-key buttons execute the same cross-origin protocol steps on a fixed script.
- **Live LLM coverage so far:** full multi-agent runs used OpenRouter's free tier from 2026-12-10 to 2026-12-13 (`docs/evidence/live-llm-run/README.md`, $0); Mozilla Otari (`jdaiaiaiai@gmail.com`) was verified for authenticated model discovery (`GET /api/v1/models`, 370 models / 181 tool-capable), CORS preflight, live browser CSP auto-detection, an initial 86-token smoke completion (`chatcmpl-832c16fd52cef76d` on `openai/gpt-oss-120b`, `$0.000014`), and clean HTTP 402 handling at `$0.00` balance (`docs/evidence/live-otari-run/README.md`). Run 1 reached all 3 vendor consent cards (2 of 3 sealed quotes before the prompt fix in `f859c8c`). Run 3 got all 3 sealed quotes and the three-party facility deal on the AI path (HearthTable accepted, PulseStage declined), then hit OpenRouter's free daily quota after the counter cards were approved. Run 4 (2026-12-12) ran the counter round on the AI path (HarborHall countered $898, HearthTable no counter, PulseStage none), the lock, and PulseStage's hold. Run 4 found that the venue and catering holds could not go out on the AI path (token-carrying requests over 140 characters, hex digits read as phone numbers). Since then holds carry 16-character token references that each vendor checks, the hub re-checks holds a vendor agent placed, and the lock returns at once while the page asks the visitor to seal; all three token-carrying holds ran live on the keyless path. Run 5 (2026-12-13) then showed the facility deal, the counter round, the lock and holds at all three vendors on the AI path, each re-checked by the hub. Run 5 also showed two prompt gaps: the model needed one extra visitor message to send the holds after the lock, and it once asked the visitor to seal a receipt the page had already sealed. The lock result now tells the model to send `holdMessages` in the same turn and that the page asks for the seal, and the workspace state reports `receipt` as sealed by the visitor; unit tests cover these fields, but no model run has checked them yet. Runs 4 and 5 took their quotes from the keyless button because a free model with no credits gets about 50 calls a day.

## Architecture and visuals

![AccordMesh architecture](docs/media/architecture-1920x1080.png)

- **Architecture diagram:** [docs/media/architecture-1920x1080.png](docs/media/architecture-1920x1080.png)
- **Thumbnail (3:2):** [docs/media/thumbnail-1800x1200-3x2.png](docs/media/thumbnail-1800x1200-3x2.png)
- **Live screenshots:** [docs/screenshots/live-desktop-default-pareto.png](docs/screenshots/live-desktop-default-pareto.png), [docs/screenshots/live-desktop-counter-offer.png](docs/screenshots/live-desktop-counter-offer.png), [docs/screenshots/live-desktop-slider-flipped.png](docs/screenshots/live-desktop-slider-flipped.png)

## Demo video

- **Watch on YouTube (1:57, 1080p):** <https://youtu.be/IRXuUAEjMaE>
- **English captions:** [docs/media/accordmesh-demo.en.srt](docs/media/accordmesh-demo.en.srt). The cut opens with a 4.5 s visual hook, then shows the live five-origin keyless flow and the Run 5 AI-path evidence (three vendor holds, the hub's re-check and floor proofs, and a tampered receipt being caught).
