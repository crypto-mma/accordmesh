import assert from "node:assert/strict";
import test from "node:test";
import {
  AntiProbingLedger,
  MAX_CONSENT_PREVIEW_CHARS,
  appendReceiptEvent,
  buildSafePublicBrief,
  computeParetoFrontier,
  computeReserveCommitment,
  createReceiptChain,
  createSealedQuote,
  evaluateCoupledBundle,
  fingerprintQuery,
  generateSigningKeyPair,
  inspectEgressMessage,
  runParetoArbiter,
  signAgentFacts,
  signCoalitionReceipt,
  verifyAgentFacts,
  verifyCoalitionReceipt,
  verifyReserveCommitment,
} from "../src/index.js";

async function sampleQuotes() {
  const venues = [
    await createSealedQuote({
      vendorId: "harborhall",
      vendorName: "HarborHall Loft",
      vendorOrigin: "https://accordmesh-venue.vercel.app",
      itemId: "atrium-main",
      itemName: "Atrium Main Hall",
      listPrice: 1550,
      reserveFloor: 1300,
      salt: "hh-atrium-salt-01",
      concessionTiers: [
        { id: "wk", label: "Weekday", condition: "weekday", discountUsd: 120 },
        { id: "ec", label: "Early Commit", condition: "early_commit", discountUsd: 80 },
      ],
      coupling: { hasCommercialKitchen: true, acousticTreatmentNeeded: false, maxLoadInWindowMinutes: 120 },
      attributes: { maxCapacity: 80, wheelchairAccessible: true, freeCancelDays: 7, conditionalHoldHours: 48, ecoScore: 86 },
    }),
    await createSealedQuote({
      vendorId: "harborhall",
      vendorName: "HarborHall Loft",
      vendorOrigin: "https://accordmesh-venue.vercel.app",
      itemId: "timber-loft",
      itemName: "Timber Loft",
      listPrice: 1120,
      reserveFloor: 920,
      salt: "hh-timber-salt-02",
      concessionTiers: [
        { id: "wk", label: "Weekday", condition: "weekday", discountUsd: 100 },
        { id: "ec", label: "Early Commit", condition: "early_commit", discountUsd: 60 },
      ],
      coupling: { hasCommercialKitchen: false, acousticTreatmentNeeded: true, maxLoadInWindowMinutes: 110 },
      attributes: { maxCapacity: 60, wheelchairAccessible: true, freeCancelDays: 3, conditionalHoldHours: 24, ecoScore: 74 },
    }),
    await createSealedQuote({
      vendorId: "harborhall",
      vendorName: "HarborHall Loft",
      vendorOrigin: "https://accordmesh-venue.vercel.app",
      itemId: "courtyard-studio",
      itemName: "Courtyard Studio",
      listPrice: 1460,
      reserveFloor: 1200,
      salt: "hh-courtyard-salt-03",
      concessionTiers: [
        { id: "wk", label: "Weekday", condition: "weekday", discountUsd: 110 },
        { id: "eco", label: "Zero-Waste", condition: "eco_opt_in", discountUsd: 50 },
      ],
      coupling: { hasCommercialKitchen: true, acousticTreatmentNeeded: false, maxLoadInWindowMinutes: 120 },
      attributes: { maxCapacity: 55, wheelchairAccessible: true, freeCancelDays: 14, conditionalHoldHours: 72, ecoScore: 95 },
    }),
  ];

  const caterers = [
    await createSealedQuote({
      vendorId: "hearthtable",
      vendorName: "HearthTable Kitchen",
      vendorOrigin: "https://accordmesh-catering.vercel.app",
      itemId: "harvest-bistro",
      itemName: "Harvest Bistro Buffet",
      listPrice: 1380,
      reserveFloor: 1150,
      salt: "ht-harvest-salt-01",
      concessionTiers: [
        { id: "wk", label: "Weekday", condition: "weekday", discountUsd: 90 },
        { id: "co", label: "Coalition", condition: "bundle_coalition", discountUsd: 60 },
      ],
      coupling: { loadInMinutes: 45, noKitchenHotboxSurcharge: 180, noKitchenSetupPenaltyMinutes: 30 },
      attributes: { dietaryOptions: ["vegan", "halal", "gluten-free", "nut-free"], dietaryQualityScore: 0.96, freeCancelDays: 10, conditionalHoldHours: 48, ecoScore: 94 },
    }),
    await createSealedQuote({
      vendorId: "hearthtable",
      vendorName: "HearthTable Kitchen",
      vendorOrigin: "https://accordmesh-catering.vercel.app",
      itemId: "essential-boxes",
      itemName: "Essential Bento Boxes",
      listPrice: 1060,
      reserveFloor: 890,
      salt: "ht-bento-salt-02",
      concessionTiers: [
        { id: "wk", label: "Weekday", condition: "weekday", discountUsd: 70 },
      ],
      coupling: { loadInMinutes: 30, noKitchenHotboxSurcharge: 180, noKitchenSetupPenaltyMinutes: 30 },
      attributes: { dietaryOptions: ["vegan", "halal"], dietaryQualityScore: 0.82, freeCancelDays: 5, conditionalHoldHours: 24, ecoScore: 76 },
    }),
    await createSealedQuote({
      vendorId: "hearthtable",
      vendorName: "HearthTable Kitchen",
      vendorOrigin: "https://accordmesh-catering.vercel.app",
      itemId: "chef-tasting",
      itemName: "Seasonal Chef Table",
      listPrice: 1890,
      reserveFloor: 1600,
      salt: "ht-chef-salt-03",
      concessionTiers: [
        { id: "co", label: "Coalition", condition: "bundle_coalition", discountUsd: 100 },
      ],
      coupling: { loadInMinutes: 60, noKitchenHotboxSurcharge: 180, noKitchenSetupPenaltyMinutes: 30 },
      attributes: { dietaryOptions: ["vegan", "halal", "gluten-free", "nut-free"], dietaryQualityScore: 0.99, freeCancelDays: 14, conditionalHoldHours: 72, ecoScore: 98 },
    }),
  ];

  const avProviders = [
    await createSealedQuote({
      vendorId: "pulsestage",
      vendorName: "PulseStage AV",
      vendorOrigin: "https://accordmesh-av.vercel.app",
      itemId: "clarity-pro",
      itemName: "Clarity Pro + Live Captions",
      listPrice: 920,
      reserveFloor: 760,
      salt: "ps-clarity-salt-01",
      concessionTiers: [
        { id: "wk", label: "Weekday", condition: "weekday", discountUsd: 70 },
        { id: "ec", label: "Early Commit", condition: "early_commit", discountUsd: 50 },
      ],
      coupling: { loadInMinutes: 50, highReverbAcousticKitSurcharge: 240, highReverbSetupPenaltyMinutes: 20 },
      attributes: { liveCaptions: true, recordingIncluded: true, freeCancelDays: 10, conditionalHoldHours: 48, ecoScore: 88 },
    }),
    await createSealedQuote({
      vendorId: "pulsestage",
      vendorName: "PulseStage AV",
      vendorOrigin: "https://accordmesh-av.vercel.app",
      itemId: "core-pa",
      itemName: "Core PA + Wireless Mics",
      listPrice: 640,
      reserveFloor: 520,
      salt: "ps-core-salt-02",
      concessionTiers: [
        { id: "wk", label: "Weekday", condition: "weekday", discountUsd: 40 },
      ],
      coupling: { loadInMinutes: 35, highReverbAcousticKitSurcharge: 240, highReverbSetupPenaltyMinutes: 20 },
      attributes: { liveCaptions: false, recordingIncluded: true, freeCancelDays: 7, conditionalHoldHours: 24, ecoScore: 82 },
    }),
    await createSealedQuote({
      vendorId: "pulsestage",
      vendorName: "PulseStage AV",
      vendorOrigin: "https://accordmesh-av.vercel.app",
      itemId: "broadcast-suite",
      itemName: "Broadcast Hybrid Suite",
      listPrice: 1280,
      reserveFloor: 1080,
      salt: "ps-broadcast-salt-03",
      concessionTiers: [
        { id: "co", label: "Coalition", condition: "bundle_coalition", discountUsd: 80 },
      ],
      coupling: { loadInMinutes: 70, highReverbAcousticKitSurcharge: 240, highReverbSetupPenaltyMinutes: 20 },
      attributes: { liveCaptions: true, recordingIncluded: true, freeCancelDays: 14, conditionalHoldHours: 72, ecoScore: 90 },
    }),
  ];

  return { venues, caterers, avProviders };
}

test("Coupled constraints add +$180 hotbox and +$240 acoustic surcharges deterministically", async () => {
  const { venues, caterers, avProviders } = await sampleQuotes();
  const timberLoft = venues[1]; // no kitchen + high reverb
  const harvest = caterers[0];
  const clarity = avProviders[0];

  const bundle = evaluateCoupledBundle({
    venue: timberLoft,
    catering: harvest,
    av: clarity,
    mandate: {
      headcount: 40,
      date: "2027-01-21",
      maxBudget: 3800,
      dietaryRequirements: ["vegan", "halal"],
      requireWheelchair: true,
      requireLiveCaptions: true,
    },
  });

  assert.equal(bundle.couplingSurcharge, 420);
  assert.equal(bundle.couplingAdjustments.length, 2);
  assert.equal(bundle.couplingAdjustments[0].code, "NO_KITCHEN_HOTBOX");
  assert.equal(bundle.couplingAdjustments[0].amountUsd, 180);
  assert.equal(bundle.couplingAdjustments[1].code, "HIGH_REVERB_ACOUSTIC_PACK");
  assert.equal(bundle.couplingAdjustments[1].amountUsd, 240);
  assert.equal(bundle.totalCost, bundle.negotiatedBaseTotal + 420);
});

test("Pareto frontier eliminates dominated bundles and responds to weight shifts deterministically", async () => {
  const { venues, caterers, avProviders } = await sampleQuotes();

  const costFocused = runParetoArbiter({
    venues,
    caterers,
    avProviders,
    mandate: {
      headcount: 40,
      date: "2027-01-21",
      maxBudget: 3800,
      dietaryRequirements: ["vegan", "halal"],
      requireWheelchair: true,
      requireLiveCaptions: true,
      weights: { cost: 0.7, flexibility: 0.1, fit: 0.1, eco: 0.1 },
    },
  });

  const flexFocused = runParetoArbiter({
    venues,
    caterers,
    avProviders,
    mandate: {
      headcount: 40,
      date: "2027-01-21",
      maxBudget: 3800,
      dietaryRequirements: ["vegan", "halal"],
      requireWheelchair: true,
      requireLiveCaptions: true,
      weights: { cost: 0.1, flexibility: 0.65, fit: 0.15, eco: 0.1 },
    },
  });

  assert.equal(costFocused.summary.totalEvaluated, 27);
  assert.ok(costFocused.frontier.length >= 2, "Expected multiple Pareto-optimal bundles");
  assert.ok(costFocused.dominated.length > 0, "Expected dominated bundles filtered out");
  assert.ok(costFocused.infeasible.length > 0, "Expected over-budget bundles filtered out");
  assert.ok(costFocused.recommended.totalCost <= 3800);
  assert.ok(flexFocused.recommended.totalCost <= 3800);
  assert.ok(
    flexFocused.recommended.objectives.flexibility >= costFocused.recommended.objectives.flexibility,
    "Raising flexibility weight must not reduce recommended flexibility",
  );
  // Check Pareto frontier invariants: no frontier bundle dominates another frontier bundle
  const recomputed = computeParetoFrontier(costFocused.frontier);
  assert.equal(recomputed.dominated.length, 0);
});

test("SHA-256 sealed-bid reserve commitment verifies honestly and rejects tampered floors", async () => {
  const commitment = await computeReserveCommitment({
    vendorId: "harborhall",
    itemId: "atrium-main",
    reserveFloor: 1300,
    salt: "secret-salt-abc",
  });
  assert.equal(commitment.length, 64);

  const valid = await verifyReserveCommitment({
    vendorId: "harborhall",
    itemId: "atrium-main",
    reserveFloor: 1300,
    salt: "secret-salt-abc",
    commitment,
  });
  assert.equal(valid, true);

  const tampered = await verifyReserveCommitment({
    vendorId: "harborhall",
    itemId: "atrium-main",
    reserveFloor: 1299,
    salt: "secret-salt-abc",
    commitment,
  });
  assert.equal(tampered, false);
});

test("Anti-probing lock blocks repeated reserve-floor probing for identical query fingerprint", async () => {
  const ledger = new AntiProbingLedger({ maxAttemptsPerFingerprint: 1 });
  const fp = await fingerprintQuery({ vendorId: "harborhall", date: "2027-01-21", headcount: 40, tier: "atrium-main" });

  const first = ledger.recordAttempt({ sessionId: "sess-1", queryFingerprint: fp, proposedPrice: 1350 });
  assert.equal(first.ok, true);
  assert.equal(first.blocked, false);

  const second = ledger.recordAttempt({ sessionId: "sess-1", queryFingerprint: fp, proposedPrice: 1349 });
  assert.equal(second.ok, false);
  assert.equal(second.blocked, true);
  assert.match(second.reason, /Anti-probing lock/i);
  assert.equal(ledger.blockedLog.length, 1);
});

test("ECDSA P-256 hash-chained receipt verifies cleanly and catches 1-byte tampering", async () => {
  const keyPair = await generateSigningKeyPair();
  const chain = createReceiptChain({ sessionId: "demo-session-1" });
  await appendReceiptEvent(chain, {
    type: "MANDATE_SEALED",
    origin: "https://accordmesh-hub.vercel.app",
    summary: "Private budget and weights sealed inside local sly_data",
    payload: { headcount: 40 },
  });
  await appendReceiptEvent(chain, {
    type: "CONSENT_GRANTED",
    origin: "https://accordmesh-venue.vercel.app",
    summary: "Visitor allowed cross-origin call to HarborHall Loft",
    payload: { previewChars: 112 },
  });
  await appendReceiptEvent(chain, {
    type: "PARETO_COMPUTED",
    origin: "https://accordmesh-hub.vercel.app",
    summary: "27 combinations evaluated -> 4 Pareto optimal bundles",
    payload: { recommendedTotalCost: 3420 },
  });

  const receipt = await signCoalitionReceipt(chain, keyPair, {
    bundleSummary: { bundleId: "courtyard-studio__harvest-bistro__clarity-pro", totalCost: 3420 },
    holdReferences: [{ vendor: "HarborHall Loft", holdRef: "HH-2027-8812" }],
    egressLeakedBytes: 0,
  });

  const verified = await verifyCoalitionReceipt(receipt);
  assert.equal(verified.valid, true);
  assert.equal(verified.verifiedEvents, 3);

  // 1-byte tamper in bundle price
  const tamperedPrice = structuredClone(receipt);
  tamperedPrice.bundleSummary.totalCost = 3421;
  const tamperedPriceResult = await verifyCoalitionReceipt(tamperedPrice);
  assert.equal(tamperedPriceResult.valid, false);

  // 1-byte tamper inside an event summary
  const tamperedEvent = structuredClone(receipt);
  tamperedEvent.events[1].summary = tamperedEvent.events[1].summary.replace("Loft", "Lof!");
  const tamperedEventResult = await verifyCoalitionReceipt(tamperedEvent);
  assert.equal(tamperedEventResult.valid, false);
  assert.equal(tamperedEventResult.failedAt, "event[1].eventHash");
});

test("140-char PII & Budget Egress Guard blocks budget ceilings, VIP notes, emails, and API keys", () => {
  const privateVault = {
    maxBudget: 3800,
    contactName: "Jordan Patel",
    vipNotes: "Keynote speaker Dr. Nakamura has peanut anaphylaxis",
  };

  const safeBrief = buildSafePublicBrief({
    headcount: 40,
    date: "2027-01-21",
    dietaryRequirements: ["vegan", "halal"],
    requireWheelchair: true,
    requireLiveCaptions: true,
  });
  assert.ok(safeBrief.length <= MAX_CONSENT_PREVIEW_CHARS);
  const cleanCheck = inspectEgressMessage(safeBrief, privateVault);
  assert.equal(cleanCheck.clean, true);
  assert.equal(cleanCheck.leakedBytes, 0);

  const leakyBudget = inspectEgressMessage("Need venue for 40 people, our ceiling is $3,800.", privateVault);
  assert.equal(leakyBudget.clean, false);
  assert.ok(leakyBudget.violations.some((v) => v.code === "PRIVATE_BUDGET_LEAK"));

  const leakyPii = inspectEgressMessage("Quote for 40 guests, contact jordan@acme.io or Dr. Nakamura.", privateVault);
  assert.equal(leakyPii.clean, false);
  assert.ok(leakyPii.violations.some((v) => v.code === "PII_EMAIL"));
  assert.ok(leakyPii.violations.some((v) => v.code === "PRIVATE_VIP_NOTE_LEAK"));

  const leakyKey = inspectEgressMessage("Quote with key otk_v1_abcdef123456", privateVault);
  assert.equal(leakyKey.clean, false);
  assert.ok(leakyKey.violations.some((v) => v.code === "CREDENTIAL_LEAK"));

  const tooLong = inspectEgressMessage("a".repeat(145), privateVault);
  assert.equal(tooLong.clean, false);
  assert.ok(tooLong.violations.some((v) => v.code === "EXCEEDS_CONSENT_PREVIEW"));
});

test("NANDA AgentFacts signer & verifier detects artifact modification", async () => {
  const keyPair = await generateSigningKeyPair();
  const artifacts = {
    "agent-manifest.json": JSON.stringify({ brand: "AccordMesh" }),
    "accord_steward.network.json": JSON.stringify({ max_steps: 12 }),
  };

  const facts = await signAgentFacts({
    agentId: "nanda:accordmesh-hub.vercel.app/accord_steward",
    brand: "AccordMesh Coalition Negotiator",
    origin: "https://accordmesh-hub.vercel.app",
    networkName: "accord_steward",
    networkUrl: "https://accordmesh-hub.vercel.app/accord_steward",
    capabilities: ["pareto-arbiter", "sealed-bid-verification"],
    artifacts,
  }, keyPair);

  const ok = await verifyAgentFacts(facts, artifacts);
  assert.equal(ok.valid, true);

  const tampered = await verifyAgentFacts(facts, {
    ...artifacts,
    "agent-manifest.json": JSON.stringify({ brand: "AccordMesh!" }),
  });
  assert.equal(tampered.valid, false);
  assert.match(tampered.reason, /SHA-256 mismatch/);
});
