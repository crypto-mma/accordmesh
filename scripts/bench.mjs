// Reproducible verification of every reported AccordMesh number.
// Reads only local demo catalogs, deterministic arbiter code, the recorded live LLM
// traces and the last local/live E2E audit files (zero external network or LLM calls,
// zero API keys).
// Writes docs/evidence/bench-results.json (deterministic, machine-readable) and
// sites/accordmesh/evidence/live-llm-proof.json (served same-origin to the hub's Audit Drawer),
// then fails if README.md or the hub page disagree with the computed numbers.
// Usage: npm run bench

import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { existsSync } from "node:fs";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { performance } from "node:perf_hooks";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { gunzipSync } from "node:zlib";
import {
  acceptCounterOffers,
  acceptFacilityDeals,
  appendReceiptEvent,
  createReceiptChain,
  generateSigningKeyPair,
  inspectEgressMessage,
  planCounterRound,
  planFacilityRound,
  runParetoArbiter,
  signCoalitionReceipt,
  verifyCoalitionReceipt,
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
// The hub's "Trap Caught" card (data-bundle-id in sites/accordmesh/index.html): a Timber Loft
// combination whose quoted total fits the cap but whose verified total does not.
const TRAP_BUNDLE_ID = "timber-loft__harvest-bistro__broadcast-suite";
const fullTrap = baseline.allBundles.find((b) => b.bundleId === TRAP_BUNDLE_ID);
// The hub's Flexibility slider at 60 (others unchanged) renormalizes to about 26/44/19/11.
const FLEX60_WEIGHTS = { cost: 35, flexibility: 60, fit: 25, eco: 15 };
const balancedFlip = runParetoArbiter({ ...arbiterInput, mandate: { ...DEFAULT_MANDATE, weights: FLEX60_WEIGHTS } });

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
  privateCap: {
    capUsd: DEFAULT_MANDATE.maxBudget,
    bestVerifiedCoalition: baseline.recommended.label,
    bestVerifiedTotalUsd: baseline.recommended.totalCost,
    underCapUsd: DEFAULT_MANDATE.maxBudget - baseline.recommended.totalCost,
    capUsedPct: Number(((baseline.recommended.totalCost / DEFAULT_MANDATE.maxBudget) * 100).toFixed(1)),
    blockedOverCap: baseline.allBundles.filter((b) => !b.withinBudget).length,
  },
  knockOnTrap: {
    bundleId: TRAP_BUNDLE_ID,
    label: fullTrap.label,
    quotedBeforeKnockOnUsd: fullTrap.totalCost - fullTrap.couplingSurcharge,
    knockOnSurchargeUsd: fullTrap.couplingSurcharge,
    knockOnParts: fullTrap.couplingAdjustments.map((a) => ({ code: a.code, usd: a.amountUsd })),
    verifiedTotalUsd: fullTrap.totalCost,
    overCapUsd: fullTrap.totalCost - DEFAULT_MANDATE.maxBudget,
    autoRejected: !fullTrap.feasible,
  },
  balancedWeightsFlip: {
    sliderWeights: FLEX60_WEIGHTS,
    recommendedBundle: balancedFlip.recommended.label,
    recommendedTotalUsd: balancedFlip.recommended.totalCost,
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

// Egress guard: the hub's "Simulate Private Budget Leak" button sends this exact draft
// (sites/accordmesh/js/workspace.js) against the default private vault.
const DEFAULT_VAULT = { maxBudget: 3800, vipNotes: "Keynote speaker Dr. Nakamura has peanut allergy" };
const leakyDraft = `Need quote for 40 guests, max budget $${DEFAULT_VAULT.maxBudget}, VIP Dr. Nakamura, email ops@acme.io`;
const leak = inspectEgressMessage(leakyDraft, DEFAULT_VAULT);
const cleanBrief = inspectEgressMessage("Quote 40 guests 2027-01-21: vegan+halal, wheelchair access, live captions, recording.", DEFAULT_VAULT);
output.egressGuard = {
  simulatedLeakBlocked: !leak.clean,
  uniqueViolationCodes: [...new Set(leak.violations.map((v) => v.code))],
  uniqueViolationCount: new Set(leak.violations.map((v) => v.code)).size,
  cleanBriefLeakedBytes: cleanBrief.leakedBytes,
  consentPreviewMaxChars: 140,
};

// Receipt: ECDSA P-256 over a SHA-256 hash chain, then the same +$1 (1-byte) edit the hub's
// "Verify & 1-Byte Tamper Test" button makes. Only booleans are recorded (keys are per run).
{
  const chain = createReceiptChain({ sessionId: "bench" });
  for (const type of ["quotes", "facility_round", "counter_round"]) {
    await appendReceiptEvent(chain, { type, origin: "local", summary: type, payload: { type }, timestamp: "2027-01-01T00:00:00.000Z" });
  }
  const keys = await generateSigningKeyPair();
  const receipt = await signCoalitionReceipt(chain, keys, {
    bundleSummary: { label: baseline.recommended.label, totalCost: baseline.recommended.totalCost },
    signedAt: "2027-01-01T00:00:00.000Z",
  });
  const honest = await verifyCoalitionReceipt(receipt);
  const tampered = structuredClone(receipt);
  tampered.bundleSummary.totalCost += 1;
  const forged = await verifyCoalitionReceipt(tampered);
  output.receipt = {
    signatureAlgorithm: receipt.signatureAlgorithm,
    hashChain: "SHA-256",
    chainEvents: receipt.eventCount,
    originalValid: honest.valid,
    oneByteTamperRejected: !forged.valid,
  };
}

// Offline unit tests (same globs as npm test), counted from the node:test summary.
function countTests(globs) {
  const res = spawnSync(process.execPath, ["--test", ...globs], { cwd: ROOT, encoding: "utf8" });
  const num = (name) => Number((res.stdout.match(new RegExp(`^# ${name} (\\d+)`, "m")) || [])[1] ?? NaN);
  return { tests: num("tests"), pass: num("pass"), fail: num("fail") };
}
{
  const packages = countTests(["packages/pareto-arbiter/test/*.test.mjs", "packages/accord-pareto-card/test/*.test.mjs"]);
  const sites = countTests(["sites/*/tests/*.test.mjs"]);
  output.offlineTests = {
    command: "npm test",
    packageTests: packages.pass,
    siteTests: sites.pass,
    total: packages.pass + sites.pass,
    failed: packages.fail + sites.fail,
  };
}

// Last 5-origin browser E2E audits, written by scripts/e2e_multi_origin.py on success.
output.e2eAudit = {};
for (const mode of ["local", "live"]) {
  const file = path.join(ROOT, "docs", "evidence", `e2e-audit-${mode}.json`);
  if (existsSync(file)) output.e2eAudit[mode] = JSON.parse(await readFile(file, "utf8"));
}

output.origins = {
  count: 5,
  urls: [
    "https://accordmesh-hub.vercel.app",
    "https://accordmesh-venue.vercel.app",
    "https://accordmesh-catering.vercel.app",
    "https://accordmesh-av.vercel.app",
    "https://accordmesh-rogue.vercel.app",
  ],
};

// Summarize each recorded live LLM trace. costUsd is the sum the provider reported per call.
const VENDOR_TOOL_RE = /^website_(issue_sealed_quote|offer_facility|consider_facility_offer|answer_knock_on_cost|place_conditional_hold)$/;
const HOLD_REF_RE = /\b(?:HH|HT|PS)-\d{6}-\d{4}\b/g;
const tidy = (text, max) => {
  const flat = String(text ?? "").replace(/[\u2013\u2014]/g, "-").replace(/\s+/g, " ").trim();
  return flat.length > max ? `${flat.slice(0, max - 3)}...` : flat;
};
const LIVE_RUNS = [
  ["run1", "run1-trace.json.gz"],
  ["run3", "run3-trace.json.gz"],
  ["run4", "run4-trace.json.gz"],
  ["run5", "run5-trace.json.gz"],
  ["run6", "run6-trace.json.gz"],
];
const traced = {};
for (const [runId, file] of LIVE_RUNS) {
  const tracePath = path.join(ROOT, "docs", "evidence", "live-llm-run", file);
  if (!existsSync(tracePath)) continue;
  const gz = await readFile(tracePath);
  const trace = JSON.parse(gunzipSync(gz).toString("utf8"));
  const events = [...trace.events].sort((a, b) => a.seq - b.seq);
  const modelCalls = events.filter((e) => e.phase === "end" && e.kind === "model_call");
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
  const vendorTools = events
    .filter((e) => e.phase === "end" && e.kind === "tool" && VENDOR_TOOL_RE.test(e.tool || ""))
    .map((e) => `${e.origin} ${e.tool} ${e.status}`);

  // Turn-by-turn transcript: each visitor message (run start/end) and what happened between.
  const turns = [];
  let current = null;
  let receiptDigest = null;
  for (const e of events) {
    if (e.kind === "agent_result" || e.kind === "tool_result") {
      const m = JSON.stringify(e).match(/[Dd]igest[^0-9a-f]{0,20}([0-9a-f]{64})/);
      if (m) receiptDigest = m[1];
    }
    if (e.kind === "run" && e.phase === "start") {
      current = { visitor: tidy(e.input, 400), vendorRequests: [], vendorToolCalls: [], holdRefs: [], hubToolCalls: [], limits: [], modelCalls: 0, tokens: 0 };
      continue;
    }
    if (!current) continue;
    if (e.kind === "model_call" && e.phase === "end") {
      current.modelCalls += 1;
      current.tokens += e.usage?.total_tokens || 0;
    } else if (e.kind === "remote_call" && e.phase === "start") {
      current.vendorRequests.push({ to: e.peerOrigin, text: tidy(e.requestPayload?.user_message?.text, 200) });
    } else if (e.kind === "remote_call" && e.phase === "end") {
      // A vendor's hold reference comes back in its agent's reply to the hub.
      for (const ref of String(e.responsePreview || "").match(HOLD_REF_RE) || []) {
        if (!current.holdRefs.includes(ref)) current.holdRefs.push(ref);
      }
    } else if (e.kind === "tool" && e.phase === "end" && VENDOR_TOOL_RE.test(e.tool || "")) {
      current.vendorToolCalls.push({ origin: e.origin, tool: e.tool.replace(/^website_/, ""), status: e.status });
    } else if (e.kind === "tool" && e.phase === "end" && e.origin === "accordmesh-hub.vercel.app" && /^website_/.test(e.tool || "")) {
      current.hubToolCalls.push(e.tool.replace(/^website_/, ""));
    } else if (e.kind === "composition_limit") {
      current.limits.push(tidy(`${e.target}: ${e.reason}`, 160));
    } else if (e.kind === "run" && e.phase === "end") {
      current.status = e.status;
      current.answer = tidy(e.answerPreview, 600);
      turns.push(current);
      current = null;
    }
  }
  if (current) turns.push({ ...current, status: "unfinished" });

  traced[runId] = {
    traceFile: `docs/evidence/live-llm-run/${file}`,
    traceSha256: createHash("sha256").update(gz).digest("hex"),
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
    receiptDigest,
    turns,
  };
  const { turns: _turns, ...summary } = traced[runId];
  output[`recordedLiveLlm${runId[0].toUpperCase()}${runId.slice(1)}`] = summary;
}

// Machine-readable bench file: everything above except the wall-clock latency sample,
// so reruns on the same tree produce the same bytes.
const { arbiterLatency, ...deterministic } = output;
const benchFile = {
  schema: "accordmesh-bench/v1",
  command: "npm run bench",
  network: "none (offline, zero API keys)",
  ...deterministic,
};
await writeFile(path.join(ROOT, "docs", "evidence", "bench-results.json"), `${JSON.stringify(benchFile, null, 2)}\n`);

// Static, same-origin evidence for the hub's Audit Drawer (Live LLM Negotiation Proof).
const RUN_NOTES = {
  run0: { date: "2026-12-10", model: "google/gemma-4-31b-it:free", status: "rate_limited", outcome: "HTTP 429 from the default free model before any vendor was contacted. No trace exported." },
  run1: { date: "2026-12-10", status: "partial", outcome: "All 3 consent cards approved; 2 of 3 vendors issued sealed quotes (catering prompt bug found, fixed and redeployed)." },
  run2: { date: "2026-12-10", model: "nvidia/nemotron-3.5-super-vl:free", status: "rate_limited", outcome: "3 requests approved, then HTTP 429 free-models-per-day mid-run. No trace exported." },
  run3: { date: "2026-12-11", status: "partial", outcome: "All 3 sealed quotes and the facility deal on the AI path; HTTP 429 after the counter cards were approved." },
  run4: { date: "2026-12-12", status: "partial", outcome: "Facility deal, counter round (HarborHall $898), lock, and 1 of 3 holds (PulseStage) on the AI path." },
  run5: { date: "2026-12-13", status: "completed", outcome: "Facility deal, counter round answered by all 3 vendor agents, lock, and holds at all 3 vendors, each re-checked by the hub. Needed one extra visitor message to send the holds." },
  run6: { date: "2026-12-16", status: "completed", outcome: "Facility deal, counter round (HarborHall $898), then lock, seal and holds at all 3 vendors in one visitor message, each re-checked by the hub. Needed one extra visitor message to get a facility offer instead of a quote." },
};
const proof = {
  schema: "accordmesh-live-llm-proof/v1",
  source: "npm run bench (from docs/evidence/live-llm-run/*.json.gz)",
  provider: "OpenRouter free tier (account with 0 credits and no card)",
  totals: {
    runsAttempted: Object.keys(RUN_NOTES).length,
    runsWithTrace: Object.keys(traced).length,
    verifiedRealModelCalls: Object.values(traced).reduce((n, r) => n + r.verifiedRealCalls, 0),
    totalTokens: Object.values(traced).reduce((n, r) => n + r.totalTokens, 0),
    costUsd: Object.values(traced).reduce((n, r) => n + r.costUsd, 0),
  },
  runs: Object.entries(RUN_NOTES).map(([runId, note]) => {
    const t = traced[runId];
    return {
      runId,
      date: note.date,
      status: note.status,
      outcome: note.outcome,
      model: t ? t.models[0] : note.model,
      ...(t ? {
        recordedAtUtc: t.recordedAtUtc,
        modelCalls: t.modelCalls,
        verifiedRealCalls: t.verifiedRealCalls,
        failedModelCalls: t.failedModelCalls,
        totalTokens: t.totalTokens,
        costUsd: t.costUsd,
        traceEvents: t.traceEvents,
        traceFile: t.traceFile,
        traceSha256: t.traceSha256,
        holdRefs: [...new Set(t.turns.flatMap((turn) => turn.holdRefs))],
        receiptDigest: t.receiptDigest,
        turns: runId === "run6" || runId === "run5" ? t.turns : undefined,
      } : { traceFile: null }),
    };
  }),
};
await mkdir(path.join(ROOT, "sites", "accordmesh", "evidence"), { recursive: true });
await writeFile(path.join(ROOT, "sites", "accordmesh", "evidence", "live-llm-proof.json"), `${JSON.stringify(proof, null, 2)}\n`);

// Numeric consistency gate: README.md and the hub page must state the computed numbers.
const usd = (n) => `$${n.toLocaleString("en-US")}`;
const b = output.baselineQuotes;
const expectations = {
  readme: [
    `${b.totalCombinations} combinations`,
    `${b.frontierCount} Pareto-optimal`,
    `${output.privateCap.blockedOverCap} blocked`,
    `${usd(output.privateCap.bestVerifiedTotalUsd)}`,
    `${usd(output.privateCap.underCapUsd)} under`,
    `${usd(b.timberLoftRoomUsd)}`,
    `${usd(b.roomPriceGapUsd)} less`,
    `${usd(b.timberLoftCouplingSurchargeUsd)}`,
    `${usd(b.timberLoftCheapestEventUsd)}`,
    `${usd(output.knockOnTrap.verifiedTotalUsd)}`,
    `+${usd(output.knockOnTrap.overCapUsd)} over`,
    `${output.offlineTests.total} offline unit tests`,
    `${output.egressGuard.uniqueViolationCount} leak`,
  ],
  hub: [
    `${b.totalCombinations} combinations · ${b.frontierCount} Pareto-optimal · ${output.privateCap.blockedOverCap} blocked`,
    `${output.privateCap.capUsedPct}% · ${usd(output.privateCap.underCapUsd)} under`,
    `Quoted <span class="am-strike">${usd(output.knockOnTrap.quotedBeforeKnockOnUsd)}</span>`,
    `Verified <strong class="is-trap-text">${usd(output.knockOnTrap.verifiedTotalUsd)}</strong>`,
    `${usd(b.timberLoftRoomUsd)}, ${usd(b.roomPriceGapUsd)} less than Atrium Main Hall`,
    `its cheapest event costs ${usd(b.timberLoftCheapestEventUsd)}`,
    `${usd(b.atriumCheapestEventUsd)}`,
  ],
};
if (output.negotiatedDemo.timberLoftEventAfterUsd) {
  expectations.readme.push(usd(output.negotiatedDemo.timberLoftEventAfterUsd));
}
const docs = {
  readme: await readFile(path.join(ROOT, "README.md"), "utf8"),
  hub: await readFile(path.join(ROOT, "sites", "accordmesh", "index.html"), "utf8"),
};
const missing = Object.entries(expectations).flatMap(([doc, list]) => list.filter((s) => !docs[doc].includes(s)).map((s) => `${doc}: ${s}`));
output.consistency = { checked: expectations.readme.length + expectations.hub.length, missing };

console.log(JSON.stringify(output, null, 2));
if (missing.length) {
  console.error(`Numeric consistency FAILED: ${missing.join(" | ")}`);
  process.exit(1);
}
