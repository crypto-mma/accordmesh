# `@accordmesh/pareto-arbiter`

Zero-dependency browser & Node.js 22+ ESM library for deterministic multi-vendor, multi-attribute coalition negotiation on the Open Agentic Web.

## Modules

- **`arbiter.js`** — Coupled cross-vendor constraints (e.g., venue without kitchen → catering hotbox `+$180`, venue high reverb → AV acoustic pack `+$240`), 4-objective Pareto frontier dominance filtering (Cost, Cancellation Flexibility, Dietary/Accessibility Fit, Sustainability), and Nash Bargaining compromise solver. Zero LLM arithmetic.
- **`sealed-bid.js`** — SHA-256 reserve-floor commitments and an `AntiProbingLedger` that blocks $1-increment reserve-floor probing attacks.
- **`receipt.js`** — WebCrypto ECDSA P-256 + SHA-256 hash-chained negotiation receipts with offline 1-byte tamper detection.
- **`egress-guard.js`** — 140-character Consent Card preview & `sly_data` PII/budget/API-key egress guard.
- **`agent-facts.js`** — MIT NANDA `/.well-known/agent-facts.json` WebCrypto ECDSA P-256 signer and offline artifact digest verifier.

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
