# `@accordmesh/pareto-arbiter`

Zero-dependency browser & Node.js 22+ ESM library for deterministic multi-vendor, multi-attribute coalition negotiation on the Open Agentic Web.

## Modules

- **`arbiter.js`** — Coupled cross-vendor constraints (e.g., venue without kitchen → catering hotbox `+$180`, venue high reverb → AV acoustic pack `+$240`), 4-objective Pareto frontier dominance filtering (Cost, Cancellation Flexibility, Dietary/Accessibility Fit, Sustainability), and a weighted Nash bargaining pick (the buyer's weighted score times each vendor's surplus over its committed floor estimate). Zero LLM arithmetic.
- **`sealed-bid.js`** — Salted SHA-256 reserve-floor commitments. `commitReserveTerms` runs where the floor is kept (a build step or a server) and returns only the commitment and the concession cap; `createCommittedQuote` builds quotes in public pages without ever seeing the floor. (`AntiProbingLedger` is a per-session request counter kept for server use; in a browser it is advisory only, since the caller picks the session ID.)
- **`pricing.js`** — One posted-price function (`priceQuote`) shared by the buyer's arbiter and each vendor's desk, so both sides compute the same number for the same date and headcount.
- **`counter-offer.js`** — One counter-offer round on knock-on costs. Buyer side: `planCounterRound` (which room causes costs at the other vendors, and the exact request), `acceptCounterOffers` (keep only counters that lower the buyer's own computed price, for the named room, with a token), `verifyRevealedFloor` (hash the revealed floor and salt and compare with the earlier commitment). Vendor side, server only: `answerKnockOnCost` (one counter per item, never below the floor, HMAC-bound to price, date and room; refuses to run if the server floor doesn't match the published commitment) and `awardAndReveal` (accept the posted price or a signed counter, then reveal; refuse anything else without revealing).
- **`vendor-desk.js`** — Runs a vendor's desk as one serverless function (`createVendorDesk(...).nodeHandler`, secrets from `VENDOR_SEALED_SECRETS`) and the same-origin browser call (`callVendorDesk`).
- **`receipt.js`** — WebCrypto ECDSA P-256 + SHA-256 hash-chained negotiation receipts with offline 1-byte tamper detection.
- **`egress-guard.js`** — 140-character Consent Card preview & `sly_data` PII/budget/API-key egress guard.
- **`agent-facts.js`** — `/.well-known/agent-facts.json` (NANDA-style) ECDSA P-256 signer and verifier with artifact digests. Pass `{ pinnedThumbprint }` to `verifyAgentFacts` to require a signing key the caller already trusts; without a pin a valid signature only shows the document is self-consistent.

## Quick Start

```js
import { runParetoArbiter, inspectEgressMessage } from "@accordmesh/pareto-arbiter";

const result = runParetoArbiter({
  venues,
  caterers,
  avProviders,
  mandate: {
    headcount: 40,
    date: "2027-01-21",
    maxBudget: 3800, // stays strictly local in sly_data
    dietaryRequirements: ["vegan", "halal"],
    requireWheelchair: true,
    requireLiveCaptions: true,
    weights: { cost: 0.35, flexibility: 0.25, fit: 0.25, eco: 0.15 },
  },
});

console.log(result.recommended.label, result.recommended.totalCost);
```

## License

MIT
