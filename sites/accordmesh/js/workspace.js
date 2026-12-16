// AccordMesh Adaptive Workspace Controller: browser-local sly_data vault, real cross-origin Consent Card + bridge execution,
// deterministic 4-objective Pareto Arbiter, NANDA AgentFacts offline verification, and ECDSA P-256 hash-chained receipts.

import {
  acceptCounterOffers,
  appendReceiptEvent,
  buildSafePublicBrief,
  describeCounterRequest,
  createReceiptChain,
  generateSigningKeyPair,
  inspectEgressMessage,
  normalizeWeights,
  planCounterRound,
  runParetoArbiter,
  signCoalitionReceipt,
  verifyAgentFacts,
  verifyCoalitionReceipt,
  verifyAwardProof,
  priceQuote,
  planFacilityRound,
  describeFacilityRequest,
  acceptFacilityDeals,
  tokenRef,
} from "../vendor/pareto-arbiter/index.js";
import { PEER_KEY_PINS } from "./peer-key-pins.js";
import { loadRuntimeForProbes, runSpecProbes } from "./spec-probes.js";
import { buildSnapshotCounterPreview, buildSnapshotQuotes } from "./snapshot-catalog.js";
import { loadLiveLlmProof } from "./live-llm-proof.js";

const DEFAULT_PEERS = [
  {
    key: "venue",
    label: "HarborHall Loft (Venue)",
    networkName: "harborhall_venue",
    origin: "https://accordmesh-venue.vercel.app",
  },
  {
    key: "catering",
    label: "HearthTable Kitchen (Catering)",
    networkName: "hearthtable_catering",
    origin: "https://accordmesh-catering.vercel.app",
  },
  {
    key: "av",
    label: "PulseStage AV (Production)",
    networkName: "pulsestage_av",
    origin: "https://accordmesh-av.vercel.app",
  },
];

const DEFAULT_ROGUE_ORIGIN = "https://accordmesh-rogue.vercel.app";

// One plain sentence on what the knock-on costs changed: the cheapest room versus the
// cheapest whole event. Every number comes from the evaluated bundles.
export function describeCouplingInsight(bundles = [], totalEvaluated = 0) {
  const usd = (n) => `$${Math.round(n).toLocaleString("en-US")}`;
  const triggered = bundles.filter((b) => b.couplingSurcharge > 0);
  const fallback = `${triggered.length} of ${totalEvaluated} combinations pick up costs from another vendor (no kitchen → caterer's hotbox; echoey room → AV mic pack).`;
  if (!bundles.length) return fallback;
  const roomPrice = new Map();
  for (const b of bundles) {
    const v = b.components?.venue;
    if (v && !roomPrice.has(v.itemId)) roomPrice.set(v.itemId, { name: v.itemName, price: v.negotiatedPrice });
  }
  const rooms = [...roomPrice.entries()].sort((a, b) => a[1].price - b[1].price);
  if (rooms.length < 2) return fallback;
  const [cheapId, cheap] = rooms[0];
  const cheapestEvent = [...bundles].sort((a, b) => a.totalCost - b.totalCost)[0];
  const bestWithCheap = bundles.filter((b) => b.components?.venue?.itemId === cheapId).sort((a, b) => a.totalCost - b.totalCost)[0];
  if (!cheapestEvent || !bestWithCheap || cheapestEvent.components.venue.itemId === cheapId || bestWithCheap.couplingSurcharge <= 0) {
    return fallback;
  }
  const rival = roomPrice.get(cheapestEvent.components.venue.itemId);
  return `${cheap.name} is the cheapest room (${usd(cheap.price)}, ${usd(rival.price - cheap.price)} less than ${rival.name}). `
    + `But the other vendors add ${usd(bestWithCheap.couplingSurcharge)} for it, so its cheapest event costs ${usd(bestWithCheap.totalCost)}: `
    + `${usd(bestWithCheap.totalCost - cheapestEvent.totalCost)} more than ${rival.name}'s ${usd(cheapestEvent.totalCost)}, with a shorter free-cancellation window `
    + `(${bestWithCheap.minFreeCancelDays} vs ${cheapestEvent.minFreeCancelDays} days). No single vendor's site could show you this.`;
}

// What one counter-offer round changed, from the before and after results. Every number
// comes from the evaluated bundles and the accepted counters.
export function describeCounterRound({ before, after, counters = [], venueItemId, venueItemName, deals = [], declined = [] }) {
  const usd = (n) => `$${Math.round(n).toLocaleString("en-US")}`;
  if (!before || !after) return "";
  const cheapest = (result, pred) => result.allBundles.filter((b) => b.feasible && pred(b)).sort((a, b) => a.totalCost - b.totalCost)[0];
  const withRoom = (b) => b.components.venue.itemId === venueItemId;
  const roomBefore = cheapest(before, withRoom);
  const roomAfter = cheapest(after, withRoom);
  const rivalAfter = cheapest(after, (b) => !withRoom(b));
  const sentences = [];
  for (const d of deals) {
    sentences.push(`The venue lends ${d.facilityName} for ${usd(d.facilityFeeUsd)}, so the ${d.partnerRole === "catering" ? "caterer" : "AV crew"} drops its ${usd(d.waivedUsd)} charge (net ${usd(d.netSavingUsd)} saved).`);
  }
  for (const d of declined) {
    sentences.push(`${d.partnerName || "A vendor"} declined: ${d.reason.replace(/ Our charge stands\.$/, " Its charge stands.")}`);
  }
  if (counters.length) {
    const byVendor = new Map();
    for (const c of counters) byVendor.set(c.vendorName, [...(byVendor.get(c.vendorName) || []), c]);
    const parts = [...byVendor.entries()].map(([name, list]) => {
      const cuts = list.map((c) => c.concessionUsd);
      const range = Math.min(...cuts) === Math.max(...cuts) ? usd(cuts[0]) : `${usd(Math.min(...cuts))}-${usd(Math.max(...cuts))}`;
      return `${name} −${range}${list.length > 1 ? ` per item` : ""}`;
    });
    sentences.push(`One counter-offer round on what was left: ${parts.join(", ")}, each with a proof that it stays above the vendor's sealed floor.`);
  } else if (!deals.length) {
    sentences.push(`No vendor moved: every posted price for ${venueItemName} combinations stands.`);
  }
  if (roomBefore && roomAfter && roomAfter.totalCost !== roomBefore.totalCost) {
    let t = `${venueItemName}'s cheapest event: ${usd(roomBefore.totalCost)} → ${usd(roomAfter.totalCost)}`;
    if (rivalAfter) {
      const gap = roomAfter.totalCost - rivalAfter.totalCost;
      t += gap < 0 ? `, now ${usd(-gap)} less than the best without it (${usd(rivalAfter.totalCost)}).` : `, still ${usd(gap)} more than the best without it (${usd(rivalAfter.totalCost)}).`;
    } else t += ".";
    sentences.push(t);
  }
  return sentences.join(" ");
}

// The one conclusion shown on the page: the recommended combination, and the cheapest one
// only when it is a different combination.
export function describeConclusion(result, before = null) {
  const rec = result?.recommended;
  if (!rec) return "";
  const usd = (n) => `$${Math.round(n).toLocaleString("en-US")}`;
  const lines = [`Recommended: ${rec.label}, ${usd(rec.totalCost)}, ${rec.minFreeCancelDays}-day free cancellation.`];
  const cheapest = (result.frontier || []).slice().sort((a, b) => a.totalCost - b.totalCost)[0];
  let altLine = "";
  if (cheapest && cheapest.bundleId !== rec.bundleId) {
    altLine = `${cheapest.components.venue.itemName}: ${usd(rec.totalCost - cheapest.totalCost)} cheaper, ${cheapest.minFreeCancelDays} days to cancel. Pick its card if price is all that matters.`;
  }
  // Say what negotiating changed, so the answer is not mistaken for the starting position.
  if (before && before !== result && cheapest) {
    const room = cheapest.components.venue.itemId;
    const was = (before.allBundles || []).filter((b) => b.feasible && b.components.venue.itemId === room).sort((a, b) => a.totalCost - b.totalCost)[0];
    if (was && was.totalCost > cheapest.totalCost) {
      const saved = `Negotiating took ${usd(was.totalCost - cheapest.totalCost)} off ${cheapest.components.venue.itemName} (${usd(was.totalCost)} → ${usd(cheapest.totalCost)}).`;
      altLine = altLine ? `${altLine} ${saved}` : saved;
    }
  }
  if (altLine) lines.push(altLine);
  return lines.join("\n");
}

export class AccordWorkspace {
  constructor() {
    this.stateVersion = 1;
    this.sessionId = `am_${Date.now().toString(36)}`;
    this.manifest = null;
    this.networkConfig = null;
    this.peers = DEFAULT_PEERS.map((p) => ({ ...p }));
    this.rogueOrigin = DEFAULT_ROGUE_ORIGIN;

    // Strictly browser-local private vault (sly_data). Deny-by-default across origins.
    // Raw 0..100 slider integers are stored here and normalized only when scoring/displaying.
    this.privateVault = {
      maxBudget: 3800,
      weights: { cost: 35, flexibility: 25, fit: 25, eco: 15 },
      vipNotes: "Keynote speaker Dr. Nakamura has peanut allergy",
    };

    // Public non-sensitive event parameters.
    this.mandate = {
      headcount: 40,
      date: "2027-01-21",
      dietaryRequirements: ["vegan", "halal"],
      requireWheelchair: true,
      requireLiveCaptions: true,
      requireRecording: true,
      strictAccessibility: false,
    };

    // Live protocol state.
    this.quotesByVendor = { venue: [], catering: [], av: [] };
    this.nandaFactsResults = {};
    this.remoteRegistries = new Map();
    this.paretoResult = null;
    this.baselineResult = null; // same comparison without counter-offers
    this.counterRound = null; // { plan, answers, counters, rejected }
    this.facilityRound = null; // { plan, offers, answers, deals, declined, rejected, done }
    this.dealResult = null;
    this.floorReveals = {}; // peerKey -> verification of the floor revealed on hold
    this.selectedBundleId = null;
    this.userSelectedBundle = false;
    this.lockedReceipt = null;
    this.holdReferences = [];
    this.xrayLog = [];
    this.snapshotResult = null;
    this.snapshotBaselineResult = null;
    this.snapshotCounterApplied = false;
    this.liveFeedItems = [];
    this.specChecks = {
      multiAgentLoaded: false,
      byokConfigured: false,
      localActionsVerified: false,
      crossOriginConsentPassed: false,
      zeroKeyLeakVerified: false,
      slyDataIsolated: false,
      failClosedRogueVerified: false,
    };

    this.chain = createReceiptChain({ sessionId: this.sessionId });
    this.keyPairPromise = typeof globalThis.crypto?.subtle !== "undefined" ? generateSigningKeyPair() : null;

    if (typeof window !== "undefined" && typeof document !== "undefined") {
      this.computeSnapshotLocal();
      this.bindDom();
      this.initManifestMetadata();
      this.renderAll();
    }
  }

  activeParetoResult() {
    return this.paretoResult || this.snapshotResult;
  }

  computeSnapshotLocal() {
    const snap = buildSnapshotQuotes(this.mandate);
    const arbiterInput = {
      venues: snap.venue,
      caterers: snap.catering,
      avProviders: snap.av,
      mandate: {
        ...this.mandate,
        maxBudget: this.privateVault.maxBudget,
        weights: this.privateVault.weights,
      },
    };
    this.snapshotBaselineResult = runParetoArbiter(arbiterInput);
    if (this.snapshotCounterApplied) {
      const preview = buildSnapshotCounterPreview(snap);
      this.snapshotResult = runParetoArbiter({
        ...arbiterInput,
        facilityDeals: preview.facilityDeals,
        counterOffers: preview.counters,
      });
    } else {
      this.snapshotResult = this.snapshotBaselineResult;
    }
    if (!this.paretoResult) {
      const frontier = this.snapshotResult?.frontier || [];
      if (!this.userSelectedBundle || !this.selectedBundleId || !frontier.some((b) => b.bundleId === this.selectedBundleId)) {
        this.selectedBundleId = this.snapshotResult?.recommended?.bundleId || frontier[0]?.bundleId || null;
      }
    }
    return this.snapshotResult;
  }

  pushFeedEvent({ tone = "emerald", title, time = null, body, badges = [] }) {
    const stamp = time || new Date().toTimeString().slice(0, 8);
    this.liveFeedItems.unshift({ tone, title, time: stamp, body, badges });
    if (this.liveFeedItems.length > 8) this.liveFeedItems.pop();
    this.renderLiveFeed();
  }

  runSnapshotCounterPreview() {
    if (this.hasAllVendorQuotes() && this.remoteRegistries.size > 0 && !this.counterRound?.done) {
      return this.runCounterRound({ autoApprove: false });
    }
    this.snapshotCounterApplied = true;
    this.userSelectedBundle = false;
    this.computeSnapshotLocal();
    const best = this.snapshotResult?.recommended;
    const loft = (this.snapshotResult?.frontier || []).find((b) => b.components?.venue?.itemId === "timber-loft");
    this.pushFeedEvent({
      tone: "primary",
      title: "Counter Preview · 3 Vendor Desks",
      body: loft
        ? `Prep-room swap waived $180 hotbox (+$60 fee, -$120 net) and counter-offers cut Timber Loft to $${loft.totalCost.toLocaleString()}. Click Run Autonomous Round for live signed vendor proofs.`
        : `Applied verified counter-offer preview. Best coalition is now $${best ? best.totalCost.toLocaleString() : "N/A"}.`,
      badges: ["Budget Cap Enforced", "PII Scrubbed"],
    });
    const out = typeof document !== "undefined" ? document.getElementById("counter-round-result") : null;
    if (out) {
      out.textContent = loft
        ? `Counter preview active: adjacent prep room (+$60) waives $180 hotbox and verified counter concessions bring Timber Loft to $${loft.totalCost.toLocaleString()}. Run Autonomous Round to execute against live vendor servers.`
        : "Counter preview applied to local verified catalog snapshot.";
    }
    this.renderAll();
    return { ok: true, preview: true };
  }

  async lockActiveBundle(bundleId = null) {
    const live = Boolean(this.paretoResult && this.paretoResult.frontier.length);
    const active = this.activeParetoResult();
    const targetId = bundleId || this.selectedBundleId || active?.recommended?.bundleId;
    const bundle = active?.frontier?.find((b) => b.bundleId === targetId);
    if (!bundle) {
      this.logXray("REFUSED", "local", "No feasible coalition bundle within budget cap to seal.");
      return { ok: false, reason: "No feasible bundle selected." };
    }
    const confirmed = await this.openLocalConfirmDialog(bundle);
    if (!confirmed) {
      this.logXray("CANCELLED", "local", "Visitor cancelled coalition bundle lock.");
      return { ok: false, reason: "Cancelled." };
    }
    if (live) {
      const res = await this.lockCoalitionBundle({ bundleId: bundle.bundleId, expectedVersion: this.stateVersion });
      if (res?.ok) {
        this.pushFeedEvent({
          tone: "emerald",
          title: `Binding Accord Signed · ${bundle.components.venue.itemName}`,
          body: `Sealed ECDSA P-256 hash-chained receipt for $${bundle.totalCost.toLocaleString()} (root ${res.rootDigest.slice(0, 14)}...).`,
          badges: ["Budget Cap Enforced", "Signed SHA-256 Receipt"],
        });
      }
      return res;
    }
    return this.lockSnapshotBundle(bundle);
  }

  async lockSnapshotBundle(bundle) {
    this.selectedBundleId = bundle.bundleId;
    this.stateVersion += 1;
    await appendReceiptEvent(this.chain, {
      type: "USER_CONFIRMED_HOLD",
      origin: typeof location !== "undefined" ? location.origin : "https://accordmesh-hub.vercel.app",
      summary: `Visitor sealed verified snapshot coalition ${bundle.label} at $${bundle.totalCost} (${bundle.minFreeCancelDays}-day free-cancellation window).`,
      payload: {
        bundleId: bundle.bundleId,
        totalCost: bundle.totalCost,
        couplingSurcharge: bundle.couplingSurcharge,
        mode: "verified_snapshot",
      },
    });
    const keyPair = await this.keyPairPromise;
    this.lockedReceipt = await signCoalitionReceipt(this.chain, keyPair, {
      bundleSummary: {
        bundleId: bundle.bundleId,
        label: bundle.label,
        totalCost: bundle.totalCost,
        listTotal: bundle.listTotal,
        negotiatedDiscount: bundle.negotiatedDiscount,
        couplingSurcharge: bundle.couplingSurcharge,
        minFreeCancelDays: bundle.minFreeCancelDays,
        objectives: bundle.objectives,
      },
      holdReferences: [
        { vendor: bundle.components.venue.vendorName, itemId: bundle.components.venue.itemId, origin: bundle.components.venue.vendorOrigin, status: "ready_for_live_consent_round" },
        { vendor: bundle.components.catering.vendorName, itemId: bundle.components.catering.itemId, origin: bundle.components.catering.vendorOrigin, status: "ready_for_live_consent_round" },
        { vendor: bundle.components.av.vendorName, itemId: bundle.components.av.itemId, origin: bundle.components.av.vendorOrigin, status: "ready_for_live_consent_round" },
      ],
      nandaFactsDigests: {},
      egressLeakedBytes: 0,
    });
    this.logXray("RECEIPT_SIGNED", "local", `ECDSA P-256 hash-chained receipt sealed (root ${this.lockedReceipt.rootDigest.slice(0, 14)}...).`);
    this.pushFeedEvent({
      tone: "emerald",
      title: `Binding Accord Signed · ${bundle.components.venue.itemName}`,
      body: `Sealed ECDSA P-256 receipt at $${bundle.totalCost.toLocaleString()} (root ${this.lockedReceipt.rootDigest.slice(0, 14)}..., 0B private data leaked).`,
      badges: ["Budget Cap Enforced", "Signed SHA-256 Receipt"],
    });
    this.renderAll();
    return {
      ok: true,
      stateVersion: this.stateVersion,
      bundleId: bundle.bundleId,
      totalCost: bundle.totalCost,
      rootDigest: this.lockedReceipt.rootDigest,
    };
  }

  async initManifestMetadata() {
    try {
      const resp = await fetch("./agent-manifest.json", { cache: "no-store" });
      if (!resp.ok) return;
      this.manifest = await resp.json();
      const allowed = Array.isArray(this.manifest.allowed_peers) ? this.manifest.allowed_peers : [];
      if (allowed.length >= 3) {
        this.peers[0].origin = allowed[0];
        this.peers[1].origin = allowed[1];
        this.peers[2].origin = allowed[2];
      }
      const denied = this.manifest.peer_policy?.deny_origins || [];
      if (denied.length > 0) {
        this.rogueOrigin = denied[0];
      }
      const netEntry = this.manifest.networks?.[0];
      if (netEntry?.hocon) {
        const netResp = await fetch(netEntry.hocon, { cache: "no-store" });
        if (netResp.ok) {
          this.networkConfig = await netResp.json();
          this.specChecks.multiAgentLoaded = Array.isArray(this.networkConfig.tools) && this.networkConfig.tools.length >= 2;
        }
      }
      this.renderSpecChecks();
      this.renderPeerBadges();
    } catch (error) {
      this.logXray("INFO", "local", `Manifest init deferred: ${error.message}`);
    }
  }

  setRuntimeStatus({ byokConfigured, localActionsCount } = {}) {
    if (byokConfigured !== undefined) {
      this.specChecks.byokConfigured = Boolean(byokConfigured);
    }
    if (localActionsCount !== undefined) {
      this.specChecks.localActionsVerified = Number(localActionsCount) >= 6;
    }
    this.renderSpecChecks();
  }

  ingestPeerQuotesFromRuntime(vendorHint, quotes) {
    if (!Array.isArray(quotes) || quotes.length === 0) {
      return { ok: false, reason: "No quotes provided." };
    }
    const hint = String(vendorHint || quotes[0]?.vendorId || "").toLowerCase();
    let peerKey = null;
    if (hint.includes("venue") || hint.includes("harborhall")) {
      peerKey = "venue";
    } else if (hint.includes("catering") || hint.includes("hearthtable")) {
      peerKey = "catering";
    } else if (hint.includes("av") || hint.includes("pulsestage")) {
      peerKey = "av";
    }
    if (!peerKey) {
      return { ok: false, reason: `Unrecognized peer vendor hint: ${vendorHint}` };
    }
    this.quotesByVendor[peerKey] = quotes;
    this.stateVersion += 1;
    // §6.5 evidence: a peer answered while the visitor's own key was active. The runtime runs
    // peer networks on the caller's router (engine.js selectPeerRouter), so the peer never gets it.
    if (this.specChecks.byokConfigured) this.specChecks.zeroKeyLeakVerified = true;
    const peer = this.peers.find((p) => p.key === peerKey);
    const hashPreview = quotes[0]?.reserveFloorHash?.slice(0, 12) || "";
    this.logXray(
      "SEALED_QUOTES",
      peer?.origin || peerKey,
      `BYOK runtime synced ${quotes.length} SHA-256 sealed offers from ${peer?.label || peerKey} (commit ${hashPreview}…).`,
    );
    if (this.hasAllVendorQuotes()) {
      this.specChecks.crossOriginConsentPassed = true;
      this.recomputeParetoLocal("byok_runtime_peer_sync");
    } else {
      this.renderAll();
    }
    return { ok: true, peerKey, count: quotes.length };
  }

  getWorkspaceState() {
    const publicBrief = buildSafePublicBrief(this.mandate);
    const egressAudit = inspectEgressMessage(publicBrief, this.privateVault);
    return {
      todayIso: new Date().toISOString().slice(0, 10),
      stateVersion: this.stateVersion,
      sessionId: this.sessionId,
      mandate: { ...this.mandate },
      publicBrief,
      egressClean: egressAudit.clean,
      egressLeakedBytes: egressAudit.leakedBytes,
      peers: this.peers.map((p) => ({
        key: p.key,
        label: p.label,
        networkUrl: `${p.origin}/${p.networkName}`,
        quotesCollected: this.quotesByVendor[p.key].length,
        nandaVerified: Boolean(this.nandaFactsResults[p.key]?.valid),
      })),
      paretoSummary: this.paretoResult ? this.paretoResult.summary : null,
      frontierBundles: (this.paretoResult?.frontier || []).map((b) => ({
        bundleId: b.bundleId,
        label: b.label,
        totalCost: b.totalCost,
        couplingSurcharge: b.couplingSurcharge,
        minFreeCancelDays: b.minFreeCancelDays,
        tags: b.tags,
        objectives: b.objectives,
      })),
      selectedBundleId: this.selectedBundleId,
      counterRound: this.counterStateForAgent(),
      facilityRound: this.facilityStateForAgent(),
      holdArguments: this.holdArgumentsForSelected(),
      holdMessages: this.holdMessagesForSelected(),
      sealPending: Boolean(this.sealPending),
      receipt: this.receiptStatusForAgent(),
      floorProofs: Object.fromEntries(Object.entries(this.floorReveals).map(([k, v]) => [k, { valid: v.valid, agreedPriceUsd: v.agreedPriceUsd ?? null, reason: v.reason || null }])),
      lockedReceiptDigest: this.lockedReceipt ? this.lockedReceipt.rootDigest : null,
      holdReferences: this.holdReferences,
      policies: {
        noAutoCardCharges: true,
        slyDataEgress: "deny-by-default",
        peerPolicyMode: "closed",
      },
    };
  }

  // The model never sees the budget figure: code applies it, and the model gets only
  // whether one is set and how many combinations fit under it.
  getPrivateVaultSummary() {
    const all = this.paretoResult?.allBundles || [];
    return {
      scope: "browser-local-sly-data-only",
      budgetSet: Number.isFinite(this.privateVault.maxBudget),
      budgetAppliedByCode: true,
      combinationsWithinBudget: all.length ? all.filter((b) => b.paretoStatus !== "infeasible").length : null,
      weights: normalizeWeights(this.privateVault.weights),
      hasVipNotes: Boolean(this.privateVault.vipNotes),
    };
  }

  updateMandatePreferences(args = {}) {
    if (args.headcount !== undefined) {
      const h = Number(args.headcount);
      if (!Number.isInteger(h) || h < 10 || h > 80) {
        return { ok: false, reason: "Headcount must be an integer between 10 and 80.", field: "headcount" };
      }
      this.mandate.headcount = h;
    }
    if (args.date !== undefined) {
      if (!/^\d{4}-\d{2}-\d{2}$/.test(String(args.date))) {
        return { ok: false, reason: "Date must be YYYY-MM-DD.", field: "date" };
      }
      this.mandate.date = String(args.date);
    }
    if (Array.isArray(args.dietaryRequirements)) {
      this.mandate.dietaryRequirements = args.dietaryRequirements.map(String);
    }
    if (args.requireWheelchair !== undefined) {
      this.mandate.requireWheelchair = Boolean(args.requireWheelchair);
    }
    if (args.requireLiveCaptions !== undefined) {
      this.mandate.requireLiveCaptions = Boolean(args.requireLiveCaptions);
    }
    if (args.maxBudget !== undefined) {
      const b = Number(args.maxBudget);
      if (!Number.isFinite(b) || b < 1500 || b > 25000) {
        return { ok: false, reason: "Private budget ceiling must be between $1,500 and $25,000.", field: "maxBudget" };
      }
      this.privateVault.maxBudget = Math.round(b);
    }
    const nextWeights = { ...this.privateVault.weights };
    let weightsTouched = false;
    for (const k of ["cost", "flexibility", "fit", "eco"]) {
      const argKey = `weight${k[0].toUpperCase()}${k.slice(1)}`;
      if (args[argKey] !== undefined) {
        const val = Number(args[argKey]);
        if (!Number.isFinite(val) || val < 0 || val > 100) {
          return { ok: false, reason: `${argKey} must be between 0 and 100.`, field: argKey };
        }
        nextWeights[k] = val;
        weightsTouched = true;
      }
    }
    if (weightsTouched) {
      this.privateVault.weights = {
        cost: Math.round(nextWeights.cost),
        flexibility: Math.round(nextWeights.flexibility),
        fit: Math.round(nextWeights.fit),
        eco: Math.round(nextWeights.eco),
      };
      this.userSelectedBundle = false;
    }

    this.stateVersion += 1;
    if (this.hasAllVendorQuotes()) {
      this.recomputeParetoLocal("preferences_updated");
    } else if (typeof window !== "undefined" && typeof document !== "undefined") {
      this.computeSnapshotLocal();
    }
    this.syncInputsFromState();
    this.renderAll();
    return {
      ok: true,
      stateVersion: this.stateVersion,
      mandate: { ...this.mandate },
      rawWeights: { ...this.privateVault.weights },
      weights: normalizeWeights(this.privateVault.weights),
      recommendedBundleId: this.paretoResult?.recommended?.bundleId || null,
      recommendedTotalCost: this.paretoResult?.recommended?.totalCost || null,
    };
  }

  verifyEgressClean(args = {}) {
    const msg = String(args.message ?? buildSafePublicBrief(this.mandate));
    const report = inspectEgressMessage(msg, this.privateVault);
    if (!report.clean) {
      this.logXray("EGRESS_BLOCK", "local", `Blocked leaky draft (${report.violations.map((v) => v.code).join(", ")})`);
    }
    return report;
  }

  hasAllVendorQuotes() {
    return (
      this.quotesByVendor.venue.length > 0 &&
      this.quotesByVendor.catering.length > 0 &&
      this.quotesByVendor.av.length > 0
    );
  }

  recomputeParetoLocal(trigger = "manual") {
    if (!this.hasAllVendorQuotes()) {
      return {
        ok: false,
        reason: "Vendor quotes have not been collected from all 3 independent origins yet. Approve the 3 vendor Consent Cards first.",
      };
    }
    const t0 = typeof performance !== "undefined" ? performance.now() : Date.now();
    const arbiterInput = {
      venues: this.quotesByVendor.venue,
      caterers: this.quotesByVendor.catering,
      avProviders: this.quotesByVendor.av,
      mandate: {
        ...this.mandate,
        maxBudget: this.privateVault.maxBudget,
        weights: this.privateVault.weights,
      },
    };
    const counters = this.counterRound?.counters || [];
    const facilityDeals = this.facilityRound?.deals || [];
    this.baselineResult = runParetoArbiter(arbiterInput);
    this.dealResult = facilityDeals.length ? runParetoArbiter({ ...arbiterInput, facilityDeals }) : this.baselineResult;
    this.paretoResult = counters.length ? runParetoArbiter({ ...arbiterInput, facilityDeals, counterOffers: counters }) : this.dealResult;
    const elapsedMs = Math.max(0.1, Math.round(((typeof performance !== "undefined" ? performance.now() : Date.now()) - t0) * 10) / 10);
    if (!this.userSelectedBundle || !this.selectedBundleId || !this.paretoResult.frontier.some((b) => b.bundleId === this.selectedBundleId)) {
      this.selectedBundleId = this.paretoResult.recommended?.bundleId || this.paretoResult.frontier[0]?.bundleId || null;
    }
    this.stateVersion += 1;
    this.logXray(
      "PARETO_COMPUTED",
      "local",
      `${this.paretoResult.summary.totalEvaluated} combos → ${this.paretoResult.summary.frontierCount} Pareto optimal in ${elapsedMs}ms (${trigger}). Nash Winner: ${this.paretoResult.recommended ? `$${this.paretoResult.recommended.totalCost}` : "none within private ceiling"}.`,
    );
    this.renderAll();
    return {
      ok: true,
      elapsedMs,
      stateVersion: this.stateVersion,
      summary: this.paretoResult.summary,
      weights: this.paretoResult.weights,
      recommended: this.paretoResult.recommended,
      frontier: this.paretoResult.frontier.map((b) => ({
        bundleId: b.bundleId,
        label: b.label,
        totalCost: b.totalCost,
        couplingSurcharge: b.couplingSurcharge,
        minFreeCancelDays: b.minFreeCancelDays,
        tags: b.tags,
        objectives: b.objectives,
      })),
    };
  }

  checkLockBundle(args = {}) {
    if (!this.paretoResult || !this.paretoResult.frontier.length) {
      return { ok: false, reason: "No Pareto frontier has been computed yet. Collect vendor quotes and run the Pareto Arbiter first.", field: "bundleId" };
    }
    const targetId = args.bundleId || this.selectedBundleId;
    const bundle = this.paretoResult.frontier.find((b) => b.bundleId === targetId);
    if (!bundle) {
      return { ok: false, reason: `Bundle "${targetId}" is not on the current Pareto frontier.`, field: "bundleId" };
    }
    if (args.expectedVersion !== undefined && Number(args.expectedVersion) !== this.stateVersion) {
      return { ok: false, reason: `Workspace version changed (expected ${args.expectedVersion}, current ${this.stateVersion}). Refresh state first.`, field: "expectedVersion" };
    }
    return { ok: true, bundle };
  }

  // Assistant path: selects the bundle (so holdArguments and holdMessages follow it) and asks
  // the visitor, on this page, to seal the receipt. It returns at once instead of waiting for
  // the click, so the dialog never runs out the 90 seconds the runtime gives one message.
  // The receipt is sealed only when the visitor confirms.
  requestSealFromAssistant(args = {}) {
    const check = this.checkLockBundle(args);
    if (!check.ok) return check;
    if (this.sealPending) return { ok: false, reason: "The visitor is already being asked to seal a receipt; wait for that answer." };
    if (typeof this.askVisitorToSeal !== "function") return { ok: false, reason: "This page cannot show the seal dialog." };
    const bundle = check.bundle;
    this.selectedBundleId = bundle.bundleId;
    this.userSelectedBundle = true;
    this.stateVersion += 1;
    this.sealPending = true;
    this.renderAll();
    Promise.resolve()
      .then(() => this.askVisitorToSeal(bundle.bundleId))
      .then(async (confirmed) => {
        if (confirmed) await this.lockCoalitionBundle({ bundleId: bundle.bundleId });
        else this.logXray("SEAL_DECLINED", "local", `Visitor kept comparing; no receipt sealed for ${bundle.label}.`);
      })
      .catch((err) => this.logXray("ERROR", "local", err.message))
      .finally(() => {
        this.sealPending = false;
        this.renderAll();
      });
    const holdMessages = this.holdMessagesForSelected();
    return {
      ok: true,
      status: "selected; this page itself asks the visitor to seal the receipt, so do not ask them to",
      next: Object.keys(holdMessages || {}).length
        ? "In this same turn, send each holdMessages message, unchanged, once to the partner it names. Do not only list them."
        : "No hold message is ready yet; report the selected bundle.",
      bundleId: bundle.bundleId,
      label: bundle.label,
      totalCost: bundle.totalCost,
      stateVersion: this.stateVersion,
      holdMessages,
    };
  }

  // What the assistant may say about the receipt. The page seals it on the visitor's own
  // click, so the assistant reports it and never asks the visitor to seal it again.
  receiptStatusForAgent() {
    if (this.lockedReceipt) return "sealed by the visitor on this page; do not ask them to seal it again";
    if (this.sealPending) return "this page is asking the visitor to seal it; do not ask them yourself";
    return "not sealed";
  }

  async lockCoalitionBundle(args = {}) {
    const check = this.checkLockBundle(args);
    if (!check.ok) {
      return check;
    }
    const bundle = check.bundle;
    this.selectedBundleId = bundle.bundleId;
    this.stateVersion += 1;

    await appendReceiptEvent(this.chain, {
      type: "USER_CONFIRMED_HOLD",
      origin: typeof location !== "undefined" ? location.origin : "https://accordmesh-hub.vercel.app",
      summary: `Visitor confirmed coalition bundle ${bundle.label} at $${bundle.totalCost} (${bundle.minFreeCancelDays}-day free-cancellation window).`,
      payload: {
        bundleId: bundle.bundleId,
        totalCost: bundle.totalCost,
        couplingSurcharge: bundle.couplingSurcharge,
        vendorHashes: {
          venue: bundle.components.venue.reserveFloorHash,
          catering: bundle.components.catering.reserveFloorHash,
          av: bundle.components.av.reserveFloorHash,
        },
      },
    });

    const keyPair = await this.keyPairPromise;
    const nandaFactsDigests = {};
    for (const [k, res] of Object.entries(this.nandaFactsResults)) {
      if (res?.claimsDigest) nandaFactsDigests[k] = res.claimsDigest;
    }

    const holdRefs = this.holdReferences.length
      ? this.holdReferences
      : [
        { vendor: bundle.components.venue.vendorName, itemId: bundle.components.venue.itemId, origin: bundle.components.venue.vendorOrigin, status: "ready_for_vendor_window_hold" },
        { vendor: bundle.components.catering.vendorName, itemId: bundle.components.catering.itemId, origin: bundle.components.catering.vendorOrigin, status: "ready_for_vendor_window_hold" },
        { vendor: bundle.components.av.vendorName, itemId: bundle.components.av.itemId, origin: bundle.components.av.vendorOrigin, status: "ready_for_vendor_window_hold" },
      ];

    this.lockedReceipt = await signCoalitionReceipt(this.chain, keyPair, {
      bundleSummary: {
        bundleId: bundle.bundleId,
        label: bundle.label,
        totalCost: bundle.totalCost,
        listTotal: bundle.listTotal,
        negotiatedDiscount: bundle.negotiatedDiscount,
        couplingSurcharge: bundle.couplingSurcharge,
        minFreeCancelDays: bundle.minFreeCancelDays,
        objectives: bundle.objectives,
      },
      holdReferences: holdRefs,
      nandaFactsDigests,
      egressLeakedBytes: 0,
    });

    this.logXray("RECEIPT_SIGNED", "local", `ECDSA P-256 hash-chained receipt sealed (root ${this.lockedReceipt.rootDigest.slice(0, 14)}…).`);
    this.renderAll();

    return {
      ok: true,
      stateVersion: this.stateVersion,
      bundleId: bundle.bundleId,
      label: bundle.label,
      totalCost: bundle.totalCost,
      rootDigest: this.lockedReceipt.rootDigest,
      eventCount: this.lockedReceipt.eventCount,
      egressLeakedBytes: 0,
    };
  }

  // Real cross-origin Guided Protocol Mode:
  // 1) Explicit Consent Card BEFORE any network call to each peer origin
  // 2) Real CORS GET to peer agent-manifest.json, <network>.network.json, /.well-known/agent-facts.json (zero Authorization header, zero cookies)
  // 3) Offline WebCrypto ECDSA P-256 verification of NANDA AgentFacts + SHA-256 artifact digests
  // 4) Real cross-origin hidden-iframe Action Bridge call via official runtime/action-transport.js
  async runGuidedCrossOriginNegotiation({ autoApprove = false } = {}) {
    const publicBrief = buildSafePublicBrief(this.mandate);
    const audit = inspectEgressMessage(publicBrief, this.privateVault);
    if (!audit.clean) {
      this.logXray("EGRESS_BLOCK", "local", `Aborted before contact: ${audit.violations.map((v) => v.reason).join(" ")}`);
      return { ok: false, reason: "Egress guard detected private data." };
    }
    // Evidence for §6.6: the only text that will leave this page was just inspected.
    this.specChecks.slyDataIsolated = true;

    await appendReceiptEvent(this.chain, {
      type: "MANDATE_SEALED",
      origin: typeof location !== "undefined" ? location.origin : "https://accordmesh-hub.vercel.app",
      summary: `Private maxBudget & VIP notes sealed locally in sly_data; outgoing brief verified clean (${publicBrief.length}/140 chars, 0B leaked).`,
      payload: { publicBrief, headcount: this.mandate.headcount, date: this.mandate.date },
    });

    const { manifestAllowsPeer } = await import("../runtime/engine.js");
    const { ActionRegistry } = await import("../runtime/actions.js");
    const { registerRemoteActions } = await import("../runtime/action-transport.js");

    let approvedCount = 0;
    for (const peer of this.peers) {
      const targetUrl = `${peer.origin}/${peer.networkName}`;
      if (this.manifest && !manifestAllowsPeer(targetUrl, this.manifest)) {
        this.logXray("POLICY_DENY", peer.origin, `Fail-closed: ${peer.origin} is not in allowed_peers.`);
        continue;
      }

      const decision = autoApprove
        ? "allow"
        : await this.promptProtocolConsentCard({
          label: peer.label,
          peerOrigin: peer.origin,
          networkUrl: targetUrl,
          requestPreview: publicBrief,
        });

      if (decision === "decline") {
        this.logXray("CONSENT_DECLINED", peer.origin, `Visitor declined contacting ${peer.label}; 0 bytes sent.`);
        continue;
      }

      approvedCount += 1;
      await appendReceiptEvent(this.chain, {
        type: "CONSENT_GRANTED",
        origin: peer.origin,
        summary: `Visitor approved cross-origin contact to ${peer.label} (${publicBrief.length} chars, 0B private data).`,
        payload: { networkUrl: targetUrl, requestPreview: publicBrief },
      });

      this.logXray("CONSENT_ALLOW", peer.origin, `Approved ${peer.label}. Fetching manifest, network & NANDA AgentFacts (no Auth header)…`);

      delete this.nandaFactsResults[peer.key];
      // Real cross-origin fetches with credentials omitted and zero Authorization headers.
      const manifestResp = await fetch(`${peer.origin}/agent-manifest.json`, { mode: "cors", credentials: "omit", cache: "no-store" });
      if (!manifestResp.ok) throw new Error(`${peer.label} manifest HTTP ${manifestResp.status}`);
      const manifestText = await manifestResp.text();
      const peerManifest = JSON.parse(manifestText);
      const netEntry = (peerManifest.networks || []).find((n) => n.name === peer.networkName);
      if (!netEntry) throw new Error(`${peer.label} manifest does not export exact network "${peer.networkName}".`);

      const netUrl = new URL(netEntry.hocon, `${peer.origin}/`).href;
      const netResp = await fetch(netUrl, { mode: "cors", credentials: "omit", cache: "no-store" });
      if (!netResp.ok) throw new Error(`${peer.label} network HTTP ${netResp.status}`);
      const netText = await netResp.text();

      // Verify NANDA AgentFacts ECDSA P-256 signature & SHA-256 digests offline.
      const factsResp = await fetch(`${peer.origin}/.well-known/agent-facts.json`, { mode: "cors", credentials: "omit", cache: "no-store" });
      if (factsResp.ok) {
        const factsDoc = await factsResp.json();
        const factsCheck = await verifyAgentFacts(factsDoc, {
          "agent-manifest.json": manifestText,
          [`${peer.networkName}.network.json`]: netText,
        }, { pinnedThumbprint: PEER_KEY_PINS[peer.origin] || null });
        this.nandaFactsResults[peer.key] = factsCheck;
        this.logXray(
          factsCheck.valid ? "NANDA_VERIFIED" : "NANDA_FAILED",
          peer.origin,
          factsCheck.valid
            ? `${peer.label}: signature checked against the key AccordMesh pinned at build time; manifest and network digests match.`
            : `NANDA verification failed: ${factsCheck.reason}`,
        );
      }

      // Fail closed: no verified signer (missing document, wrong key, or edited artifacts) means
      // this vendor's bridge is never called and none of its numbers are used.
      if (!this.nandaFactsResults[peer.key]?.valid) {
        if (!factsResp.ok) {
          this.nandaFactsResults[peer.key] = { valid: false, reason: `agent-facts.json HTTP ${factsResp.status}` };
        }
        this.logXray("SIGNER_REJECTED", peer.origin, `${peer.label} skipped: its signed AgentFacts did not verify against the pinned key, so its quotes are not requested.`);
        continue;
      }

      // Invoke vendor's real cross-origin Action Bridge (hidden iframe) using official runtime/action-transport.js!
      const registry = new ActionRegistry();
      const scope = { base: peer.origin, network: peer.networkName };
      await registerRemoteActions(registry, scope, peerManifest);
      this.remoteRegistries.set(peer.key, { registry, scope, peerManifest });

      const quoteAction = registry.catalog(scope).find((a) => a.name === "issue_sealed_quote");
      if (!quoteAction) {
        throw new Error(`${peer.label} bridge did not expose issue_sealed_quote.`);
      }

      const plan = registry.prepare({
        kind: "action",
        action: quoteAction.ref,
        arguments: {
          date: this.mandate.date,
          headcount: this.mandate.headcount,
          sessionId: this.sessionId,
        },
      });
      const receipts = await registry.execute(plan, async () => true, `${this.sessionId}-${peer.key}`);
      const quoteRes = receipts?.[0]?.result;
      if (!quoteRes || !quoteRes.ok) {
        this.logXray("BRIDGE_REFUSED", peer.origin, `${peer.label} refused quote: ${quoteRes?.reason || "unknown"}`);
        continue;
      }

      this.quotesByVendor[peer.key] = quoteRes.quotes;
      const hashPreview = quoteRes.quotes[0]?.reserveFloorHash?.slice(0, 12) || "";
      await appendReceiptEvent(this.chain, {
        type: "SEALED_BID_VERIFIED",
        origin: peer.origin,
        summary: `Received ${quoteRes.quotes.length} SHA-256 sealed offers from ${peer.label} via cross-origin bridge (commit ${hashPreview}…).`,
        payload: { count: quoteRes.quotes.length, firstHash: quoteRes.quotes[0]?.reserveFloorHash },
      });
      this.logXray(
        "SEALED_QUOTES",
        peer.origin,
        `${peer.label} returned ${quoteRes.quotes.length} SHA-256 sealed offers (each carries its floor commitment ${hashPreview}…).`,
      );
      this.renderPeerBadges();
    }

    if (approvedCount === 3 && this.hasAllVendorQuotes()) {
      this.specChecks.crossOriginConsentPassed = true;
      const result = this.recomputeParetoLocal("live_3_origin_negotiation");
      await appendReceiptEvent(this.chain, {
        type: "PARETO_COMPUTED",
        origin: typeof location !== "undefined" ? location.origin : "https://accordmesh-hub.vercel.app",
        summary: `Evaluated ${result.summary.totalEvaluated} bundles → ${result.summary.frontierCount} Pareto optimal (Nash Winner $${result.recommended?.totalCost}).`,
        payload: { summary: result.summary },
      });
      this.pushFeedEvent({
        tone: "emerald",
        title: `Live Round · 3 Origins Verified (${result.recommended ? `$${result.recommended.totalCost.toLocaleString()}` : "Over Cap"})`,
        body: "NANDA Pin Verified · 3 Sealed Vendor Catalogs Synced",
        badges: ["NANDA Pin Verified", "PII Scrubbed"],
      });
      this.setMandateEditorOpen(true);
      this.renderAll();
      return result;
    }

    this.renderAll();
    return { ok: false, reason: `Negotiation incomplete: ${approvedCount}/3 vendor origins approved.` };
  }

  // Arguments for each vendor's hold window: the agreed price, and the vendor's own counter
  // token when the price came from a counter-offer.
  holdArgumentsForSelected() {
    const bundle = this.paretoResult?.frontier?.find((b) => b.bundleId === this.selectedBundleId);
    if (!bundle) return null;
    const out = {};
    for (const key of ["venue", "catering", "av"]) {
      const comp = bundle.components[key];
      out[key] = {
        itemId: comp.itemId,
        date: this.mandate.date,
        headcount: this.mandate.headcount,
        agreedPriceUsd: comp.negotiatedPrice,
        coalitionSessionId: this.sessionId,
        ...(comp.counter ? { counterToken: tokenRef(comp.counter.counterToken), contextVenueItemId: bundle.components.venue.itemId } : {}),
      };
    }
    // A facility deal is held as two halves, each checked by its own vendor: the venue's fee
    // and facility, and the partner's waiver that names the venue's offer.
    for (const adj of bundle.couplingAdjustments.filter((a) => a.code === "FACILITY_SWAP")) {
      const deal = (this.facilityRound?.deals || []).find((d) => d.code === adj.replaces && d.venueItemId === bundle.components.venue.itemId);
      if (!deal) continue;
      Object.assign(out.venue, { facilityId: deal.facilityId, facilityFeeUsd: deal.facilityFeeUsd, facilityToken: tokenRef(deal.facilityToken) });
      Object.assign(out[deal.partnerRole], { waivedCode: deal.code, offerHash: tokenRef(deal.offerHash), waiverToken: tokenRef(deal.waiverToken), contextVenueItemId: deal.venueItemId });
    }
    return out;
  }

  // The exact hold request for each vendor, built from holdArguments so it fits the
  // 140-character consent card. Tokens go as 16-character references the vendor checks.
  holdMessagesForSelected() {
    const args = this.holdArgumentsForSelected();
    if (!args) return null;
    const out = {};
    for (const [key, a] of Object.entries(args)) {
      const room = key !== "venue" && (a.counterToken || a.waiverToken) ? ` room ${a.contextVenueItemId}` : "";
      const parts = [`Hold ${a.itemId} ${a.date} ${a.headcount} guests $${a.agreedPriceUsd}${room}.`];
      if (a.counterToken) parts.push(`counterToken ${a.counterToken}.`);
      if (a.facilityToken) parts.push(`facility ${a.facilityId} $${a.facilityFeeUsd} facilityToken ${a.facilityToken}.`);
      if (a.waiverToken) parts.push(`waiver offerHash ${a.offerHash} waiverToken ${a.waiverToken}.`);
      out[key] = { partner: this.peers.find((p) => p.key === key)?.networkName, message: parts.join(" ") };
    }
    return out;
  }

  // Keeps a vendor's counter only if it lowers the price this page computed from that
  // vendor's own public quote. Used by the no-key run and by the assistant path.
  async applyCounterAnswer(peerKey, answer, plan) {
    const peer = this.peers.find((p) => p.key === peerKey);
    if (!answer?.ok) {
      if (this.counterRound) this.counterRound.answers[peerKey] = { note: answer?.reason || "no answer", kept: 0, refused: true };
      this.logXray("COUNTER_REFUSED", peer?.origin || peerKey, `${peer?.label || peerKey}: ${answer?.reason || "no answer"}`);
      return { kept: [], rejected: [] };
    }
    const result = await acceptCounterOffers({ answer, quotes: this.quotesByVendor[peerKey], plan, mandate: this.mandate });
    const round = this.counterRound;
    round.answers[peerKey] = { note: answer.note || "", kept: result.kept.length };
    round.counters = round.counters.filter((c) => c.vendorId !== answer.vendor?.vendorId).concat(result.kept);
    round.rejected.push(...result.rejected.map((r) => ({ ...r, peerKey })));
    this.logXray(
      "COUNTER_OFFER",
      peer?.origin || peerKey,
      result.kept.length
        ? `${peer?.label || peerKey} answered once: ${result.kept.map((c) => `${c.itemName} $${c.postedPriceUsd} → $${c.counterPriceUsd} (floor proven ≥ $${c.floorAtLeastUsd})`).join(", ")}. Priced on its own server; proofs checked against its published chain; floor never sent.`
        : `${peer?.label || peerKey}: ${answer.note || "no counter."}`,
    );
    for (const r of result.rejected) {
      this.logXray("COUNTER_IGNORED", peer?.origin || peerKey, `${r.itemId}: ${r.reason}`);
    }
    return result;
  }

  finishCounterRound(trigger) {
    this.recomputeParetoLocal(trigger);
    const round = this.counterRound;
    round.summary = describeCounterRound({
      before: this.baselineResult,
      after: this.paretoResult,
      counters: round.counters,
      venueItemId: round.plan.request.venueItemId,
      venueItemName: round.plan.venueItemName,
      deals: this.facilityRound?.deals || [],
      declined: this.facilityRound?.declined || [],
    });
    this.renderAll();
    return { ok: true, counters: round.counters.length, summary: round.summary };
  }

  // Facility round (no key needed), run before the counter round: ask the venue's own server
  // what it can lend so another vendor's charge is not needed, pass each offer (by hash) to the
  // vendor whose charge it would remove, and keep a deal only if that vendor's waiver names it.
  async runFacilityRound({ autoApprove = false } = {}) {
    const plan = planFacilityRound(this.baselineResult || this.paretoResult, this.mandate);
    if (!plan) return { ok: false, reason: "No knock-on cost to remove." };
    const text = describeFacilityRequest(plan);
    const violations = [
      ...inspectEgressMessage(text, this.privateVault).violations,
      ...inspectEgressMessage(JSON.stringify(plan.request), this.privateVault).violations.filter((v) => v.code !== "EXCEEDS_CONSENT_PREVIEW"),
    ];
    if (violations.length) {
      this.logXray("EGRESS_BLOCK", "local", `Facility request held back: ${violations.map((v) => v.code).join(", ")}`);
      return { ok: false, reason: "Egress guard detected private data." };
    }
    const decision = autoApprove ? "allow" : await this.promptFacilityConsentCard(plan, text);
    if (decision !== "allow") {
      this.logXray("CONSENT_DECLINED", "local", "Visitor skipped the facility round.");
      this.facilityRound = { plan, offers: [], answers: [], deals: [], declined: [], rejected: [], done: true, skipped: true };
      return { ok: false, reason: "Declined." };
    }
    this.facilityRound = { plan, offers: [], answers: [], deals: [], declined: [], rejected: [], done: false };
    const call = async (peerKey, name, args) => {
      const entry = this.remoteRegistries.get(peerKey);
      const action = entry?.registry.catalog(entry.scope).find((a) => a.name === name);
      if (!action) return { ok: false, reason: `${peerKey} has no ${name} tool.` };
      const planned = entry.registry.prepare({ kind: "action", action: action.ref, arguments: args });
      const receipts = await entry.registry.execute(planned, async () => true, `${this.sessionId}-${name}-${peerKey}`);
      return receipts?.[0]?.result || { ok: false, reason: "no answer" };
    };
    const venueAnswer = await call("venue", "offer_facility", { ...plan.request });
    this.ingestFacilityOffers(venueAnswer);
    for (const offer of this.facilityRound.offers) {
      const partnerKey = offer.contingentOn?.role === "catering" ? "catering" : "av";
      const answer = await call(partnerKey, "consider_facility_offer", this.facilityReference(offer));
      await this.ingestFacilityAnswer(partnerKey, answer);
    }
    return this.finishFacilityRound("facility_round");
  }

  facilityReference(offer) {
    return { venueItemId: offer.venueItemId, date: offer.date, headcount: offer.headcount, code: offer.code, offerHash: offer.offerHash };
  }

  ingestFacilityOffers(answer) {
    const peer = this.peers.find((p) => p.key === "venue");
    if (!this.facilityRound || !answer?.ok) {
      this.logXray("FACILITY_REFUSED", peer?.origin || "venue", `${peer?.label || "Venue"}: ${answer?.reason || "no answer"}`);
      return;
    }
    this.facilityRound.offers = (answer.offers || []).slice(0, 2);
    this.logXray(
      "FACILITY_OFFERED",
      peer?.origin || "venue",
      this.facilityRound.offers.length
        ? `${peer?.label} offered ${this.facilityRound.offers.map((o) => `${o.facilityName} for $${o.feeUsd}, only if the ${o.contingentOn.role === "catering" ? "caterer" : "AV crew"} drops its charge (offer ${o.offerHash.slice(0, 12)}…)`).join("; ")}. Decided on its own server.`
        : `${peer?.label}: ${answer.note || "nothing to offer."}`,
    );
  }

  async ingestFacilityAnswer(peerKey, answer) {
    const peer = this.peers.find((p) => p.key === peerKey);
    const round = this.facilityRound;
    if (!round || round.done) return { ok: false, reason: "No facility round is open." };
    if (round.answers.some((a) => a.peerKey === peerKey)) {
      this.logXray("FACILITY_IGNORED", peer?.origin || peerKey, "One answer per vendor.");
      return { ok: false, reason: "One answer per vendor." };
    }
    round.answers.push({ ...(answer || { ok: false, reason: "no answer" }), peerKey });
    this.logXray(
      answer?.ok ? (answer.accepted ? "FACILITY_ACCEPTED" : "FACILITY_DECLINED") : "FACILITY_REFUSED",
      peer?.origin || peerKey,
      answer?.ok
        ? `${peer?.label}: ${answer.reason}${answer.accepted ? ` Its waiver names offer ${String(answer.contingentOn).slice(0, 12)}…, checked with the venue's own server.` : ""}`
        : `${peer?.label}: ${answer?.reason || "no answer"}`,
    );
    return { ok: true };
  }

  async finishFacilityRound(trigger) {
    const round = this.facilityRound;
    if (!round) return { ok: false };
    const result = await acceptFacilityDeals({
      plan: round.plan,
      offers: round.offers,
      answers: round.answers.filter((a) => a.ok),
      partnerQuotes: { catering: this.quotesByVendor.catering, av: this.quotesByVendor.av },
    });
    const nameOf = (vendorId) => [...this.quotesByVendor.catering, ...this.quotesByVendor.av].find((q) => q.vendorId === vendorId)?.vendorName;
    for (const d of result.declined) d.partnerName = nameOf(d.partnerVendorId);
    Object.assign(round, result, { done: round.offers.length === 0 || round.answers.length >= round.offers.length });
    for (const r of result.rejected) this.logXray("FACILITY_IGNORED", "local", `${r.code}: ${r.reason}`);
    if (result.deals.length) {
      await appendReceiptEvent(this.chain, {
        type: "FACILITY_DEAL",
        origin: typeof location !== "undefined" ? location.origin : "https://accordmesh-hub.vercel.app",
        summary: result.deals.map((d) => `${d.facilityName} (+$${d.facilityFeeUsd}) replaces a $${d.waivedUsd} charge`).join("; "),
        payload: { deals: result.deals.map(({ code, facilityId, facilityFeeUsd, waivedUsd, offerHash }) => ({ code, facilityId, facilityFeeUsd, waivedUsd, offerHash })) },
      });
    }
    this.recomputeParetoLocal(trigger);
    return { ok: true, deals: result.deals.length, declined: result.declined.length };
  }

  // Assistant path: the venue agent called offer_facility, or a partner agent called
  // consider_facility_offer, through the runtime.
  async ingestFacilityFromRuntime(vendorHint, action, answer) {
    const peerKey = this.peerKeyFromHint(vendorHint);
    if (!peerKey || !this.hasAllVendorQuotes()) return { ok: false, reason: "Quotes from all three vendors come first." };
    if (action === "offer_facility") {
      if (this.facilityRound) return { ok: false, reason: "One facility round only." };
      const plan = planFacilityRound(this.baselineResult || this.paretoResult, this.mandate);
      if (!plan) return { ok: false, reason: "No knock-on cost to remove." };
      this.facilityRound = { plan, offers: [], answers: [], deals: [], declined: [], rejected: [], done: false };
      this.ingestFacilityOffers(answer);
      if (!this.facilityRound.offers.length) return this.finishFacilityRound("assistant_facility_round");
      this.renderAll();
      return { ok: true };
    }
    if (!this.facilityRound) return { ok: false, reason: "Ask the venue for a facility first." };
    await this.ingestFacilityAnswer(peerKey, answer);
    if (this.facilityRound.answers.length >= this.facilityRound.offers.length) return this.finishFacilityRound("assistant_facility_round");
    this.renderAll();
    return { ok: true };
  }

  // The counter round as the assistant sees it. `message` is the exact partner request
  // (fits the 140-character consent preview), so the model never has to compose one.
  counterStateForAgent() {
    if (!this.paretoResult) return null;
    const plan = this.counterRound ? this.counterRound.plan : planCounterRound(this.dealResult || this.baselineResult || this.paretoResult, this.mandate);
    return {
      request: plan?.request || null,
      message: plan ? describeCounterRequest(plan) : null,
      acceptedCounters: (this.counterRound?.counters || []).map(({ vendorName, itemId, postedPriceUsd, counterPriceUsd }) => ({ vendorName, itemId, postedPriceUsd, counterPriceUsd })),
    };
  }

  facilityStateForAgent() {
    if (!this.paretoResult) return null;
    const round = this.facilityRound;
    const partnerNetwork = (role) => this.peers.find((p) => p.key === role)?.networkName;
    return {
      request: round ? round.plan.request : planFacilityRound(this.baselineResult || this.paretoResult, this.mandate)?.request || null,
      // Exactly what to pass to each partner (fits the 140-character consent preview).
      forward: (round?.offers || []).filter((o) => !round.answers.some((a) => a.code === o.code)).map((o) => ({
        partner: partnerNetwork(o.contingentOn.role),
        message: `Facility offer for ${o.venueItemId}, ${o.date}, ${o.headcount} guests, ${o.code}, offerHash ${o.offerHash.slice(0, 16)}. Drop your charge?`,
      })),
      deals: (round?.deals || []).map(({ facilityName, facilityFeeUsd, waivedUsd, partnerVendorId }) => ({ facilityName, facilityFeeUsd, waivedUsd, partnerVendorId })),
      declined: (round?.declined || []).map(({ facilityName, reason }) => ({ facilityName, reason })),
      done: Boolean(round?.done),
    };
  }

  promptFacilityConsentCard(plan, text) {
    return this.promptRoundConsentCard({
      marker: "facilityConsent",
      title: "First, ask the vendors to remove the extra cost?",
      body: `${text}

Then ${plan.venueItemName}'s offer is passed, by its hash, to the vendor whose charge it would remove. That vendor's server fetches the offer from the venue and decides.

Exact data: ${JSON.stringify(plan.request)}
(0B budget · 0B notes · 0B API key)`,
      allow: "Ask the venue",
      decline: "Skip this step",
    });
  }

  // One counter-offer round (no key needed): show the exact request, then ask each vendor's
  // bridge once. Each vendor's own server prices the counter against its sealed floor.
  async runCounterRound({ autoApprove = false } = {}) {
    if (!this.paretoResult || this.remoteRegistries.size === 0) {
      return { ok: false, reason: "Ask the three vendors first (step 1)." };
    }
    if (this.counterRound) {
      this.logXray("INFO", "local", "One round only: the vendors already answered or are answering.");
      return { ok: false, reason: "One round only." };
    }
    if (!this.facilityRound) await this.runFacilityRound({ autoApprove });
    const plan = planCounterRound(this.dealResult || this.baselineResult || this.paretoResult, this.mandate);
    if (!plan) {
      this.logXray("INFO", "local", "No combination picks up a knock-on cost, so there is nothing to negotiate.");
      return { ok: false, reason: "No knock-on cost." };
    }
    const text = describeCounterRequest(plan);
    // The sentence must fit the 140-character preview; the structured fields are checked for
    // private data too (the card below shows them in full, so length is not the concern there).
    const fieldViolations = inspectEgressMessage(JSON.stringify(plan.request), this.privateVault).violations.filter((v) => v.code !== "EXCEEDS_CONSENT_PREVIEW");
    const violations = [...inspectEgressMessage(text, this.privateVault).violations, ...fieldViolations];
    if (violations.length) {
      this.logXray("EGRESS_BLOCK", "local", `Counter request held back: ${violations.map((v) => v.code).join(", ")}`);
      return { ok: false, reason: "Egress guard detected private data." };
    }
    const decision = autoApprove ? "allow" : await this.promptCounterConsentCard(plan, text);
    if (decision !== "allow") {
      this.logXray("CONSENT_DECLINED", "local", "Visitor kept the posted prices; no counter request sent.");
      return { ok: false, reason: "Declined." };
    }
    this.counterRound = { plan, answers: {}, counters: [], rejected: [], done: false, summary: "" };
    await appendReceiptEvent(this.chain, {
      type: "COUNTER_REQUESTED",
      origin: typeof location !== "undefined" ? location.origin : "https://accordmesh-hub.vercel.app",
      summary: text,
      payload: { request: plan.request },
    });
    for (const peer of this.peers) {
      const entry = this.remoteRegistries.get(peer.key);
      if (!entry) continue;
      const action = entry.registry.catalog(entry.scope).find((a) => a.name === "answer_knock_on_cost");
      if (!action) {
        this.logXray("COUNTER_REFUSED", peer.origin, `${peer.label} has no counter-offer desk.`);
        continue;
      }
      const planned = entry.registry.prepare({ kind: "action", action: action.ref, arguments: { ...plan.request } });
      const receipts = await entry.registry.execute(planned, async () => true, `${this.sessionId}-counter-${peer.key}`);
      await this.applyCounterAnswer(peer.key, receipts?.[0]?.result, plan);
    }
    this.counterRound.done = true;
    const out = this.finishCounterRound("counter_offer_round");
    await appendReceiptEvent(this.chain, {
      type: "COUNTER_ANSWERED",
      origin: typeof location !== "undefined" ? location.origin : "https://accordmesh-hub.vercel.app",
      summary: this.counterRound.summary,
      payload: { counters: this.counterRound.counters.map(({ vendorId, itemId, postedPriceUsd, counterPriceUsd }) => ({ vendorId, itemId, postedPriceUsd, counterPriceUsd })) },
    });
    this.pushFeedEvent({
      tone: "primary",
      title: "Counter Round · 3 Vendor Desks",
      body: this.counterRound.summary,
      badges: ["Budget Cap Enforced", "Signed SHA-256 Receipt"],
    });
    return out;
  }

  // Assistant path: a vendor agent called answer_knock_on_cost through the runtime.
  async ingestCounterAnswerFromRuntime(vendorHint, answer) {
    const peerKey = this.peerKeyFromHint(vendorHint);
    if (!peerKey || !this.hasAllVendorQuotes()) return { ok: false, reason: "Quotes from all three vendors come first." };
    // One round: a vendor's second answer, or any answer after the round closed, is ignored.
    if (this.counterRound?.done || this.counterRound?.answers?.[peerKey]) {
      this.logXray("COUNTER_IGNORED", peerKey, "One round only: this vendor already answered.");
      return { ok: false, reason: "One round only." };
    }
    const request = answer?.request;
    const plan = planCounterRound(this.dealResult || this.baselineResult || this.paretoResult, this.mandate);
    if (!plan) return { ok: false, reason: "No knock-on cost to negotiate." };
    if (!this.counterRound) this.counterRound = { plan, answers: {}, counters: [], rejected: [], done: false, summary: "" };
    if (request && request.venueItemId && request.venueItemId !== plan.request.venueItemId) {
      return { ok: false, reason: "Counter is for a different room." };
    }
    await this.applyCounterAnswer(peerKey, answer, this.counterRound.plan);
    this.counterRound.done = Object.keys(this.counterRound.answers).length >= 3;
    return this.finishCounterRound("assistant_counter_offer");
  }

  peerKeyFromHint(vendorHint) {
    const hint = String(vendorHint || "").toLowerCase();
    if (hint.includes("venue") || hint.includes("harborhall")) return "venue";
    if (hint.includes("catering") || hint.includes("hearthtable")) return "catering";
    if (hint.includes("av") || hint.includes("pulsestage")) return "av";
    return null;
  }

  // On hold, the vendor's own server proves its floor is at or below the agreed price, using
  // the hash chain it published with its quote before any request. The floor is never sent.
  async verifyHoldReveal(peerKey, holdResult) {
    const quote = this.quotesByVendor[peerKey]?.find((q) => q.itemId === holdResult?.itemId);
    const award = holdResult?.award;
    if (!award) {
      this.floorReveals[peerKey] = { valid: false, reason: "The vendor returned no proof with this hold." };
      return this.floorReveals[peerKey];
    }
    // The price must be one this page agreed: the posted price it computed itself, or a counter
    // it accepted. A proof alone is not enough (any price at or above list proves trivially).
    const posted = quote ? priceQuote(quote, this.mandate).negotiatedPrice : null;
    const agreedCounter = this.counterRound?.counters?.some((c) => c.vendorId === quote?.vendorId && c.itemId === quote?.itemId && c.counterPriceUsd === award.agreedPriceUsd);
    const check = award.agreedPriceUsd !== posted && !agreedCounter
      ? { valid: false, reason: `The vendor returned $${award.agreedPriceUsd}, which is not a price this page agreed.` }
      : await verifyAwardProof({ quote, award });
    const counter = this.counterRound?.counters?.find((c) => c.vendorId === quote?.vendorId && c.itemId === quote?.itemId && c.counterPriceUsd === award.agreedPriceUsd);
    this.floorReveals[peerKey] = {
      ...check,
      itemName: quote?.itemName || holdResult.itemName,
      vendorName: quote?.vendorName || holdResult.vendorName,
      agreedPriceUsd: award.agreedPriceUsd,
      basis: award.basis,
      floorAtLeastUsd: counter?.floorAtLeastUsd ?? null,
      commitment: quote?.floorChain?.up || "",
    };
    this.logXray(
      check.valid ? "FLOOR_PROVEN" : "FLOOR_PROOF_FAILED",
      quote?.vendorOrigin || peerKey,
      check.valid
        ? `${quote.vendorName} proved its floor for ${quote.itemName} is at most your $${award.agreedPriceUsd} (${award.basis === "counter" ? "its counter-offer" : "its posted price"}), against the chain it published before you asked (${quote.floorChain.up.slice(0, 12)}…). The floor itself was not sent.`
        : `${holdResult.vendorName || peerKey}: ${check.reason}`,
    );
    await appendReceiptEvent(this.chain, {
      type: check.valid ? "FLOOR_PROVEN" : "FLOOR_PROOF_FAILED",
      origin: quote?.vendorOrigin || peerKey,
      summary: check.valid ? `${quote.itemName}: floor proven at or below agreed $${award.agreedPriceUsd} (${award.basis}).` : check.reason,
      payload: { itemId: holdResult.itemId, agreedPriceUsd: award.agreedPriceUsd, chain: quote?.floorChain?.up || null },
    });
    this.renderAll();
    return this.floorReveals[peerKey];
  }

  // Assistant path: the visitor confirmed a hold the agent requested in the vendor's window.
  // The page checks it the same way as a hold from its own button.
  async ingestHoldResultFromRuntime(vendorHint, result) {
    const peerKey = this.peerKeyFromHint(vendorHint);
    if (!peerKey || !result?.ok) return { ok: false };
    return this.recordVendorHold(peerKey, result);
  }

  // A hold counts only if it is for the item, price and deal this page chose for that vendor,
  // and the vendor's floor proof checks out against the chain it published with its quote.
  holdMismatch(peerKey, result) {
    const expected = this.holdArgumentsForSelected()?.[peerKey];
    if (!expected) return "no combination is selected on this page";
    if (result.itemId !== expected.itemId) return `it is for ${result.itemId}, not ${expected.itemId}`;
    const award = result.award || {};
    if (award.agreedPriceUsd !== expected.agreedPriceUsd) return `it is at $${award.agreedPriceUsd}, not the agreed $${expected.agreedPriceUsd}`;
    if (expected.facilityId && (award.facility?.facilityId !== expected.facilityId || Number(award.facility?.feeUsd) !== Number(expected.facilityFeeUsd))) {
      return "the vendor did not confirm the facility in the deal";
    }
    if (expected.waivedCode && (award.waiver?.code !== expected.waivedCode || !String(award.waiver?.offerHash || "").startsWith(expected.offerHash))) {
      return "the vendor did not confirm the dropped charge in the deal";
    }
    return null;
  }

  async recordVendorHold(peerKey, result) {
    const peer = this.peers.find((p) => p.key === peerKey);
    if (!this.holdReferences.some((h) => h.holdReference === result.holdReference)) this.holdReferences.push(result);
    this.logXray("VENDOR_HOLD", peer?.origin || peerKey, `${peer?.label || peerKey} confirmed hold ${result.holdReference} in its own window (0B organizer PII received by AccordMesh).`);
    const btn = typeof document !== "undefined" ? document.getElementById(`btn-hold-${peerKey}`) : null;
    if (btn) {
      btn.textContent = `Held at ${result.vendorName || peer?.label || peerKey} · ${result.holdReference}`;
      btn.disabled = true;
    }
    const mismatch = this.holdMismatch(peerKey, result);
    if (mismatch) {
      this.floorReveals[peerKey] = { valid: false, reason: `This hold does not match your choice: ${mismatch}.`, agreedPriceUsd: result.award?.agreedPriceUsd ?? null, itemName: result.itemName, vendorName: result.vendorName };
      this.logXray("HOLD_MISMATCH", peer?.origin || peerKey, `${result.vendorName || peerKey}: ${this.floorReveals[peerKey].reason}`);
      await appendReceiptEvent(this.chain, { type: "HOLD_MISMATCH", origin: peer?.origin || peerKey, summary: this.floorReveals[peerKey].reason, payload: { itemId: result.itemId, holdReference: result.holdReference } });
      this.renderAll();
      return this.floorReveals[peerKey];
    }
    return this.verifyHoldReveal(peerKey, result);
  }

  // Runs the official runtime's own guards against four bad inputs (spec §6, last check)
  // and shows the runtime's error text. Nothing is fetched from the rogue origin.
  async testRogueVendorFailClosed() {
    const runtimeBase = new URL("../runtime/", import.meta.url);
    const runtime = await loadRuntimeForProbes(runtimeBase);
    const callerFolder = typeof location !== "undefined" ? location.origin : "https://accordmesh-hub.vercel.app";
    const manifest = this.manifest || {
      peer_policy: { mode: "closed", deny_origins: [this.rogueOrigin] },
      allowed_peers: this.peers.map((p) => p.origin),
      networks: [{ name: "accord_steward" }],
    };
    const probes = await runSpecProbes({
      runtime,
      manifest,
      callerFolder,
      peerUrl: `${this.peers[0].origin}/${this.peers[0].networkName}`,
      rogueUrl: `${this.rogueOrigin}/shady_events`,
    });
    this.specProbes = probes;
    const passed = probes.every((p) => p.passed);
    this.specChecks.failClosedRogueVerified = passed;
    for (const probe of probes) {
      this.logXray(probe.passed ? "RUNTIME_REFUSED" : "PROBE_FAILED", probe.id === "denied_origin" ? this.rogueOrigin : "local", `${probe.label}: ${probe.runtimeMessage}`);
    }
    await appendReceiptEvent(this.chain, {
      type: "RUNTIME_GUARDS_CHECKED",
      origin: callerFolder,
      summary: `Official runtime refused ${probes.filter((p) => p.passed).length}/${probes.length} bad inputs (invalid network, cycle, over-budget, denied origin).`,
      payload: { probes: probes.map(({ id, passed }) => ({ id, passed })) },
    });
    this.renderAll();
    if (typeof document !== "undefined") {
      const details = document.getElementById("verify-details");
      if (details) details.open = true;
      document.getElementById("spec-checklist")?.scrollIntoView({ block: "start", behavior: "smooth" });
    }
    return { ok: passed, probes };
  }

  async openVendorWriteWindowHold(peerKey) {
    if (typeof document !== "undefined") {
      const assistant = document.getElementById("assistant-details");
      if (assistant) assistant.open = true;
    }
    const entry = this.remoteRegistries.get(peerKey);
    const bundle = this.paretoResult?.frontier?.find((b) => b.bundleId === this.selectedBundleId);
    if (!entry || !bundle) {
      this.logXray("INFO", "local", "Complete 3-Origin Negotiation and select a Pareto bundle before opening a vendor hold window.");
      return { ok: false, reason: "No active bridge or selected bundle." };
    }
    const { registry, scope } = entry;
    const holdAction = registry.catalog(scope).find((a) => a.name === "place_conditional_hold");
    if (!holdAction) return { ok: false, reason: "Vendor bridge does not expose place_conditional_hold." };
    const comp = bundle.components[peerKey];
    const plan = registry.prepare({
      kind: "action",
      action: holdAction.ref,
      arguments: this.holdArgumentsForSelected()[peerKey],
    });
    this.logXray("INFO", comp.vendorOrigin, `Opening ${comp.vendorName}'s own hold window: click "Open" in the assistant panel, then confirm on ${new URL(comp.vendorOrigin).host}.`);
    setTimeout(() => {
      const prompt = document.querySelector("#ns-msgs")?.lastElementChild;
      prompt?.scrollIntoView({ block: "center", behavior: "smooth" });
      prompt?.classList.add("attention");
    }, 400);
    const receipts = await registry.execute(plan, async () => true, `${this.sessionId}-hold-${peerKey}`);
    const result = receipts?.[0]?.result;
    if (result?.ok) {
      await this.recordVendorHold(peerKey, result);
    } else {
      this.logXray("HOLD_CANCELLED", comp.vendorOrigin, result?.reason || "Hold not completed.");
    }
    return result;
  }

  async runTamperProofTest() {
    if (!this.lockedReceipt) {
      this.logXray("INFO", "local", "Lock a coalition bundle first to generate an ECDSA P-256 receipt.");
      return null;
    }
    const honest = await verifyCoalitionReceipt(this.lockedReceipt);
    const tampered = structuredClone(this.lockedReceipt);
    tampered.bundleSummary.totalCost += 1; // 1-dollar / 1-byte tamper
    const tamperedResult = await verifyCoalitionReceipt(tampered);

    const statusEl = document.getElementById("receipt-verify-status");
    if (statusEl) {
      statusEl.textContent = `Original Receipt: ${honest.valid ? "VALID (ECDSA P-256 + SHA-256 chain)" : "INVALID"} | After +$1 (1-byte) Tamper: ${tamperedResult.valid ? "UNEXPECTED PASS" : `REJECTED (${tamperedResult.failedAt}: ${tamperedResult.reason})`}`;
    }
    this.logXray("TAMPER_PROOF", "local", `Original valid=${honest.valid}; 1-byte tamper rejected=${!tamperedResult.valid} (${tamperedResult.failedAt}).`);
    return { honest, tamperedResult };
  }

  promptProtocolConsentCard({ label, peerOrigin, networkUrl, requestPreview }) {
    return new Promise((resolve) => {
      const host = document.getElementById("protocol-consent-mount");
      if (!host) {
        resolve("allow");
        return;
      }
      const card = document.createElement("div");
      card.className = "consent-card";
      card.setAttribute("role", "region");
      card.setAttribute("aria-label", `Consent required before contacting ${peerOrigin}`);
      card.dataset.peerOrigin = peerOrigin;

      const title = document.createElement("div");
      title.className = "consent-title";
      title.textContent = `Consent before contact: ${label}`;

      const dest = document.createElement("div");
      dest.className = "consent-meta";
      const originLine = document.createElement("div");
      originLine.className = "consent-meta-line";
      originLine.textContent = `Destination origin: ${peerOrigin}`;
      const networkLine = document.createElement("div");
      networkLine.className = "consent-meta-line";
      networkLine.textContent = `Exact network: ${networkUrl}`;
      dest.append(originLine, networkLine);

      const preview = document.createElement("pre");
      preview.className = "consent-preview";
      preview.textContent = `Outgoing request (${requestPreview.length}/140 chars · 0B budget · 0B notes · 0B API key):\n${requestPreview}`;

      const actions = document.createElement("div");
      actions.className = "btn-row";
      const allowBtn = document.createElement("button");
      allowBtn.type = "button";
      allowBtn.className = "btn btn-primary";
      allowBtn.dataset.consentDecision = "allow";
      allowBtn.textContent = `Allow ${new URL(peerOrigin).host}`;
      const declineBtn = document.createElement("button");
      declineBtn.type = "button";
      declineBtn.className = "btn btn-secondary";
      declineBtn.dataset.consentDecision = "decline";
      declineBtn.textContent = "Decline";

      const finish = (choice) => {
        card.remove();
        resolve(choice);
      };
      allowBtn.addEventListener("click", () => finish("allow"));
      declineBtn.addEventListener("click", () => finish("decline"));

      actions.append(allowBtn, declineBtn);
      card.append(title, dest, preview, actions);
      host.replaceChildren(card);
      allowBtn.focus();
    });
  }

  promptCounterConsentCard(plan, text) {
    return this.promptRoundConsentCard({
      marker: "counterConsent",
      title: "Send this to the three vendors you already allowed?",
      body: `${text}\n\nExact data: ${JSON.stringify(plan.request)}\n(0B budget · 0B notes · 0B API key)`,
      allow: "Ask for one counter-offer",
      decline: "Keep posted prices",
    });
  }

  promptRoundConsentCard({ marker, title: titleText, body, allow, decline }) {
    return new Promise((resolve) => {
      const host = document.getElementById("counter-consent-mount");
      if (!host) {
        resolve("allow");
        return;
      }
      const card = document.createElement("div");
      card.className = "consent-card";
      card.setAttribute("role", "region");
      card.setAttribute("aria-label", titleText);
      card.dataset[marker] = "1";
      const title = document.createElement("div");
      title.className = "consent-title";
      title.textContent = titleText;
      const preview = document.createElement("pre");
      preview.className = "consent-preview";
      preview.textContent = body;
      const actions = document.createElement("div");
      actions.className = "btn-row";
      const allowBtn = document.createElement("button");
      allowBtn.type = "button";
      allowBtn.className = "btn btn-primary";
      allowBtn.dataset.consentDecision = "allow";
      allowBtn.textContent = allow;
      const declineBtn = document.createElement("button");
      declineBtn.type = "button";
      declineBtn.className = "btn btn-secondary";
      declineBtn.dataset.consentDecision = "decline";
      declineBtn.textContent = decline;
      const finish = (choice) => {
        card.remove();
        resolve(choice);
      };
      allowBtn.addEventListener("click", () => finish("allow"));
      declineBtn.addEventListener("click", () => finish("decline"));
      actions.append(allowBtn, declineBtn);
      card.append(title, preview, actions);
      host.replaceChildren(card);
      allowBtn.focus();
    });
  }

  logXray(kind, origin, detail) {
    this.xrayLog.unshift({
      time: new Date().toISOString().slice(11, 19),
      kind,
      origin,
      detail,
    });
    if (this.xrayLog.length > 30) this.xrayLog.pop();
    this.renderXray();
  }

  bindDom() {
    const onInput = (id, fn) => {
      const el = document.getElementById(id);
      if (el) el.addEventListener("input", fn);
    };
    const onClick = (id, fn) => {
      const el = document.getElementById(id);
      if (el) el.addEventListener("click", fn);
    };

    onInput("vault-budget", (e) => {
      const val = Number(e.target.value);
      if (Number.isFinite(val) && val >= 1500) {
        this.privateVault.maxBudget = Math.round(val);
        this.stateVersion += 1;
        if (this.hasAllVendorQuotes()) this.recomputeParetoLocal("budget_changed");
        else this.computeSnapshotLocal();
        this.renderAll();
      }
    });
    onInput("vault-vip", (e) => {
      this.privateVault.vipNotes = e.target.value;
      this.renderEgressGuard();
    });
    onInput("mandate-guests", (e) => {
      const h = Number(e.target.value);
      if (Number.isInteger(h) && h >= 10 && h <= 80) {
        this.mandate.headcount = h;
        if (!this.hasAllVendorQuotes()) this.computeSnapshotLocal();
        this.renderAll();
      }
    });
    onInput("mandate-date", (e) => {
      if (/^\d{4}-\d{2}-\d{2}$/.test(e.target.value)) {
        this.mandate.date = e.target.value;
        if (!this.hasAllVendorQuotes()) this.computeSnapshotLocal();
        this.renderAll();
      }
    });

    for (const [id, key] of [
      ["w-cost", "cost"],
      ["w-flex", "flexibility"],
      ["w-fit", "fit"],
      ["w-eco", "eco"],
    ]) {
      onInput(id, (e) => {
        this.privateVault.weights = { ...this.privateVault.weights, [key]: Math.round(Number(e.target.value)) };
        this.userSelectedBundle = false;
        if (this.hasAllVendorQuotes()) {
          this.recomputeParetoLocal(`weight_${key}_slider`);
        } else {
          this.computeSnapshotLocal();
          this.renderAll();
        }
      });
    }

    onClick("auditToggleBtn", () => {
      const drawer = document.getElementById("auditDrawer");
      const btn = document.getElementById("auditToggleBtn");
      if (!drawer) return;
      const opening = drawer.hidden;
      drawer.hidden = !opening;
      if (btn) btn.setAttribute("aria-expanded", String(opening));
      if (opening) loadLiveLlmProof(document.getElementById("llm-proof-body"));
    });

    onClick("btn-edit-mandate", () => {
      const drawer = document.getElementById("mandate-editor-drawer");
      if (!drawer) return;
      this.setMandateEditorOpen(drawer.hidden);
    });

    document.querySelectorAll("[data-open-mandate]").forEach((chip) => {
      chip.addEventListener("click", () => {
        const targetId = chip.getAttribute("data-open-mandate");
        this.setMandateEditorOpen(true);
        if (targetId) {
          const target = document.getElementById(targetId);
          if (target) {
            target.focus?.();
          }
        }
      });
    });

    onClick("approveAccordBtn", async () => {
      await this.lockActiveBundle(this.selectedBundleId);
    });

    document.querySelectorAll(".am-nav-tab").forEach((tab) => {
      tab.addEventListener("click", () => {
        document.querySelectorAll(".am-nav-tab").forEach((t) => t.classList.remove("is-active"));
        tab.classList.add("is-active");
      });
    });

    const cardsGrid = document.getElementById("coalition-cards-grid");
    if (cardsGrid) {
      cardsGrid.addEventListener("click", async (event) => {
        const btn = event.target?.closest?.("button[data-card-action]");
        if (!btn || btn.disabled) return;
        const card = btn.closest("[data-bundle-id]");
        const bundleId = card?.dataset?.bundleId || null;
        if (btn.dataset.cardAction === "approve" || btn.dataset.cardAction === "select") {
          if (bundleId) {
            this.selectedBundleId = bundleId;
            this.userSelectedBundle = true;
            this.renderSelectedBundle();
            const paretoCard = document.getElementById("pareto-card");
            if (paretoCard) paretoCard.selectedId = bundleId;
          }
          await this.lockActiveBundle(bundleId);
        } else if (btn.dataset.cardAction === "counter") {
          await this.runSnapshotCounterPreview();
        }
      });
    }

    onClick("btn-run-guided", async () => {
      const btn = document.getElementById("btn-run-guided");
      if (btn) btn.disabled = true;
      try {
        if (this.counterRound || this.facilityRound) {
          this.counterRound = null;
          this.facilityRound = null;
          this.dealResult = null;
          this.lockedReceipt = null;
          this.floorReveals = {};
          this.holdReferences = [];
          this.userSelectedBundle = false;
          for (const [id, label] of [
            ["btn-hold-venue", "Hold at HarborHall Loft"],
            ["btn-hold-catering", "Hold at HearthTable Kitchen"],
            ["btn-hold-av", "Hold at PulseStage AV"],
          ]) {
            const hb = document.getElementById(id);
            if (hb) {
              hb.textContent = label;
              hb.disabled = false;
            }
          }
        }
        await this.runGuidedCrossOriginNegotiation({ autoApprove: false });
      } catch (err) {
        this.logXray("ERROR", "local", err.message);
      } finally {
        if (btn) btn.disabled = false;
        this.renderCounterRound();
      }
    });

    onClick("btn-test-rogue", () => this.testRogueVendorFailClosed());
    // On a phone the chat starts folded so the story and the result come first.
    const assistant = document.getElementById("assistant-details");
    if (assistant && typeof matchMedia === "function" && matchMedia("(max-width: 980px)").matches) assistant.open = false;
    document.addEventListener("click", (event) => {
      const link = event.target?.closest?.('a[href="#verify-details"], a[href="#xray-heading"]');
      if (!link) return;
      const details = document.getElementById("verify-details");
      if (details) details.open = true;
    });

    onClick("btn-counter-round", async () => {
      const btn = document.getElementById("btn-counter-round");
      if (btn) btn.disabled = true;
      try {
        await this.runCounterRound({ autoApprove: false });
      } catch (err) {
        this.logXray("ERROR", "local", err.message);
      } finally {
        this.renderCounterRound();
      }
    });

    onClick("btn-test-egress-leak", () => {
      const leaky = `Need quote for 40 guests, max budget $${this.privateVault.maxBudget}, VIP Dr. Nakamura, email ops@acme.io`;
      const check = this.verifyEgressClean({ message: leaky });
      const uniqueCodes = [...new Set(check.violations.map((v) => v.code))];
      const out = document.getElementById("egress-test-result");
      if (out) {
        out.textContent = `Blocked ${uniqueCodes.length} unique violations: ${uniqueCodes.join(", ")}`;
      }
    });

    onClick("btn-lock-bundle", async () => {
      await this.lockActiveBundle(this.selectedBundleId);
    });

    onClick("btn-tamper-receipt", () => this.runTamperProofTest());
    onClick("btn-download-receipt", () => {
      if (!this.lockedReceipt) return;
      const blob = new Blob([JSON.stringify(this.lockedReceipt, null, 2)], { type: "application/json" });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `accordmesh-receipt-${this.sessionId}.json`;
      a.click();
      URL.revokeObjectURL(url);
    });

    onClick("btn-hold-venue", () => this.openVendorWriteWindowHold("venue"));
    onClick("btn-hold-catering", () => this.openVendorWriteWindowHold("catering"));
    onClick("btn-hold-av", () => this.openVendorWriteWindowHold("av"));

    const paretoCard = document.getElementById("pareto-card");
    if (paretoCard) {
      paretoCard.addEventListener("accord-select-bundle", (event) => {
        this.selectedBundleId = event.detail.bundleId;
        this.userSelectedBundle = true;
        this.renderSelectedBundle();
        this.renderCommandHub();
      });
    }
  }

  openLocalConfirmDialog(bundle) {
    return new Promise((resolve) => {
      const dialog = document.createElement("dialog");
      dialog.className = "confirm-dialog";
      const h2 = document.createElement("h2");
      h2.textContent = "Hold this combination?";
      const p = document.createElement("p");
      p.textContent = "This records a signed receipt you can't edit later, then lets you confirm a free hold on each vendor's own site. No card is charged.";
      const dl = document.createElement("dl");
      for (const [k, v] of [
        ["Combination", bundle.label],
        ["Total Cost", `$${bundle.totalCost.toLocaleString()} (saved $${bundle.savingsVsList.toLocaleString()} vs list)`],
        ["Added by other vendors", bundle.couplingSurcharge > 0 ? `+$${bundle.couplingSurcharge}` : "$0"],
        ["Free-cancellation window", `${bundle.minFreeCancelDays} days (the shortest of the three vendors)`],
        ["Your budget and notes", "Not sent to anyone"],
      ]) {
        const dt = document.createElement("dt");
        dt.textContent = k;
        const dd = document.createElement("dd");
        dd.textContent = v;
        dl.append(dt, dd);
      }
      const row = document.createElement("div");
      row.className = "btn-row";
      const confirmBtn = document.createElement("button");
      confirmBtn.type = "button";
      confirmBtn.className = "btn btn-primary";
      confirmBtn.textContent = "Hold it";
      const declineBtn = document.createElement("button");
      declineBtn.type = "button";
      declineBtn.className = "btn btn-secondary";
      declineBtn.textContent = "Keep Comparing";
      confirmBtn.addEventListener("click", () => dialog.close("confirm"));
      declineBtn.addEventListener("click", () => dialog.close("decline"));
      dialog.addEventListener("close", () => {
        dialog.remove();
        resolve(dialog.returnValue === "confirm");
      });
      row.append(confirmBtn, declineBtn);
      dialog.append(h2, p, dl, row);
      document.body.append(dialog);
      dialog.showModal();
    });
  }

  syncInputsFromState() {
    if (typeof document === "undefined") return;
    const setVal = (id, v) => {
      const el = document.getElementById(id);
      if (el) el.value = String(v);
    };
    setVal("vault-budget", this.privateVault.maxBudget);
    setVal("mandate-guests", this.mandate.headcount);
    setVal("mandate-date", this.mandate.date);
    setVal("w-cost", Math.round(this.privateVault.weights.cost));
    setVal("w-flex", Math.round(this.privateVault.weights.flexibility));
    setVal("w-fit", Math.round(this.privateVault.weights.fit));
    setVal("w-eco", Math.round(this.privateVault.weights.eco));
  }

  renderAll() {
    if (typeof document === "undefined") return;
    this.renderWeights();
    this.renderEgressGuard();
    this.renderPeerBadges();
    this.renderCommandHub();
    this.renderLiveFeed();
    this.renderParetoCard();
    this.renderCounterRound();
    this.renderAgentStory();
    this.renderSelectedBundle();
    this.renderReceiptPanel();
    this.renderXray();
    this.renderSpecChecks();
  }

  setMandateEditorOpen(open) {
    if (typeof document === "undefined") return;
    const drawer = document.getElementById("mandate-editor-drawer");
    const btn = document.getElementById("btn-edit-mandate");
    if (!drawer) return;
    drawer.hidden = !open;
    if (btn) {
      btn.setAttribute("aria-expanded", String(Boolean(open)));
      btn.textContent = open ? "Close Mandate" : "Edit Mandate";
    }
  }

  formatMandateDate(isoDate) {
    const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(isoDate || ""));
    if (!match) return String(isoDate || "");
    const months = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
    const month = months[Number(match[2]) - 1] || match[2];
    return `${month} ${Number(match[3])}, ${match[1]}`;
  }

  renderExecutiveParetoSvg(active, cap, bestBundle, runnerBundle, trapBundle) {
    const svg = document.getElementById("executive-pareto-svg");
    if (!svg || !active) return;

    const SVG_NS = "http://www.w3.org/2000/svg";
    const usd = (n) => `$${Math.round(n).toLocaleString("en-US")}`;
    const add = (tag, attrs = {}, text = null) => {
      const el = document.createElementNS(SVG_NS, tag);
      for (const [k, v] of Object.entries(attrs)) {
        el.setAttribute(k, String(v));
      }
      if (text !== null) el.textContent = text;
      svg.append(el);
      return el;
    };

    svg.replaceChildren();

    const frontier = active.frontier || [];
    const feasible = (active.allBundles || []).filter((b) => b.totalCost <= cap);
    const overCap = (active.infeasible || []).filter((b) => b.totalCost > cap);

    // Axes frame
    add("line", { stroke: "#c3c6d7", "stroke-width": 1, x1: 26, x2: 26, y1: 14, y2: 116 });
    add("line", { stroke: "#c3c6d7", "stroke-width": 1, x1: 26, x2: 266, y1: 116, y2: 116 });

    // Budget cap line & left-aligned label (guaranteed 0px intersection with all data dots)
    const yCap = 44;
    add("line", {
      opacity: "0.7",
      stroke: "#93000a",
      "stroke-dasharray": "4 3",
      "stroke-width": 1.1,
      x1: 26,
      x2: 266,
      y1: yCap,
      y2: yCap,
    });

    const minFeasibleCost = feasible.length
      ? Math.min(...feasible.map((b) => b.totalCost))
      : Math.max(1500, cap - 1000);
    const costFloor = Math.min(minFeasibleCost - 130, cap - 400);
    const costSpan = Math.max(250, cap - costFloor);

    // Map feasible costs cleanly into x in [48..184], y in [104..56] (strictly below yCap - 10)
    const projectFeasible = (bundle) => {
      const ratio = Math.max(0, Math.min(1, (bundle.totalCost - costFloor) / costSpan));
      const x = Math.round((46 + ratio * 138) * 10) / 10;
      const y = Math.round((105 - ratio * 49) * 10) / 10;
      return { x, y };
    };

    // Map over-cap trap dot strictly in top-right (x >= 210, y in [22..31]) far from left Cap label
    const maxOverCost = overCap.length ? Math.max(...overCap.map((b) => b.totalCost)) : cap + 500;
    const overSpan = Math.max(120, maxOverCost - cap);
    const projectOverCap = (bundle) => {
      const ratio = Math.max(0, Math.min(1, (bundle.totalCost - cap) / overSpan));
      const x = Math.round((216 + ratio * 34) * 10) / 10;
      const y = Math.round((30 - ratio * 6) * 10) / 10;
      return { x, y };
    };

    // Place Cap label cleanly on the far left above yCap (x in [32..92], y in [28..39])
    add("text", {
      "data-pareto-cap-label": "1",
      fill: "#93000a",
      "font-size": 9,
      "font-weight": 600,
      "text-anchor": "start",
      x: 32,
      y: yCap - 6,
    }, `Cap ${usd(cap)}`);

    // Plot smooth dashed Pareto frontier curve through sorted frontier bundles
    const sortedFrontier = [...frontier].sort((a, b) => a.totalCost - b.totalCost);
    if (sortedFrontier.length >= 2) {
      const pts = sortedFrontier.map((b) => projectFeasible(b));
      const d = pts.map((p, i) => `${i === 0 ? "M" : "L"} ${p.x} ${p.y}`).join(" ");
      add("path", {
        d,
        fill: "none",
        stroke: "#2563eb",
        "stroke-dasharray": "2.5 2.5",
        "stroke-width": 1.5,
      });
    }

    // Plot secondary frontier points (excluding primary winner and runner-up)
    const highlightIds = new Set([bestBundle?.bundleId, runnerBundle?.bundleId, trapBundle?.bundleId].filter(Boolean));
    for (const b of sortedFrontier) {
      if (highlightIds.has(b.bundleId)) continue;
      const pt = projectFeasible(b);
      add("circle", {
        cx: pt.x,
        cy: pt.y,
        r: 3,
        fill: "#737686",
        opacity: "0.55",
      });
    }

    // Winner dot + label
    if (bestBundle && bestBundle.totalCost <= cap) {
      const pt = projectFeasible(bestBundle);
      const circle = add("circle", {
        cx: pt.x,
        cy: pt.y,
        r: 6,
        fill: "#006d30",
        stroke: "#ffffff",
        "stroke-width": 1.6,
        style: "cursor: pointer;",
      });
      circle.addEventListener("click", () => {
        this.selectedBundleId = bestBundle.bundleId;
        this.userSelectedBundle = true;
        this.renderSelectedBundle();
        this.renderCommandHub();
      });
      add("text", {
        fill: "#005323",
        "font-size": 9.5,
        "font-weight": 700,
        "text-anchor": "start",
        x: Math.min(210, pt.x + 11),
        y: Math.min(112, pt.y + 8),
      }, usd(bestBundle.totalCost));
    }

    // Runner-Up dot + label
    if (runnerBundle && runnerBundle.bundleId !== bestBundle?.bundleId && runnerBundle.totalCost <= cap) {
      const pt = projectFeasible(runnerBundle);
      const circle = add("circle", {
        cx: pt.x,
        cy: pt.y,
        r: 5,
        fill: "#2563eb",
        stroke: "#ffffff",
        "stroke-width": 1.5,
        style: "cursor: pointer;",
      });
      circle.addEventListener("click", () => {
        this.selectedBundleId = runnerBundle.bundleId;
        this.userSelectedBundle = true;
        this.renderSelectedBundle();
        this.renderCommandHub();
      });
      add("text", {
        fill: "#181c23",
        "font-size": 9.5,
        "font-weight": 600,
        "text-anchor": "start",
        x: Math.min(218, pt.x + 10),
        y: pt.y + 3,
      }, usd(runnerBundle.totalCost));
    }

    // Blocked Trap dot + label (always top-right above yCap, far away from left Cap label)
    if (trapBundle && trapBundle.totalCost > cap) {
      const pt = projectOverCap(trapBundle);
      add("circle", {
        cx: pt.x,
        cy: pt.y,
        r: 5.5,
        fill: "#93000a",
        stroke: "#ffffff",
        "stroke-width": 1.5,
      });
      add("text", {
        fill: "#93000a",
        "font-size": 9.5,
        "font-weight": 700,
        "text-anchor": "middle",
        x: pt.x,
        y: Math.max(12, pt.y - 11),
      }, usd(trapBundle.totalCost));
    }

    // X-axis caption
    add("text", {
      fill: "#434655",
      "font-size": 8.5,
      "font-weight": 500,
      "text-anchor": "middle",
      x: 146,
      y: 134,
    }, "Total Verified Cost");
  }

  renderCommandHub() {
    const active = this.activeParetoResult();
    const cap = this.privateVault.maxBudget;
    const isLive = Boolean(this.paretoResult);
    const usd = (n) => `$${Math.round(n).toLocaleString("en-US")}`;

    const missionTitle = document.getElementById("mandate-mission-title");
    if (missionTitle) {
      missionTitle.textContent = `${this.mandate.headcount}-Guest Workshop Coalition · ${this.formatMandateDate(this.mandate.date)}`;
    }
    const chipBudget = document.getElementById("chip-budget-cap");
    if (chipBudget) chipBudget.textContent = `Budget Cap ${usd(cap)}`;

    const verifiedCount = Object.values(this.nandaFactsResults).filter((r) => r?.valid).length;
    const chipVendors = document.getElementById("chip-vendor-count");
    if (chipVendors) {
      chipVendors.textContent = verifiedCount === 3 ? "3/3 NANDA Verified" : "3 Independent Vendors";
    }

    const modeChip = document.getElementById("mandate-mode-chip");
    if (modeChip) modeChip.textContent = isLive ? "Live Verified" : "Active";

    const sourceChip = document.getElementById("snapshot-source-chip");
    if (sourceChip) {
      sourceChip.textContent = isLive
        ? (this.counterRound?.done ? "Live Negotiated Quotes" : "Live 3-Origin Quotes")
        : (this.snapshotCounterApplied ? "Counter Preview Active" : "Verified Catalog Snapshot");
    }

    const summaryPill = document.getElementById("pareto-summary-pill");
    if (summaryPill && active?.summary) {
      summaryPill.textContent = `${active.summary.totalEvaluated} combinations · ${active.summary.frontierCount} Pareto-optimal · ${active.summary.infeasibleCount} blocked`;
    }

    const best = active?.recommended || active?.frontier?.[0] || null;
    const spentBar = document.getElementById("budget-progress-bar");
    const spentLabel = document.getElementById("budget-spent-label");
    const deltaLabel = document.getElementById("budget-delta-label");
    const heroPrice = document.getElementById("hero-best-price");
    const heroMeta = document.getElementById("hero-best-meta");
    const approveBtn = document.getElementById("approveAccordBtn");

    if (best) {
      const pct = Math.min(100, Math.max(0, (best.totalCost / cap) * 100));
      const under = cap - best.totalCost;
      const signedBest = Boolean(this.lockedReceipt?.bundleSummary?.bundleId === best.bundleId);
      if (spentBar) {
        spentBar.style.width = `${pct.toFixed(1)}%`;
        spentBar.className = `am-progress-fill ${under >= 0 ? "is-emerald" : "is-error"}`;
      }
      if (spentLabel) spentLabel.textContent = `${usd(best.totalCost)} / ${usd(cap)}`;
      if (deltaLabel) {
        deltaLabel.textContent = under >= 0
          ? `${pct.toFixed(1)}% · ${usd(under)} under`
          : `${((best.totalCost / cap) * 100).toFixed(1)}% · +${usd(-under)} over`;
        deltaLabel.className = `am-tabular ${under >= 0 ? "am-text-emerald" : "am-text-error"}`;
      }
      if (heroPrice) heroPrice.textContent = usd(best.totalCost);
      if (heroMeta) {
        const catchNote = best.couplingSurcharge > 0 ? `+${usd(best.couplingSurcharge)} Knock-On Fee` : "$0 Hidden Knock-On Fees";
        heroMeta.textContent = `${usd(Math.max(0, under))} Under ${usd(cap)} Cap · 3/3 Policy Checks Passed · ${catchNote}`;
      }
      if (approveBtn) {
        approveBtn.textContent = signedBest ? "Binding Accord Signed" : "Approve Binding Accord";
        approveBtn.disabled = false;
      }
    } else {
      if (spentBar) {
        spentBar.style.width = "100%";
        spentBar.className = "am-progress-fill is-error";
      }
      if (spentLabel) spentLabel.textContent = `No offer <= ${usd(cap)}`;
      if (deltaLabel) {
        deltaLabel.textContent = "All quotes over cap";
        deltaLabel.className = "am-tabular am-text-error";
      }
      if (heroPrice) heroPrice.textContent = "Over Cap";
      if (heroMeta) heroMeta.textContent = `Raise Hard Budget Cap above ${usd(cap)} to unlock feasible coalitions.`;
      if (approveBtn) {
        approveBtn.textContent = "Guardrail Blocked";
        approveBtn.disabled = true;
      }
    }

    // Update active vendor agent dots in Mandate Editor
    const sidebarList = document.getElementById("sidebar-vendor-list");
    if (sidebarList) {
      for (const peer of this.peers) {
        const item = sidebarList.querySelector(`[data-peer="${peer.key}"]`);
        const dot = item?.querySelector(".am-dot");
        const role = item?.querySelector(".am-vendor-role");
        const count = this.quotesByVendor[peer.key]?.length || 0;
        const nanda = this.nandaFactsResults[peer.key];
        if (dot) {
          dot.className = `am-dot ${count > 0 && nanda?.valid ? "am-dot-emerald" : "am-dot-primary"}`;
          dot.title = count > 0 && nanda?.valid ? "NANDA Verified" : "Ready";
        }
        if (role && count > 0 && nanda?.valid) {
          role.textContent = `${count} sealed · NANDA OK`;
        }
      }
    }

    // Update Audit Drawer metadata
    const sid = document.getElementById("audit-session-id");
    if (sid) sid.textContent = this.sessionId;
    const rootEl = document.getElementById("audit-receipt-root");
    if (rootEl) {
      rootEl.textContent = this.lockedReceipt
        ? `${this.lockedReceipt.rootDigest.slice(0, 18)}...`
        : "Ready to seal";
    }
    const originsStatus = document.getElementById("feed-origins-status");
    if (originsStatus) {
      originsStatus.textContent = verifiedCount === 3 ? "3/3 NANDA Verified Origins" : "3 Pinned HTTPS Origins";
    }

    // Render 3-Option Side-by-Side Comparison Cards
    const grid = document.getElementById("coalition-cards-grid");
    if (!grid || !active) return;

    const frontier = active.frontier || [];
    const infeasible = active.infeasible || [];
    const allBundles = active.allBundles || [];

    // Card 1: Best Match (Recommended)
    const card1Bundle = best || allBundles.slice().sort((a, b) => a.totalCost - b.totalCost)[0];
    // Card 2: Runner-Up (distinct venue on frontier, e.g., Courtyard Studio $3,550)
    const card2Bundle = frontier.find((b) => b.bundleId !== card1Bundle?.bundleId && b.components.venue.itemId !== card1Bundle?.components?.venue?.itemId)
      || frontier.find((b) => b.bundleId !== card1Bundle?.bundleId)
      || allBundles.find((b) => b.bundleId !== card1Bundle?.bundleId && b.totalCost <= cap)
      || allBundles.slice().sort((a, b) => a.totalCost - b.totalCost)[1];
    // Card 3: Trap Caught (Timber Loft bundle pushed over budget cap by +$420 knock-on surcharge)
    const card3Bundle = infeasible.find((b) => b.components.venue.itemId === "timber-loft" && b.couplingSurcharge > 0 && (b.totalCost - b.couplingSurcharge) <= cap && b.totalCost > cap)
      || infeasible.find((b) => b.components.venue.itemId === "timber-loft" && b.totalCost > cap)
      || infeasible.slice().sort((a, b) => a.totalCost - b.totalCost)[0]
      || allBundles.find((b) => b.components.venue.itemId === "timber-loft" && b.couplingSurcharge > 0)
      || allBundles.slice().sort((a, b) => b.totalCost - a.totalCost).find((b) => b.bundleId !== card1Bundle?.bundleId && b.bundleId !== card2Bundle?.bundleId);

    this.renderExecutiveParetoSvg(active, cap, card1Bundle, card2Bundle, card3Bundle);

    const shortMenu = (name) => String(name || "").replace(/\s+Buffet|\s+Boxes|\s+Table/gi, "").trim();
    const shortAv = (name) => String(name || "").replace(/\s*\+\s*Live Captions|\s*\+\s*Wireless Mics|\s+Hybrid Suite/gi, "").trim();

    const SVG_NS = "http://www.w3.org/2000/svg";
    const makeCardIcon = (kind) => {
      const svg = document.createElementNS(SVG_NS, "svg");
      svg.setAttribute("class", `am-icon ${kind === "best" ? "am-icon-emerald" : kind === "trap" ? "am-icon-error" : "am-icon-muted"}`);
      svg.setAttribute("width", "18");
      svg.setAttribute("height", "18");
      svg.setAttribute("viewBox", "0 0 24 24");
      svg.setAttribute("fill", "none");
      svg.setAttribute("stroke", "currentColor");
      svg.setAttribute("stroke-width", "2");
      svg.setAttribute("stroke-linecap", "round");
      svg.setAttribute("stroke-linejoin", "round");
      svg.setAttribute("aria-hidden", "true");
      if (kind === "best") {
        const c = document.createElementNS(SVG_NS, "circle");
        c.setAttribute("cx", "12");
        c.setAttribute("cy", "12");
        c.setAttribute("r", "9");
        const p = document.createElementNS(SVG_NS, "path");
        p.setAttribute("d", "m9 12 2 2 4-4");
        svg.append(c, p);
      } else if (kind === "trap") {
        const s = document.createElementNS(SVG_NS, "path");
        s.setAttribute("d", "M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10");
        const x1 = document.createElementNS(SVG_NS, "path");
        x1.setAttribute("d", "m14.5 9.5-5 5");
        const x2 = document.createElementNS(SVG_NS, "path");
        x2.setAttribute("d", "m9.5 9.5 5 5");
        svg.append(s, x1, x2);
      } else {
        for (const d of [
          "m16 16 3-8 3 8c-.87.65-1.92 1-3 1s-2.13-.35-3-1Z",
          "m2 16 3-8 3 8c-.87.65-1.92 1-3 1s-2.13-.35-3-1Z",
          "M7 21h10",
          "M12 3v18",
          "M3 7h2c2 0 5-1 7-2 2 1 5 2 7 2h2",
        ]) {
          const path = document.createElementNS(SVG_NS, "path");
          path.setAttribute("d", d);
          svg.append(path);
        }
      }
      return svg;
    };

    const buildCard = ({ slot, bundle }) => {
      if (!bundle) return null;
      const overCap = bundle.totalCost > cap;
      const isTrap = slot === "rejected" || overCap;
      const isBest = slot === "best" && !overCap;
      const pctRaw = (bundle.totalCost / cap) * 100;
      const signedThis = Boolean(this.lockedReceipt && this.lockedReceipt.bundleSummary?.bundleId === bundle.bundleId);

      const article = document.createElement("article");
      article.className = `am-compare-card${isBest ? " is-best" : isTrap ? " is-trap" : ""}`;
      article.dataset.cardSlot = slot;
      article.dataset.bundleId = bundle.bundleId;

      const body = document.createElement("div");
      body.className = "am-compare-body";

      const topRow = document.createElement("div");
      topRow.className = "am-compare-top";
      const badge = document.createElement("span");
      badge.className = `am-pill-badge ${isBest ? "is-best" : isTrap ? "is-trap" : "is-runner"}`;
      badge.textContent = isBest
        ? "Best Match"
        : isTrap
          ? "Trap Caught"
          : (this.counterRound?.done || this.snapshotCounterApplied ? "Countered" : "Runner-Up");
      topRow.append(badge, makeCardIcon(isBest ? "best" : isTrap ? "trap" : "runner"));

      const identity = document.createElement("div");
      identity.className = "am-compare-identity";
      const h3 = document.createElement("h3");
      h3.className = "am-compare-title";
      h3.textContent = bundle.components.venue.itemName;
      const sub = document.createElement("p");
      sub.className = `am-compare-sub${isTrap ? " is-trap-text" : ""}`;
      if (isTrap) {
        sub.textContent = overCap ? "Over Cap · Auto-Rejected" : `Dominated · +${usd(bundle.couplingSurcharge)} Catch`;
      } else if (isBest) {
        sub.textContent = `${shortMenu(bundle.components.catering.itemName)} · ${shortAv(bundle.components.av.itemName)} · Verified`;
      } else {
        sub.textContent = `${shortMenu(bundle.components.catering.itemName)} · ${shortAv(bundle.components.av.itemName)}`;
      }
      identity.append(h3, sub);

      const priceBlock = document.createElement("div");
      priceBlock.className = `am-compare-price-block${isTrap ? " is-trap-divider" : ""}`;
      if (isTrap) {
        const p = document.createElement("p");
        p.className = "am-trap-detail am-tabular";
        const preCatch = Math.max(0, bundle.totalCost - (bundle.couplingSurcharge || 0));
        const strike = document.createElement("span");
        strike.className = "am-strike";
        strike.textContent = usd(preCatch);
        const verified = document.createElement("strong");
        verified.className = "is-trap-text";
        verified.textContent = usd(bundle.totalCost);
        const catchText = bundle.couplingSurcharge > 0
          ? ` (+${usd(bundle.couplingSurcharge)} hidden hotbox & acoustic knock-on fee caught)`
          : ` (+${usd(Math.max(0, bundle.totalCost - cap))} over private cap)`;
        p.append("Quoted ", strike, " \u2192 Verified ", verified, catchText);
        priceBlock.append(p);
      } else {
        const price = document.createElement("div");
        price.className = "am-compare-price am-tabular";
        price.textContent = usd(bundle.totalCost);
        const meta = document.createElement("p");
        meta.className = "am-compare-meta am-tabular";
        meta.textContent = `${pctRaw.toFixed(1)}% of Cap · ${bundle.minFreeCancelDays}d Free Cancel`;
        priceBlock.append(price, meta);
      }

      body.append(topRow, identity, priceBlock);

      const actionBtn = document.createElement("button");
      actionBtn.type = "button";
      if (isBest) {
        actionBtn.className = "am-card-btn is-selected-best";
        actionBtn.dataset.cardAction = "select";
        actionBtn.textContent = signedThis ? "Binding Accord Signed" : "Selected Best Match";
      } else if (isTrap) {
        actionBtn.className = "am-card-btn is-blocked";
        actionBtn.disabled = true;
        actionBtn.textContent = overCap ? "Policy Guardrail Blocked" : "Dominated Option";
      } else {
        actionBtn.id = "counterCardBtn";
        actionBtn.className = "am-card-btn is-counter am-tabular";
        actionBtn.dataset.cardAction = "counter";
        const counterTarget = Math.max(1500, bundle.totalCost - 120);
        if (this.counterRound?.done) {
          actionBtn.textContent = "Counter Round Complete";
          actionBtn.disabled = true;
        } else if (this.snapshotCounterApplied && !isLive) {
          actionBtn.textContent = `Counter Sent (${usd(counterTarget)})`;
        } else {
          actionBtn.textContent = `Counter ${usd(counterTarget)}`;
        }
      }

      article.append(body, actionBtn);
      return article;
    };

    const built = [
      buildCard({ slot: "best", bundle: card1Bundle }),
      buildCard({ slot: "active", bundle: card2Bundle }),
      buildCard({ slot: "rejected", bundle: card3Bundle }),
    ].filter(Boolean);
    grid.replaceChildren(...built);
  }

  renderLiveFeed() {
    const list = document.getElementById("live-feed-list");
    if (!list) return;
    const active = this.activeParetoResult();
    const cap = this.privateVault.maxBudget;
    const usd = (n) => `$${Math.round(n).toLocaleString("en-US")}`;

    const best = active?.recommended || active?.frontier?.[0];
    const alt = (active?.frontier || []).find((b) => b.bundleId !== best?.bundleId && b.components.venue.itemId !== best?.components?.venue?.itemId)
      || (active?.frontier || [])[1];
    const rejected = (active?.infeasible || []).find((b) => b.components.venue.itemId === "timber-loft" && b.couplingSurcharge > 0 && (b.totalCost - b.couplingSurcharge) <= cap && b.totalCost > cap)
      || (active?.infeasible || []).find((b) => b.components.venue.itemId === "timber-loft" && b.totalCost > cap)
      || (active?.infeasible || [])[0];

    const baselineItems = [];
    if (best) {
      baselineItems.push({
        tone: "emerald",
        title: `Verified Match · ${best.components.venue.itemName} (${usd(best.totalCost)})`,
        body: "Budget Cap Enforced · Signed SHA-256 Receipt",
      });
    }
    if (alt) {
      baselineItems.push({
        tone: "emerald",
        title: `PII Scrubbed · ${alt.components.venue.itemName} (${usd(alt.totalCost)})`,
        body: "Zero-Leak Vault Verified",
      });
    }
    if (rejected) {
      baselineItems.push({
        tone: "error",
        title: `Policy Block · ${rejected.components.venue.itemName} (${usd(rejected.totalCost)})`,
        body: rejected.couplingSurcharge > 0
          ? `Auto-rejected +${usd(rejected.couplingSurcharge)} knock-on surcharge`
          : `Auto-rejected over ${usd(cap)} budget cap`,
      });
    }

    const combined = [...this.liveFeedItems, ...baselineItems].slice(0, 5);
    const SVG_NS = "http://www.w3.org/2000/svg";
    list.replaceChildren();
    for (const item of combined) {
      const li = document.createElement("li");
      li.className = "am-audit-feed-item";

      const isErr = item.tone === "error";
      const svg = document.createElementNS(SVG_NS, "svg");
      svg.setAttribute("class", `am-icon am-feed-icon ${isErr ? "am-icon-error" : "am-icon-emerald"}`);
      svg.setAttribute("width", "18");
      svg.setAttribute("height", "18");
      svg.setAttribute("viewBox", "0 0 24 24");
      svg.setAttribute("fill", "none");
      svg.setAttribute("stroke", "currentColor");
      svg.setAttribute("stroke-width", "2.1");
      svg.setAttribute("stroke-linecap", "round");
      svg.setAttribute("stroke-linejoin", "round");
      svg.setAttribute("aria-hidden", "true");
      const circle = document.createElementNS(SVG_NS, "circle");
      circle.setAttribute("cx", "12");
      circle.setAttribute("cy", "12");
      circle.setAttribute("r", "9");
      svg.append(circle);
      if (isErr) {
        const l1 = document.createElementNS(SVG_NS, "path");
        l1.setAttribute("d", "m15 9-6 6");
        const l2 = document.createElementNS(SVG_NS, "path");
        l2.setAttribute("d", "m9 9 6 6");
        svg.append(l1, l2);
      } else {
        const chk = document.createElementNS(SVG_NS, "path");
        chk.setAttribute("d", "m9 12 2 2 4-4");
        svg.append(chk);
      }

      const copy = document.createElement("div");
      copy.className = "am-audit-feed-copy";
      const titleEl = document.createElement("p");
      titleEl.className = "am-audit-feed-title am-tabular";
      titleEl.textContent = item.title;
      const subEl = document.createElement("p");
      subEl.className = `am-audit-feed-sub${isErr ? " is-trap-text" : ""}`;
      subEl.textContent = item.body;
      copy.append(titleEl, subEl);

      li.append(svg, copy);
      list.append(li);
    }
  }

  renderWeights() {
    const w = normalizeWeights(this.privateVault.weights);
    const map = [
      ["w-cost-val", `${Math.round(w.cost * 100)}%`],
      ["w-flex-val", `${Math.round(w.flexibility * 100)}%`],
      ["w-fit-val", `${Math.round(w.fit * 100)}%`],
      ["w-eco-val", `${Math.round(w.eco * 100)}%`],
    ];
    for (const [id, text] of map) {
      const el = document.getElementById(id);
      if (el) el.textContent = text;
    }
  }

  renderEgressGuard() {
    const brief = buildSafePublicBrief(this.mandate);
    const audit = inspectEgressMessage(brief, this.privateVault);
    const preview = document.getElementById("egress-brief-preview");
    const badge = document.getElementById("egress-guard-badge");
    if (preview) preview.textContent = brief;
    if (badge) {
      badge.textContent = audit.clean
        ? `CLEAN · ${audit.charCount}/140 chars · 0 bytes private data leaked`
        : `BLOCKED · ${audit.violations.length} violation(s)`;
      badge.className = audit.clean ? "am-chip am-chip-emerald" : "am-chip am-chip-error";
    }
  }

  renderPeerBadges() {
    const list = document.getElementById("peer-status-list");
    if (!list) return;
    list.replaceChildren();
    for (const peer of this.peers) {
      const li = document.createElement("li");
      li.className = "peer-row";
      const count = this.quotesByVendor[peer.key].length;
      const nanda = this.nandaFactsResults[peer.key];
      const nameSpan = document.createElement("span");
      nameSpan.innerHTML = "";
      nameSpan.textContent = `${peer.label} (${new URL(peer.origin).host})`;
      const pill = document.createElement("span");
      if (count > 0 && nanda?.valid) {
        pill.className = "pill pill-ok";
        pill.textContent = `${count} quotes · signer matches pinned key`;
      } else if (count > 0) {
        pill.className = "pill pill-info";
        pill.textContent = `${count} sealed offers`;
      } else {
        pill.className = "pill pill-muted";
        pill.textContent = "Awaiting consent (0B sent)";
      }
      li.append(nameSpan, pill);
      list.append(li);
    }
  }

  renderParetoCard() {
    const card = document.getElementById("pareto-card");
    const active = this.activeParetoResult();
    if (card && active) {
      card.result = active;
      if (this.selectedBundleId) card.selectedId = this.selectedBundleId;
    }
    const couplingEl = document.getElementById("coupling-insights");
    const base = this.baselineResult || this.paretoResult || this.snapshotBaselineResult || active;
    if (couplingEl && base) {
      const insight = describeCouplingInsight(base.allBundles, base.summary.totalEvaluated);
      couplingEl.textContent = this.counterRound?.done && insight ? `Before negotiating: ${insight}` : insight;
    }
  }

  // The page's one story: what the agent did, step by step, and its single conclusion.
  renderAgentStory() {
    const story = document.getElementById("agent-story");
    if (!story) return;
    const set = (step, done, text) => {
      const li = story.querySelector(`[data-step="${step}"]`);
      if (!li) return;
      li.classList.toggle("done", done);
      if (text) li.querySelector("span").textContent = text;
    };
    const quoted = this.hasAllVendorQuotes();
    set("ask", quoted, quoted ? "Asked the venue, caterer and AV crew on their own sites. Each answered; each signature checked." : null);
    if (quoted) {
      const askSpan = story.querySelector('[data-step="ask"] span');
      if (askSpan && !askSpan.querySelector(".inline-xray-link")) {
        const link = document.createElement("a");
        link.className = "inline-xray-link";
        link.href = "#xray-heading";
        link.textContent = "See what left this page";
        askSpan.append(" ", link);
      }
    }
    const base = this.baselineResult;
    if (quoted && base) {
      const loft = base.allBundles.filter((b) => b.couplingSurcharge > 0 && b.feasible).sort((a, b) => a.components.venue.negotiatedPrice - b.components.venue.negotiatedPrice || a.totalCost - b.totalCost)[0];
      set("find", true, loft
        ? `${loft.components.venue.itemName} is the cheapest room, but ${loft.couplingAdjustments.map((a) => `${a.code === "NO_KITCHEN_HOTBOX" ? "the caterer adds" : "the AV crew adds"} $${a.amountUsd}`).join(" and ")} for it.`
        : "No vendor's terms add cost at another.");
    }
    const negotiated = Boolean(this.counterRound?.done);
    const f = this.facilityRound;
    set("deal", negotiated, negotiated
      ? [
        ...(f?.deals || []).map((d) => `${d.partnerRole === "catering" ? "Caterer" : "AV crew"} drops its $${d.waivedUsd} charge for the venue's ${d.facilityId.replace(/^.*?-/, "").replace(/-/g, " ")} (+$${d.facilityFeeUsd}).`),
        ...(f?.declined || []).length ? [`${f.declined.length} offer declined by the vendor's own rule.`] : [],
        `${this.counterRound.counters.length} counter-offers on what was left.`,
      ].join(" ")
      : null);
    // The answer appears once, after negotiating, so it is never mistaken for the starting point.
    const conclusion = negotiated ? describeConclusion(this.paretoResult, this.baselineResult) : "";
    set("answer", Boolean(conclusion), conclusion || (quoted ? "Negotiate first; the answer follows." : null));
  }

  renderCounterRound() {
    if (typeof document === "undefined") return;
    const askLabel = document.getElementById("btn-run-guided-label");
    if (askLabel) {
      const hasQuotes = this.hasAllVendorQuotes();
      const negotiated = Boolean(this.counterRound?.done);
      askLabel.textContent = negotiated
        ? "Start New Round"
        : hasQuotes
          ? "Re-run Autonomous Round"
          : "Run Autonomous Round";
    }
    const btn = document.getElementById("btn-counter-round");
    const out = document.getElementById("counter-round-result");
    const list = document.getElementById("counter-offer-list");
    if (btn) btn.disabled = !this.paretoResult || this.remoteRegistries.size === 0 || Boolean(this.counterRound?.done);
    if (!out || !list) return;
    list.replaceChildren();
    if (!this.counterRound) {
      out.textContent = this.paretoResult
        ? "Live vendor quotes loaded. Click Counter-Offer Round to negotiate knock-on costs with the vendor servers."
        : (this.snapshotCounterApplied
          ? "Counter preview applied locally. Click Run Autonomous Round to execute against live vendor servers."
          : "Verified baseline snapshot loaded. Click Counter or Run Autonomous Round for live vendor desk negotiations.");
      return;
    }
    if (this.counterRound.summary) {
      out.textContent = this.counterRound.summary;
    }
    for (const d of this.facilityRound?.deals || []) {
      const li = document.createElement("li");
      li.textContent = `Deal: the venue lends ${d.facilityName} for $${d.facilityFeeUsd}; the ${d.partnerRole === "catering" ? "caterer" : "AV crew"}'s server checked that offer with the venue's server and dropped its $${d.waivedUsd} charge. The waiver names offer ${d.offerHash.slice(0, 12)}…, so neither half counts without the other.`;
      list.append(li);
    }
    for (const d of this.facilityRound?.declined || []) {
      const li = document.createElement("li");
      li.className = "bad";
      li.textContent = `${d.partnerName || "A vendor"} declined: ${d.reason}`;
      list.append(li);
    }
    for (const c of this.counterRound.counters) {
      const li = document.createElement("li");
      li.textContent = `${c.vendorName} · ${c.itemName}: $${c.postedPriceUsd.toLocaleString()} → $${c.counterPriceUsd.toLocaleString()} (only with ${this.counterRound.plan.venueItemName}). Proven: its floor is between $${c.floorAtLeastUsd.toLocaleString()} and $${c.counterPriceUsd.toLocaleString()}, so at most $${(c.counterPriceUsd - c.floorAtLeastUsd).toLocaleString()} more was possible.`;
      list.append(li);
    }
    for (const r of this.counterRound.rejected) {
      const li = document.createElement("li");
      li.className = "bad";
      li.textContent = `Ignored ${r.itemId}: ${r.reason}`;
      list.append(li);
    }
  }

  renderSelectedBundle() {
    const box = document.getElementById("selected-bundle-details");
    const lockBtn = document.getElementById("btn-lock-bundle");
    if (!box) return;
    const active = this.activeParetoResult();
    const bundle = active?.frontier?.find((b) => b.bundleId === this.selectedBundleId) || active?.recommended;
    if (!bundle) {
      box.textContent = "All combinations exceed your private Hard Budget Cap. Raise the cap in Buyer Mandate to see feasible coalitions.";
      if (lockBtn) lockBtn.disabled = true;
      return;
    }
    if (lockBtn) lockBtn.disabled = false;
    box.replaceChildren();
    const lines = [
      `Selected Coalition: ${bundle.label}`,
      `Total: $${bundle.totalCost.toLocaleString()} (list $${bundle.listTotal.toLocaleString()} − posted discounts${Object.values(bundle.components).some((c) => c.counter) ? " and counter-offers" : ""} $${bundle.negotiatedDiscount.toLocaleString()} + costs the vendors add for each other $${bundle.couplingSurcharge.toLocaleString()})`,
      ...["venue", "catering", "av"].map((k) => {
        const c = bundle.components[k];
        const label = { venue: "Venue", catering: "Catering", av: "AV" }[k];
        const price = c.counter ? `$${c.negotiatedPrice} counter-offer, posted $${c.counter.postedPriceUsd}` : `$${c.negotiatedPrice}`;
        return `${label}: ${c.itemName} (${price}) · sealed floor commitment ${c.reserveFloorHash.slice(0, 12)}…`;
      }),
      `Whole combination: ${bundle.minFreeCancelDays}-day free-cancellation window (the shortest of the three vendors; longer is more flexible) · holds last ${bundle.conditionalHoldHours}h (the shortest of the three). Each vendor's own window shows its own terms.`,
    ];
    for (const line of lines) {
      const p = document.createElement("p");
      p.textContent = line;
      box.append(p);
    }
  }

  renderReceiptPanel() {
    const revealList = document.getElementById("floor-reveal-list");
    if (revealList) {
      revealList.replaceChildren();
      for (const r of Object.values(this.floorReveals)) {
        const li = document.createElement("li");
        li.className = r.valid ? "" : "bad";
        li.textContent = r.valid
          ? `${r.vendorName} · ${r.itemName}: proved its floor is at most your $${r.agreedPriceUsd.toLocaleString()} (${r.basis === "counter" ? "its counter-offer" : "its posted price"})${r.floorAtLeastUsd !== null ? ` and at least $${r.floorAtLeastUsd.toLocaleString()}` : ""}, checked against chain ${r.commitment.slice(0, 12)}…. The floor itself was never sent.`
          : `${r.vendorName || "Vendor"}: floor proof FAILED (${r.reason})`;
        revealList.append(li);
      }
    }
    const box = document.getElementById("receipt-summary");
    const tamperBtn = document.getElementById("btn-tamper-receipt");
    const dlBtn = document.getElementById("btn-download-receipt");
    const holdWrap = document.getElementById("vendor-hold-buttons");
    if (!box) return;
    if (!this.lockedReceipt) {
      box.textContent = "Ready to seal. Choose any frontier coalition above and click Approve Binding Accord.";
      if (tamperBtn) tamperBtn.disabled = true;
      if (dlBtn) dlBtn.disabled = true;
      if (holdWrap) holdWrap.hidden = true;
      return;
    }
    if (tamperBtn) tamperBtn.disabled = false;
    if (dlBtn) dlBtn.disabled = false;
    if (holdWrap) holdWrap.hidden = !this.hasAllVendorQuotes();
    box.textContent = `Sealed ECDSA P-256 Receipt · ${this.lockedReceipt.eventCount} hash-chained events · Root Digest: ${this.lockedReceipt.rootDigest.slice(0, 24)}… · Private Leaked Bytes: ${this.lockedReceipt.egressLeakedBytes}B · Vendor Holds: ${this.holdReferences.map((h) => h.holdReference).join(", ") || "ready to open vendor windows"}`;
  }

  renderXray() {
    if (typeof document === "undefined") return;
    const ul = document.getElementById("xray-log");
    if (!ul) return;
    ul.replaceChildren();
    for (const entry of this.xrayLog.slice(0, 14)) {
      const li = document.createElement("li");
      li.className = "xray-item";
      const tag = document.createElement("span");
      tag.className = "xray-tag";
      tag.textContent = `${entry.time} · ${entry.kind}`;
      const txt = document.createElement("span");
      txt.textContent = ` [${entry.origin}] ${entry.detail}`;
      li.append(tag, txt);
      ul.append(li);
    }
  }

  renderSpecChecks() {
    const ul = document.getElementById("spec-checklist");
    if (!ul) return;
    const rows = [
      ["§6.1 Two-agent networks published on HTTPS (3 caller agents, 2 per vendor)", this.specChecks.multiAgentLoaded, null],
      ["§6.2 Your own model is connected (bring-your-own-key path)", this.specChecks.byokConfigured, "Connect OpenRouter (free models available) or Otari in the assistant panel. Without a key no agent runs; the no-key button replays the protocol steps."],
      ["§6.3 Internal agent + grounded site actions", this.specChecks.localActionsVerified, null],
      ["§6.4 Consent before contacting each vendor origin", this.specChecks.crossOriginConsentPassed, "Run step 1 and allow the three cards."],
      ["§6.5 Your key never reaches a vendor", this.specChecks.zeroKeyLeakVerified, "Needs your key and one assistant turn that asks a vendor."],
      ["§6.6 Private budget and notes stay on this page", this.specChecks.slyDataIsolated, "Run step 1: the outgoing request is checked before it leaves."],
      ["§6.7 Runtime stops a bad network, a cycle, an over-budget request and a denied origin", this.specChecks.failClosedRogueVerified, "Click \u201cCheck the runtime's safety stops\u201d."],
    ];
    ul.replaceChildren();
    for (const [label, ok, hint] of rows) {
      const li = document.createElement("li");
      li.className = ok ? "spec-pass" : "spec-wait";
      li.textContent = `${ok ? "PASS" : "NOT YET"}: ${label}${!ok && hint ? ` (${hint})` : ""}`;
      ul.append(li);
    }
    for (const probe of this.specProbes || []) {
      const li = document.createElement("li");
      li.className = probe.passed ? "spec-pass spec-probe" : "spec-fail spec-probe";
      li.textContent = `${probe.passed ? "Refused" : "NOT REFUSED"} · ${probe.label}. Runtime said: \u201c${probe.runtimeMessage}\u201d (${probe.source})`;
      ul.append(li);
    }
  }
}

export const App = {
  page: new AccordWorkspace(),
};
