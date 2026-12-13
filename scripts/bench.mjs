// Reproducible verification of every reported AccordMesh number.
// Reads only local demo catalogs, deterministic arbiter code, and the recorded
// 2026-12-10 live LLM trace (zero external network or LLM calls).
// Usage: npm run bench

import { existsSync } from "node:fs";
import { readFile } from "node:fs/promises";
import { performance } from "node:perf_hooks";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { gunzipSync } from "node:zlib";
import {
  acceptCounterOffers,
  acceptFacilityDeals,
  planCounterRound,
  planFacilityRound,
  runParetoArbiter,
} from "../packages/pareto-arbiter/src/index.js";
import { VenueStore } from "../sites/accordmesh-venue/js/store.js";
import { CateringStore } from "../sites/accordmesh-catering/js/store.js";
import { AvStore } from "../sites/accordmesh-av/js/store.js";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

const DEFAULT_MANDATE = {
  headcount: 40,
  date: "2027-01-21",
  dietaryRequirements: ["vegan", "halal"],
  requireWheelchair: true,
  requireLiveCaptions: true,
  requireRecording: true,
  strictAccessibility: false,
  maxBudget: 3800,
  weights: { cost: 35, flexibility: 25, fit: 25, eco: 15 },
};

const [venueQ, cateringQ, avQ] = await Promise.all([
  new VenueStore().issueSealedQuotes({ date: DEFAULT_MANDATE.date, headcount: DEFAULT_MANDATE.headcount }),
  new CateringStore().issueSealedQuotes({ date: DEFAULT_MANDATE.date, headcount: DEFAULT_MANDATE.headcount }),
  new AvStore().issueSealedQuotes({ date: DEFAULT_MANDATE.date, headcount: DEFAULT_MANDATE.headcount }),
]);

const arbiterInput = {
  venues: venueQ.quotes,
  caterers: cateringQ.quotes,
  avProviders: avQ.quotes,
  mandate: DEFAULT_MANDATE,
};

for (let i = 0; i < 10; i += 1) runParetoArbiter(arbiterInput);

const samples = 200;
const timingsMs = [];
let baseline;
for (let i = 0; i < samples; i += 1) {
  const t0 = performance.now();
  baseline = runParetoArbiter(arbiterInput);
  timingsMs.push(performance.now() - t0);
}
timingsMs.sort((a, b) => a - b);
const avgMs = timingsMs.reduce((sum, v) => sum + v, 0) / timingsMs.length;
const p50Ms = timingsMs[Math.floor(timingsMs.length * 0.5)];
const p95Ms = timingsMs[Math.floor(timingsMs.length * 0.95)];

const cheapestFor = (res, roomId) => res.allBundles
  .filter((b) => b.feasible && b.components.venue.itemId === roomId)
  .sort((a, b) => a.totalCost - b.totalCost)[0];

const loftBase = cheapestFor(baseline, "timber-loft");
const atriumBase = cheapestFor(baseline, "atrium-main");

const output = {
  mode: "deterministic_demo_catalog_and_recorded_trace",
  arbiterLatency: {
    samples,
    avgMs: Number(avgMs.toFixed(3)),
    p50Ms: Number(p50Ms.toFixed(3)),
    p95Ms: Number(p95Ms.toFixed(3)),
  },
  baselineQuotes: {
    totalCombinations: baseline.summary.totalEvaluated,
    feasibleCount: baseline.summary.feasibleCount,
    frontierCount: baseline.summary.frontierCount,
    dominatedCount: baseline.summary.dominatedCount,
    infeasibleCount: baseline.summary.infeasibleCount,
    timberLoftRoomUsd: loftBase.components.venue.negotiatedPrice,
    atriumRoomUsd: atriumBase.components.venue.negotiatedPrice,
    roomPriceGapUsd: atriumBase.components.venue.negotiatedPrice - loftBase.components.venue.negotiatedPrice,
    timberLoftCouplingSurchargeUsd: loftBase.couplingSurcharge,
    timberLoftCheapestEventUsd: loftBase.totalCost,
    atriumCheapestEventUsd: atriumBase.totalCost,
    wholeEventPenaltyUsd: loftBase.totalCost - atriumBase.totalCost,
    timberLoftFreeCancelDays: loftBase.minFreeCancelDays,
    atriumFreeCancelDays: atriumBase.minFreeCancelDays,
    recommendedBundle: baseline.recommended.label,
    recommendedTotalUsd: baseline.recommended.totalCost,
  },
};

const secretsPath = path.join(ROOT, ".vendor-secrets.json");
if (existsSync(secretsPath)) {
  const { deskSecretsFor } = await import("./seal-vendor-terms.mjs");
  const { desk: venueDesk } = await import("../sites/accordmesh-venue/api/negotiate.js");
  const { desk: cateringDesk } = await import("../sites/accordmesh-catering/api/negotiate.js");
  const { desk: avDesk } = await import("../sites/accordmesh-av/api/negotiate.js");
  const allSecrets = JSON.parse(await readFile(secretsPath, "utf8"));
  const vSec = deskSecretsFor(allSecrets, "harborhall");
  const cSec = deskSecretsFor(allSecrets, "hearthtable");
  const aSec = deskSecretsFor(allSecrets, "pulsestage");

  const fPlan = planFacilityRound(baseline, DEFAULT_MANDATE);
  const vOffer = (await venueDesk.handle({ op: "facility", args: fPlan.request }, vSec)).json;
  const fetchVenueOffer = async (req) => (await venueDesk.handle({ op: "facility", args: req }, vSec)).json;
  const fAnswers = [];
  for (const offer of vOffer.offers || []) {
    const ref = { venueItemId: offer.venueItemId, date: offer.date, headcount: offer.headcount, code: offer.code, offerHash: offer.offerHash };
    const desk = offer.contingentOn.role === "catering" ? cateringDesk : avDesk;
    const sec = offer.contingentOn.role === "catering" ? cSec : aSec;
    fAnswers.push((await desk.handle({ op: "consider", args: ref }, sec, { fetchVenueOffer })).json);
  }
  const fRes = await acceptFacilityDeals({
    plan: fPlan,
    offers: vOffer.offers || [],
    answers: fAnswers,
    partnerQuotes: { catering: cateringQ.quotes, av: avQ.quotes },
  });
  const afterDeal = runParetoArbiter({ ...arbiterInput, facilityDeals: fRes.deals });
  const cPlan = planCounterRound(afterDeal, DEFAULT_MANDATE);
  const counters = [];
  for (const [desk, sec, quotes] of [
    [venueDesk, vSec, venueQ.quotes],
    [cateringDesk, cSec, cateringQ.quotes],
    [avDesk, aSec, avQ.quotes],
  ]) {
    const ans = (await desk.handle({ op: "counter", args: cPlan.request }, sec)).json;
    const accepted = await acceptCounterOffers({ answer: ans, quotes, plan: cPlan, mandate: DEFAULT_MANDATE });
    counters.push(...accepted.kept);
  }
  const afterCounter = runParetoArbiter({ ...arbiterInput, facilityDeals: fRes.deals, counterOffers: counters });
  const loftAfter = cheapestFor(afterCounter, "timber-loft");
  const loftCounter = counters.find((c) => c.itemId === "timber-loft");

  output.negotiatedDemo = {
    facilityDealsAccepted: fRes.deals.length,
    facilityOffersDeclined: fRes.declined.length,
    facilityFeeUsd: fRes.deals[0]?.facilityFeeUsd ?? null,
    facilityWaivedUsd: fRes.deals[0]?.waivedUsd ?? null,
    facilityNetSavingUsd: fRes.deals[0]?.netSavingUsd ?? null,
    timberLoftPostedUsd: loftCounter?.postedPriceUsd ?? null,
    timberLoftCounterUsd: loftCounter?.counterPriceUsd ?? null,
    timberLoftFloorBandUsd: loftCounter ? [loftCounter.floorAtLeastUsd, loftCounter.counterPriceUsd] : null,
    timberLoftEventBeforeUsd: loftBase.totalCost,
    timberLoftEventAfterUsd: loftAfter.totalCost,
    totalReductionUsd: loftBase.totalCost - loftAfter.totalCost,
    cheaperThanAtriumByUsd: atriumBase.totalCost - loftAfter.totalCost,
    recommendedBundleAfter: afterCounter.recommended.label,
    recommendedTotalAfterUsd: afterCounter.recommended.totalCost,
  };
} else {
  output.negotiatedDemo = {
    note: "Vendor floors are gitignored and live only on each vendor Vercel server. Reproduce the live negotiated figures with: ACCORDMESH_E2E_LIVE=1 python3 scripts/e2e_multi_origin.py",
  };
}

// Summarize each recorded live LLM trace. costUsd is the sum the provider reported per call.
for (const [key, file] of [["recordedLiveLlmRun1", "run1-trace.json.gz"], ["recordedLiveLlmRun3", "run3-trace.json.gz"], ["recordedLiveLlmRun4", "run4-trace.json.gz"], ["recordedLiveLlmRun5", "run5-trace.json.gz"]]) {
  const tracePath = path.join(ROOT, "docs", "evidence", "live-llm-run", file);
  if (!existsSync(tracePath)) continue;
  const trace = JSON.parse(gunzipSync(await readFile(tracePath)).toString("utf8"));
  const modelCalls = trace.events.filter((e) => e.phase === "end" && e.kind === "model_call");
  const byOrigin = {};
  let totalTokens = 0;
  let costUsd = 0;
  let verifiedReal = 0;
  const models = new Set();
  for (const ev of modelCalls) {
    byOrigin[ev.origin] = (byOrigin[ev.origin] || 0) + 1;
    totalTokens += ev.usage?.total_tokens || 0;
    costUsd += ev.usage?.cost || 0;
    if (ev.verifiedReal) verifiedReal += 1;
    if (ev.model) models.add(ev.model);
  }
  const vendorTools = trace.events
    .filter((e) => e.phase === "end" && e.kind === "tool" && /^website_(issue_sealed_quote|offer_facility|consider_facility_offer|answer_knock_on_cost|place_conditional_hold)$/.test(e.tool || ""))
    .map((e) => `${e.origin} ${e.tool} ${e.status}`);
  output[key] = {
    traceFile: `docs/evidence/live-llm-run/${file}`,
    recordedAtUtc: trace.generatedAt,
    traceEvents: trace.events.length,
    modelCalls: modelCalls.length,
    failedModelCalls: modelCalls.filter((e) => e.status !== "ok").length,
    verifiedRealCalls: verifiedReal,
    models: [...models],
    totalTokens,
    costUsd,
    callsByOrigin: byOrigin,
    vendorToolCalls: vendorTools,
  };
}

console.log(JSON.stringify(output, null, 2));
