# `@accordmesh/pareto-arbiter`

Zero-dependency browser & Node.js 22+ ESM library for deterministic multi-vendor, multi-attribute coalition negotiation on the Open Agentic Web.

## Modules

- **`arbiter.js`** — Coupled cross-vendor constraints (e.g., venue without kitchen → catering hotbox `+$180`, venue high reverb → AV acoustic pack `+$240`), 4-objective Pareto frontier dominance filtering (Cost, Cancellation Flexibility, Dietary/Accessibility Fit, Sustainability), and a weighted Nash bargaining pick (the buyer's weighted score times each vendor's surplus over its committed floor estimate). Zero LLM arithmetic.
- **`sealed-bid.js`** — Salted SHA-256 reserve-floor commitments, plus two hash chains per item (`commitFloorChains`) for range proofs: `proveFloorAtLeast` / `proveFloorAtMost` (vendor side) and `verifyFloorAtLeast` / `verifyFloorAtMost` (anyone) show "floor ≥ L" or "floor ≤ P" without revealing the floor. `commitReserveTerms` runs where the floor is kept (a build step or a server) and returns only the commitment and the concession cap; `createCommittedQuote` builds quotes in public pages without ever seeing the floor. (`AntiProbingLedger` is a per-session request counter kept for server use; in a browser it is advisory only, since the caller picks the session ID.)
- **`pricing.js`** — One posted-price function (`priceQuote`) shared by the buyer's arbiter and each vendor's desk, so both sides compute the same number for the same date and headcount.
- **`counter-offer.js`** — One counter-offer round on knock-on costs. Buyer side: `planCounterRound` (which room causes costs at the other vendors, and the exact request), `acceptCounterOffers` (async; keep only counters that lower the buyer's own computed price, for the named room, with a token and a range proof that verifies against the quote's chains), `verifyAwardProof` (check the award's "floor ≤ agreed price" witness). Vendor side, server only: `answerKnockOnCost` (one counter per item, always above the floor and at most a private share of the room above it, duplicate claims merged, HMAC-bound to price, date and room, with a proof that the floor lies between a fixed $100 grid line and the counter; refuses to run if the server floor doesn't match the published commitment and chains) and `awardWithProof` (accept exactly the posted price or a signed counter and prove the floor is at or below it; refuse anything else; never send the floor).
- **`facility-swap.js`** — A three-party, non-price deal that removes a knock-on cost. Buyer side: `planFacilityRound`, `describeFacilityRequest`, `acceptFacilityDeals` (keep a deal only if the partner's waiver names the venue's offer hash and the saving beats the fee). Vendor side, server only: `offerFacilities` (venue: HMAC-signed offers from private facility terms, `contingentOn` a partner dropping a named charge), `considerFacilityOffer` (partner: fetch the offer from the venue's desk by hash reference, check it against private needs, return a waiver bound to that hash or decline), and `checkFacilityToken` / `checkWaiverToken` at hold time. The arbiter takes accepted deals as `facilityDeals`.
- **`vendor-desk.js`** — Runs a vendor's desk as one serverless function (`createVendorDesk(...).nodeHandler`, secrets from `VENDOR_SEALED_SECRETS`; ops `counter`, `award`, `facility`, `consider`; `venueOfferFetcher` for the partner's server-to-server check) and the same-origin browser call (`callVendorDesk`).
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
