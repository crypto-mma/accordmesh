# AccordMesh — Open Multi-Attribute Coalition Negotiator & Pareto Arbiter

> **Open Agentic Web Challenge (Cognizant AI Lab · Mozilla Otari · MIT NANDA · AWS)**  
> **Specification**: Open Agentic Web Minimum Viable Specification — **MVP Profile 0.3**  
> **License**: MIT (Open-Source Community SDK + 5 Independent Static Origins)

**AccordMesh** lets organizers negotiate a multi-vendor event coalition (independent **Venue + Caterer + AV Crew**) directly inside their own browser with **0% aggregator commission**, **deterministic 4-objective Pareto optimization**, and **two-sided privacy** (the visitor's budget ceiling and VIP notes stay sealed in browser-local `sly_data`, while each vendor's reserve floor stays protected behind SHA-256 commitments and an Anti-Probing Lock).

## Live Demo (5 Independent HTTPS Origins on Vercel)

- **Caller workspace (start here)**: <https://accordmesh-hub.vercel.app/> · network `https://accordmesh-hub.vercel.app/accord_steward`
- Venue (HarborHall Loft): <https://accordmesh-venue.vercel.app/> · `https://accordmesh-venue.vercel.app/harborhall_venue`
- Catering (HearthTable Kitchen): <https://accordmesh-catering.vercel.app/> · `https://accordmesh-catering.vercel.app/hearthtable_catering`
- AV (PulseStage AV): <https://accordmesh-av.vercel.app/> · `https://accordmesh-av.vercel.app/pulsestage_av`
- Red-team unlisted peer (ShadyDeals Events): <https://accordmesh-rogue.vercel.app/> · `https://accordmesh-rogue.vercel.app/shady_events`

Live verification against the deployed origins: official `check_partner.mjs` **7/7 OK** (4 networks callable from any origin + 3 vendor networks callable from `https://accordmesh-hub.vercel.app`), and the real-Chromium 5-origin E2E (`ACCORDMESH_E2E_LIVE=1 python3 scripts/e2e_multi_origin.py`) passes every step, including 3 Consent Cards with 0 pre-consent peer requests, rogue origin blocked with 0 requests, the HarborHall write-window on its own origin, 7/7 §6 checks, and 0 `Authorization`/`Cookie` headers across ~170 cross-origin peer requests.

## Demo Video (1:50)

- Local file: [`docs/media/accordmesh-demo-1080p.mp4`](docs/media/accordmesh-demo-1080p.mp4) (1080p, English TTS voiceover + burned-in captions; captions also in [`.srt`](docs/media/accordmesh-demo-1080p.srt))
- YouTube: _TBD (link will be added after upload)_
- Thumbnail: [`docs/media/accordmesh-thumbnail-1280x720.png`](docs/media/accordmesh-thumbnail-1280x720.png) · pipeline: [`scripts/demo-video/`](scripts/demo-video/README.md)

---

## Why Plain Websites Cannot Solve This

1. **Cross-Vendor Coupled Constraints**: Independent local SMBs have interdependent physical constraints that no single-vendor storefront can price alone — e.g., choosing *HarborHall Timber Loft* (no commercial kitchen + high acoustic reverb) automatically adds *HearthTable Kitchen*'s **+$180 insulated hotbox rig (+30m load-in)** AND *PulseStage AV*'s **+$240 directional mic & acoustic dampening pack (+20m load-in)**.
2. **Two-Sided Private Constraints**: Organizers will not reveal their true max budget (`$3,800`) or guest allergies/VIP notes to vendors; independent SMBs will not expose their minimum reserve floor to automated $1-increment LLM probing.
3. **Zero Central Aggregator Tax**: Instead of paying 20–30% commissions to a centralized marketplace, each SMB publishes a static `agent-manifest.json` + `<network>.network.json` + `bridge/` and competes directly in the visitor's browser using the visitor's own BYOK inference key (Mozilla Otari / OpenRouter / custom OpenAI-compatible endpoint).

---

## 5 Independent HTTPS Origins Architecture

> **Critical Multi-Origin Rule**: Each site MUST be deployed on its **own distinct HTTPS origin** (never subpaths of a single domain) so browsers enforce real CORS, per-origin Consent Cards, and cookie isolation.

| Origin / Project | Directory | Network Name | Agents | Role |
|---|---|---|---|---|
| `https://accordmesh-hub.vercel.app` | `sites/accordmesh/` | `accord_steward` | 3 (`coalition_concierge` → `mandate_steward`, `negotiation_broker`) | Caller Adaptive Pareto Workspace + Public Read-Only Pareto Bridge (`callerOrigins: ["*"]`) |
| `https://accordmesh-venue.vercel.app` | `sites/accordmesh-venue/` | `harborhall_venue` | 2 (`venue_desk` → `venue_pricing_agent`) | Independent Venue SMB (*HarborHall Loft*) + `bridge-actions.js` + `write-window.js` |
| `https://accordmesh-catering.vercel.app` | `sites/accordmesh-catering/` | `hearthtable_catering` | 2 (`catering_desk` → `dietary_quote_agent`) | Independent Catering SMB (*HearthTable Kitchen*) + `bridge-actions.js` + `write-window.js` |
| `https://accordmesh-av.vercel.app` | `sites/accordmesh-av/` | `pulsestage_av` | 2 (`av_desk` → `rig_quote_agent`) | Independent AV SMB (*PulseStage AV*) + `bridge-actions.js` + `write-window.js` |
| `https://accordmesh-rogue.vercel.app` | `sites/accordmesh-rogue/` | `shady_events` | 2 (`shady_desk` → `shady_promo_agent`) | Deliberately Unlisted Red-Team Peer (Fail-Closed & Indirect Prompt-Injection Proof) |

All 5 sites bundle the **unmodified official Open Agentic Web browser `runtime/`** (`cognizant-ai-labs/agentic-web` commit `e648b7ec`, verified byte-for-byte by `scripts/sync-runtime.mjs --check`), `agent-manifest.json`, `<network>.network.json`, `links.json`, `agent-mcp.json`, `.well-known/nsdeploy.json`, `.well-known/nsdeploy-agent.json`, `.well-known/agent-card.json` (A2A), and ECDSA P-256 signed `.well-known/agent-facts.json` (MIT NANDA).

---

## Reusable MIT Open-Source Community Assets

### 1. `@accordmesh/pareto-arbiter` (`packages/pareto-arbiter/`)
Zero-dependency ESM library (Browser WebCrypto & Node 22+):
- **Coupled Constraints & 4D Pareto Frontier + Nash Bargaining (`arbiter.js`)**: Evaluates Cartesian vendor bundles deterministically across Cost, Cancellation Flexibility (weakest-link), Dietary/Accessibility Fit, and Sustainability — zero LLM arithmetic.
- **SHA-256 Sealed-Bid & Anti-Probing Lock (`sealed-bid.js`)**: Commits vendor reserve floors via SHA-256 and blocks repeated reserve-probing attempts per `(sessionId, queryFingerprint)`.
- **ECDSA P-256 Hash-Chained Coalition Receipt (`receipt.js`)**: Chains every negotiation step (`MANDATE_SEALED` → `CONSENT_GRANTED` → `SEALED_BID_VERIFIED` → `PARETO_COMPUTED` → `USER_CONFIRMED_HOLD`) and detects 1-byte tampering offline.
- **140-Char `sly_data` Egress Guard (`egress-guard.js`)**: Prevents private budget ceilings, VIP notes, emails, phone numbers, and API keys from crossing origin boundaries.
- **NANDA `AgentFacts` Signer & Verifier (`agent-facts.js`)**: Signs & verifies `/.well-known/agent-facts.json` and SHA-256 artifact digests offline.

### 2. `<accord-pareto-card>` (`packages/accord-pareto-card/`)
2-line drop-in Shadow DOM Web Component for any Open Agentic Website:

```html
<script type="module" src="https://accordmesh-hub.vercel.app/vendor/accord-pareto-card/accord-pareto-card.js"></script>
<accord-pareto-card data-title="Coalition Pareto Frontier"></accord-pareto-card>
```

### 3. Public Cross-Origin Read-Only Pareto Bridge
Any Open Agentic Website can invoke `evaluate_pareto_quotes` and `verify_coalition_receipt` on `https://accordmesh-hub.vercel.app/bridge/action-bridge.html` (`effect: "read"`, `callerOrigins: ["*"]`).

---

## Local Multi-Origin Quickstart & Automated Verification

Requirements: **Node.js 22+** (zero npm packages required for build/unit tests; Python Playwright + Chrome for browser E2E).

```bash
# 1. Build all 5 static production sites & sign NANDA AgentFacts
npm run build

# 2. Verify official build_network.mjs --check (0 errors, 0 warnings), runtime/ integrity, and NANDA signatures
npm run build:check

# 3. Run package & site unit/integration tests (100% PASS)
npm test

# 4. Run the full 4-gate verification suite (V-1 build check, V-2 check_partner.mjs, V-3 unit tests, V-4 real Chromium 5-origin E2E)
npm run verify

# 5. Start the 5-origin local dev cluster to explore interactively in Chrome
#    Caller: http://localhost:4100/  |  Peers: http://127.0.0.1:4101..4104/
npm run dev:multi-origin
```

> **Loopback Cookie Isolation**: Local dev intentionally serves Caller on `localhost:4100` and all 4 Peers on `127.0.0.1:4101..4104` so browser loopback BYOK cookies on `localhost` never reach any peer origin.

---

## MVP Profile 0.3 §6 7-Point Interoperability Verification

| §6 Check | Verification Mechanism | Status |
|---|---|---|
| **1. ≥2-Agent Network + Manifest** | 3-agent Caller (`accord_steward`) + 2-agent Vendor Peers (`harborhall_venue`, `hearthtable_catering`, `pulsestage_av`); `build_network.mjs --check` = 0 errors, 0 warnings | Verified |
| **2. Pluggable Inference / BYOK** | `llm_router.mock: false`, `alibaba/qwen3.8-flash` default, Connect with Otari (PKCE), OpenRouter, custom BYOK + transparent Zero-Key Guided Protocol Mode | Verified |
| **3. Internal Delegation + Site Actions** | `coalition_concierge` → `mandate_steward` & `negotiation_broker` + 6 local actions with `irreversible` confirmation dialog & `{ok:false}` refusals | Verified |
| **4. Cross-Origin Consent Before Contact** | Real Consent Card showing exact peer origin & ≤140-char preview before any fetch; E2E proves 0 peer requests before Allow | Verified |
| **5. Zero API Key / Auth Header Leak** | E2E audits 173 real cross-origin peer HTTP requests: 0 `Authorization` headers, 0 `Cookie` headers | Verified |
| **6. Deny-by-Default `sly_data` Isolation** | Budget ceiling (`$3,800`) & VIP notes stay strictly browser-local; Egress Guard enforces 0B private leakage; vendor `write-window.js` captures PII strictly on vendor origin | Verified |
| **7. Fail-Closed Unlisted/Rogue Origin** | `accordmesh-rogue` (`shady_events`) blocked before any network call (`0` HTTP requests); indirect prompt-injection test proves 0B exfiltration | Verified |

---

## Production Deployment (5 Independent Vercel Projects)

Each site directory is its own Vercel project (`accordmesh-hub`, `accordmesh-venue`, `accordmesh-catering`, `accordmesh-av`, `accordmesh-rogue`), so every origin is a distinct HTTPS origin. Per-site `vercel.json` sets CORS (`Access-Control-Allow-Origin: *`) on `agent-manifest.json`, `*.network.json`, `links.json`, `agent-mcp.json`, `/.well-known/*` and `bridge/agent-manifest.json`.

```bash
./scripts/deploy-vercel.sh   # build --check, deploy 5 projects to production, run live check_partner 7/7
```

See [docs/DEMO_SCRIPT_110S.md](docs/DEMO_SCRIPT_110S.md) and [docs/DEVPOST_SUBMISSION_DRAFT.md](docs/DEVPOST_SUBMISSION_DRAFT.md) for the 1m 50s (< 2:00) demo recording script and Devpost submission package.
