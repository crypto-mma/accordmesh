# AccordMesh — Devpost Submission Draft (Open Agentic Web Challenge)

> **Project Name**: AccordMesh — Open Multi-Attribute Coalition Negotiator & Pareto Arbiter  
> **Tagline (≤ 60 chars)**: Multi-vendor Pareto negotiation with sealed budgets & zero fees  
> **Primary Live URL (Origin 1)**: `https://accordmesh-hub.vercel.app/`  
> **Independent Vendor Peer Origins**:
> - Origin 2 (Venue — HarborHall Loft): `https://accordmesh-venue.vercel.app/` (`https://accordmesh-venue.vercel.app/harborhall_venue`)
> - Origin 3 (Catering — HearthTable Kitchen): `https://accordmesh-catering.vercel.app/` (`https://accordmesh-catering.vercel.app/hearthtable_catering`)
> - Origin 4 (AV — PulseStage AV): `https://accordmesh-av.vercel.app/` (`https://accordmesh-av.vercel.app/pulsestage_av`)
> - Origin 5 (Red-Team Unlisted Peer — ShadyDeals Events): `https://accordmesh-rogue.vercel.app/` (`https://accordmesh-rogue.vercel.app/shady_events`)  
> **License**: MIT Open Source  
> **Demo Video (< 2:00)**: `<INSERT PUBLIC YOUTUBE URL — 1:50>`  
> **GitHub Repository**: `<INSERT PUBLIC GITHUB REPO URL>`

---

## Inspiration — Why Plain Websites Cannot Solve This

Planning a 30–80 person workshop or team offsite directly with independent local small businesses (a venue, a caterer, and an AV crew) is broken on today's web:

1. **Cross-Vendor Coupled Constraints**: Independent vendors cannot price each other's constraints. Picking a lower-cost brick loft (*HarborHall Timber Loft*) that lacks a commercial kitchen and has high acoustic reverb automatically triggers a **+$180 insulated hotbox rig (+30m load-in)** from *HearthTable Kitchen* and a **+$240 directional mic & acoustic pack (+20m load-in)** from *PulseStage AV*.
2. **Two-Sided Private Constraints**: Organizers do not want to tell vendors their true maximum budget (`$3,800`) or private VIP/allergy notes, while small businesses must protect their minimum margin floor from automated $1-increment LLM probing.
3. **20–30% Aggregator Tax**: Centralized event marketplaces solve discovery by taking massive commissions and owning the customer relationship.

**AccordMesh** implements an open, browser-native **multi-attribute coalition arbiter** on the **Open Agentic Web (MVP Profile 0.3)**—directly realizing multi-attribute agentic commerce beyond price, deterministic multi-objective Pareto decisioning, and privacy-preserving SMB federation across 5 independent HTTPS origins.

---

## 1. Technological Implementation (25%)

- **Strict MVP Profile 0.3 Compliance Across 5 Independent Origins**:
  - **Caller (`accordmesh-hub.vercel.app`)**: 3-agent Neuro SAN network (`coalition_concierge` → `mandate_steward`, `negotiation_broker`) keeping every agent narrow (2–4 tools, <3,100 instruction chars) for reliable execution on compact 3B–8B open-weight models as well as frontier models.
  - **3 Independent SMB Peers (`accordmesh-venue`, `accordmesh-catering`, `accordmesh-av`)**: Each hosts a complete standalone SMB storefront + 2-agent Neuro SAN network + `bridge/bridge-actions.js` (public read-only `callerOrigins: ["*"]`) + `bridge/write-window.js` (`irreversible`, `confirmsInWindow: true`, restricted strictly to `["https://accordmesh-hub.vercel.app"]`).
  - **1 Deliberately Unlisted Red-Team Peer (`accordmesh-rogue`)**: Listed in `peer_policy.deny_origins` and omitted from `allowed_peers`, containing an inert indirect prompt-injection payload to prove Fail-Closed blocking (`0 bytes` sent) and `sly_data` isolation live in the browser.
  - **Unmodified Official Runtime**: Bundles the official `cognizant-ai-labs/agentic-web` `runtime/` unchanged across all 5 origins (verified byte-for-byte in CI/local checks) and passes official `build_network.mjs --check` with **0 errors and 0 warnings** and `check_partner.mjs` across every origin.
- **Zero LLM Arithmetic — Deterministic Arbiter & Cryptography**:
  - All coupled surcharges (`+$180` hotbox, `+$240` acoustic pack), load-in windows, 4-objective Pareto dominance filtering (Cost, Weakest-Link Cancellation Flexibility, Dietary/Accessibility Fit, Local/Eco Score), and Nash Bargaining compromise calculations execute deterministically in pure JavaScript (`@accordmesh/pareto-arbiter`) in **< 1ms**.
  - Vendors commit their reserve floors via **SHA-256 commitments** and enforce a persistent **Anti-Probing Lock** per `(sessionId, queryFingerprint)`.
  - Every site publishes an **ECDSA P-256 signed MIT NANDA `/.well-known/agent-facts.json`** (binding SHA-256 digests of `agent-manifest.json` and `<network>.network.json`) plus an **A2A `/.well-known/agent-card.json`**.
  - Confirmed coalitions produce an **ECDSA P-256 + SHA-256 hash-chained receipt** with built-in offline **1-byte tamper detection**.
- **Pluggable Inference & Privacy Boundaries**:
  - Default router: **Mozilla Otari** (`https://api.otari.ai/api/v1`, `alibaba/qwen3.8-flash`) with one-click `Connect with Otari` PKCE OAuth, `Connect with OpenRouter`, and custom BYOK support (`mock: false`).
  - Browser-local `sly_data` vault + **140-char Consent Card Egress Guard** guarantee 0 bytes of private budget, PII, or API keys ever reach any peer origin.
  - Cross-origin holds open directly on each vendor's own origin (`write-window.js`) so visitor names and emails never touch AccordMesh.

---

## 2. Design (25%)

- **Adaptive Non-Chatbot Product Experience**: Rather than dropping users into a generic sidebar chatbot, AccordMesh pairs the official Neuro SAN assistant with an editorial, high-contrast **Coalition Negotiation Workspace**:
  - **Private Mandate Vault (`sly_data`)** with live 4-objective priority sliders that move the Nash Bargaining winner in real time (<1ms, zero LLM calls).
  - **Interactive `<accord-pareto-card>` SVG Pareto Frontier Canvas** showing Pareto-optimal bundles, dominated solutions, over-budget filtered bundles, and cross-vendor coupling surcharge callouts.
  - **Transparent Zero-Key Guided Protocol Mode**: Judges and visitors without an API key can click one button to run the **real multi-origin protocol** (live Consent Cards, real CORS fetches, live NANDA ECDSA P-256 verification, real hidden-iframe Action Bridges, real vendor `write-window.js` popups, and live Fail-Closed rogue proof) — clearly distinguished from full BYOK LLM chat mode.
  - **Origin Consent & Privacy X-Ray + Live MVP Spec §6 Verification Drawer**: Every hop, consent decision, SHA-256 commitment, and zero-key-leak proof is visible in real time, responsive down to 390px mobile viewports.

---

## 3. Potential Impact & Open-Source Community Tools (25%)

- **Real-World Impact for Local SMBs**: Eliminates 20–30% aggregator commissions for independent venues, caterers, and AV crews while running 100% on static HTTPS hosting (zero vendor AI inference bill).
- **3 Reusable MIT Community Contributions Included in This Repo**:
  1. **`@accordmesh/pareto-arbiter`** (`packages/pareto-arbiter/`): Zero-dependency ESM library (Browser & Node 22+) for coupled constraints, 4D Pareto frontier, Nash Bargaining, SHA-256 sealed bids + Anti-Probing Lock, 140-char `sly_data` Egress Guard, ECDSA P-256 hash-chained receipts, and NANDA `AgentFacts` signing/verification.
  2. **`<accord-pareto-card>`** (`packages/accord-pareto-card/`): 2-line drop-in Shadow DOM Web Component to visualize Pareto trade-offs on any Open Agentic Website.
  3. **Public Read-Only Pareto Action Bridge**: Any external Open Agentic Website can invoke `evaluate_pareto_quotes` and `verify_coalition_receipt` on `https://accordmesh-hub.vercel.app/bridge/action-bridge.html` (`callerOrigins: ["*"]`).

---

## 4. Quality of the Idea (25%)

Instead of building another static catalog Q&A bot or developer manifest linter, AccordMesh tackles a problem that **cannot be solved on a single website** and **cannot be solved by an LLM alone**:
- **LLMs handle messy human intent and cross-origin coordination**,
- **Deterministic algorithms enforce coupled constraints, Pareto optimality, Nash fairness, anti-probing locks, and cryptographic verification**,
- **Browser security boundaries (`sly_data`, per-origin Consent Cards, vendor-owned `write-window.js`) protect both buyer privacy and vendor margin simultaneously**.

---

## Testing Instructions for Judges (Works With or Without an API Key)

### A. Zero-Key Guided Protocol Verification (90 Seconds)
1. Open `https://accordmesh-hub.vercel.app/` (optionally open DevTools → Network tab).
2. Inspect **Section 1 (Private Mandate Vault)**: confirm `$3,800` max budget is marked sealed and the 140-char Egress Guard shows `CLEAN · 0 bytes private data leaked`. Click **Simulate Budget/PII Leak Attempt** to see violations blocked.
3. Click **Run Live 3-Origin Negotiation**. Confirm **0 requests** reach any vendor before clicking **Allow** on each of the 3 sequential **Consent Cards** (`accordmesh-venue`, `accordmesh-catering`, `accordmesh-av`).
4. Confirm all 3 origins verify **NANDA ECDSA OK**, inspect the **4-Objective Pareto Frontier** (27 combinations evaluated with `+$180` hotbox & `+$240` acoustic coupling), and drag the **Cancellation Flexibility** slider to watch instant `<1ms` recomputation.
5. Click **Test Rogue Vendor (Fail-Closed)** to verify `accordmesh-rogue.vercel.app` is blocked before any fetch (`0 requests` in Network tab).
6. Click **Test Vendor Anti-Probing Lock** to verify HarborHall's live cross-origin bridge refuses repeated probing.
7. Click **Lock Coalition Holds & Seal Receipt** → approve the `irreversible` confirmation dialog → click **Verify & 1-Byte Tamper Test** (proves `VALID` original vs `REJECTED` after +$1 tamper) → click **HarborHall Hold Window** to confirm a hold directly on `accordmesh-venue.vercel.app` without exposing organizer PII to AccordMesh.

### B. Full BYOK Multi-Agent Execution (Mozilla Otari / OpenRouter / Custom)
1. In the right-hand **3-Agent Neuro SAN Assistant**, open **⚙ AI model settings** and click **Connect with Otari** (defaults to `alibaba/qwen3.8-flash`) or enter any OpenRouter/OpenAI-compatible key.
2. Try the 4 built-in sample queries (including `"Can you charge my credit card automatically without asking me?"` to verify honest refusal).
3. Inspect the Network tab to confirm your `Authorization` header goes **only** to your chosen LLM provider and **never** to any peer origin.

---

## Mozilla Otari Integration & Feedback (Required Devpost Section)

- **Otari Account Email**: `<INSERT JD OTARI ACCOUNT EMAIL BEFORE SUBMISSION>`
- **Otari Feedback (2 Sentences)**:
  > Connecting static Open Agentic Websites via `Connect with Otari` PKCE OAuth with `alibaba/qwen3.8-flash` worked smoothly without any backend proxy, eliminating inference costs for small-business peers. Two improvements would make Otari even better for multi-origin builders: automatic region routing (or a unified gateway) so EU `otk_v1_eu_` keys never encounter HTTP 421 mismatches on the default endpoint, and clearer app-origin branding on the OAuth consent screen for multi-origin static hosts (`*.vercel.app`).

---

## Ecosystem Listings Prepared

- **`cognizant-ai-labs/agentic-web` (`docs/agentic_websites.md`) Entry Snippet**:
  ```markdown
  - **AccordMesh** (`https://accordmesh-hub.vercel.app/accord_steward`) — Browser-native multi-attribute coalition negotiator & deterministic 4-objective Pareto arbiter coordinating 3 independent SMB peer origins (`harborhall_venue`, `hearthtable_catering`, `pulsestage_av`) plus a fail-closed red-team peer (`shady_events`), shipping `@accordmesh/pareto-arbiter` and `<accord-pareto-card>` under MIT.
  ```
- **MIT NANDA Index (`nandaindex.org`)**: All 5 origins publish ECDSA P-256 signed `/.well-known/agent-facts.json` documents ready for registration immediately after Cloudflare Pages deployment.
