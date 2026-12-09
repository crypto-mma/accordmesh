# AccordMesh — the cheapest venue isn't the cheapest event

> An open agentic website for the Open Agentic Web Challenge (Cognizant AI Lab · Mozilla · MIT NANDA · AWS).
> Conforms to the Open Agentic Web minimum viable specification, MVP Profile 0.3. MIT licensed.

Planning a 30–80 person workshop with an independent venue, caterer and AV crew means three websites that cannot see each other. Their terms interact, and nobody adds them up for you:

- **HarborHall's Timber Loft** is the cheapest room. It has no kitchen, so **HearthTable Kitchen** must bring an insulated hotbox rig (**+$180**, 30 extra minutes to load in).
- Its brick walls echo, so **PulseStage AV** adds a directional mic and dampening pack (**+$240**, 20 more minutes).
- In the demo data, the Timber Loft is **$200 cheaper** than the Atrium Main Hall, but its cheapest whole event costs **$220 more** ($3,030 vs $2,810) and has a shorter free-cancellation window. You would only find out after three separate quotes.

A booking marketplace could work this out, but it takes a commission and owns the customer. **AccordMesh** does it in your browser instead. It asks each vendor's own agent on the vendor's own site, only after you approve each one. Code (not the AI) then adds up the knock-on costs and ranks all 27 combinations by what you care about. Your spending limit and private notes never leave the page.

## Try it

**Start here: <https://accordmesh-hub.vercel.app/>**

| Site | What it is | Agent network |
|---|---|---|
| <https://accordmesh-hub.vercel.app/> | AccordMesh: the planner's workspace (3 agents) | `https://accordmesh-hub.vercel.app/accord_steward` |
| <https://accordmesh-venue.vercel.app/> | HarborHall Loft, a venue (2 agents) | `https://accordmesh-venue.vercel.app/harborhall_venue` |
| <https://accordmesh-catering.vercel.app/> | HearthTable Kitchen, a caterer (2 agents) | `https://accordmesh-catering.vercel.app/hearthtable_catering` |
| <https://accordmesh-av.vercel.app/> | PulseStage AV, an AV crew (2 agents) | `https://accordmesh-av.vercel.app/pulsestage_av` |
| <https://accordmesh-rogue.vercel.app/> | A deliberately unlisted site the planner must refuse to contact | `https://accordmesh-rogue.vercel.app/shady_events` |

The vendors are demo businesses with sample data. Each runs on its own origin, so the browser enforces real CORS, per-origin consent and storage isolation between them.

**Two ways to use it**

1. **With your own model (the real agent experience).** In the assistant panel, connect OpenRouter (it offers free models), Otari, or any OpenAI-compatible key. Then just describe the event, for example *"40-person workshop on 21 January, vegan and halal options, wheelchair access, and I'd rather be able to cancel late."* The concierge delegates to two narrow agents. They ask each vendor's network (a consent card appears for each origin), and the arbiter code does the arithmetic. Your key goes only to the provider you chose; vendor networks run on your router in your browser and never receive it.
2. **No key at all.** Click **Ask the 3 vendors now**. It makes the same real cross-origin calls (consent cards, manifest and network fetches, signature checks, each vendor's action bridge) on a fixed script, without the AI. Use it to see the mechanics; use option 1 to see the agents.

## What happens, step by step

1. **Describe the event.** Guest count, date and needs form a short public request (at most 140 characters). Your budget limit and private note stay in the page's private context and are checked out of every outgoing request.
2. **Ask the vendors.** For each vendor origin, a consent card shows the destination and the exact request before anything is sent. Each vendor's bridge answers with its rooms, menus or rigs, its published discounts and its **coupling rules** (what it needs from the other vendors).
3. **Compare.** `@accordmesh/pareto-arbiter` applies the coupling rules to all 27 combinations, drops any that another beats on every count (cost, ease of cancelling, diet and access fit, local/low-waste), and suggests the best fit for your priority sliders. It is deterministic and runs in about a millisecond, so the sliders update live.
4. **Hold.** Holding a combination asks for your confirmation, then records a signed receipt. Each vendor's hold opens **on that vendor's own site**: you type your name and email there, and AccordMesh only gets back a hold reference.

## What is enforced, and by what

Claims here are limited to what the code does. Each is covered by the tests or the browser E2E below.

- **Consent before contact.** No request reaches a vendor before you allow its card (the E2E counts requests on each origin before and after).
- **Your private context stays local.** The budget figure is applied by code; the AI model is told only whether a budget is set and how many combinations fit, never the number. Every outgoing request is checked for the budget, the private note, emails, phone numbers and key-like strings. The no-key path does this before it sends anything. On the AI path the consent hook does it, so a request the model wrote that leaks is refused before the card is even shown. Vendors never receive `sly_data`.
- **Your key stays with your provider.** Peer networks run on the caller's router in the caller's browser (official runtime), so a vendor never gets the key. The browser E2E audits every request to the vendor origins (about 140 per run, 0 `Authorization` headers, 0 cookies). That run uses the no-key path, so it checks the cross-site plumbing, not a live model turn.
- **Vendor floors are not shipped.** Each vendor's reserve floor and salt live in a gitignored file used only at build time (`scripts/seal-vendor-terms.mjs`). The sites ship a salted SHA-256 commitment and the largest discount each item allows. Quotes depend only on date, headcount and published rules, so asking twice gets the same answer and there is nothing to probe. (Earlier commits in this repository shipped demo floors in client JS; those values are retired.)
- **Vendor identity is pinned, and fails closed.** Each vendor publishes a signed `/.well-known/agent-facts.json` covering its manifest and network. The planner checks the signature against a key thumbprint pinned at build time (`js/peer-key-pins.js`). If the document is missing, signed with another key or doesn't match the served files, that vendor is skipped and none of its quotes are used.
- **The runtime's own safety stops.** **Check the runtime's safety stops** calls the official runtime's guard functions (its network validator, cycle check, per-query call limits and peer-policy gate) with four bad inputs: a network that references a missing agent, a composition cycle, a fifth third-party call in one query, and the unlisted rogue origin. The drawer shows each refusal in the runtime's own words. The rogue origin receives 0 requests.
- **Receipts.** The receipt is a hash chain of each step, signed with a key generated in your browser for that session. It shows the record was not edited after signing. It is not a third-party notarisation.

## Built to be reused (MIT)

- **`@accordmesh/pareto-arbiter`** (`packages/pareto-arbiter/`): a zero-dependency ESM library for browsers and Node 22+. It covers coupled constraints across vendors, a 4-objective Pareto frontier, a weighted Nash bargaining pick, reserve commitments, the egress check, hash-chained receipts, and AgentFacts signing/verification with key pinning.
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

Each site directory is its own Vercel project, so each site gets a distinct HTTPS origin. `./scripts/deploy-vercel.sh` runs the build check, deploys the five projects and re-runs `check_partner.mjs` against the live origins.

## Limits, stated plainly

- The vendors are demo businesses with sample prices. The coupling rules are the kind real venues, caterers and AV crews quote (kitchen access, load-in time, room acoustics), but these numbers are illustrative.
- "Negotiation" here means asking each vendor for its published offers and discounts, then choosing across vendors. Vendors do not make counter-offers yet.
- Without a key, the agents do not run; the no-key button replays the protocol steps.

## Demo video

The YouTube link (under 2 minutes, narrated by the entrant) is added at submission. `docs/media/accordmesh-demo-1080p.mp4` is an earlier cut of the previous interface, kept for reference.
