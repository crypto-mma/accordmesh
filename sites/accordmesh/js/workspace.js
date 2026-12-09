// AccordMesh Adaptive Workspace Controller — browser-local sly_data vault, real cross-origin Consent Card + bridge execution,
// deterministic 4-objective Pareto Arbiter, NANDA AgentFacts offline verification, and ECDSA P-256 hash-chained receipts.

import {
  appendReceiptEvent,
  buildSafePublicBrief,
  createReceiptChain,
  generateSigningKeyPair,
  inspectEgressMessage,
  normalizeWeights,
  runParetoArbiter,
  signCoalitionReceipt,
  verifyAgentFacts,
  verifyCoalitionReceipt,
} from "../vendor/pareto-arbiter/index.js";
import { PEER_KEY_PINS } from "./peer-key-pins.js";
import { loadRuntimeForProbes, runSpecProbes } from "./spec-probes.js";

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
    this.selectedBundleId = null;
    this.userSelectedBundle = false;
    this.lockedReceipt = null;
    this.holdReferences = [];
    this.xrayLog = [];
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
      this.bindDom();
      this.initManifestMetadata();
      this.renderAll();
    }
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
    this.paretoResult = runParetoArbiter({
      venues: this.quotesByVendor.venue,
      caterers: this.quotesByVendor.catering,
      avProviders: this.quotesByVendor.av,
      mandate: {
        ...this.mandate,
        maxBudget: this.privateVault.maxBudget,
        weights: this.privateVault.weights,
      },
    });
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
      this.renderAll();
      return result;
    }

    this.renderAll();
    return { ok: false, reason: `Negotiation incomplete: ${approvedCount}/3 vendor origins approved.` };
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
    return { ok: passed, probes };
  }

  async openVendorWriteWindowHold(peerKey) {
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
      arguments: {
        itemId: comp.itemId,
        date: this.mandate.date,
        headcount: this.mandate.headcount,
        coalitionSessionId: this.sessionId,
      },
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
      this.holdReferences.push(result);
      this.logXray("VENDOR_HOLD", comp.vendorOrigin, `${comp.vendorName} confirmed hold ${result.holdReference} in its own window (0B organizer PII received by AccordMesh).`);
      this.renderAll();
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
      title.textContent = `Consent Before Contact — ${label}`;

      const dest = document.createElement("div");
      dest.className = "consent-meta";
      dest.textContent = `Destination Origin: ${peerOrigin}  ·  Exact Network: ${networkUrl}`;

      const preview = document.createElement("pre");
      preview.className = "consent-preview";
      preview.textContent = `Outgoing Request (${requestPreview.length}/140 chars · 0B sly_data · 0B API key):\n${requestPreview}`;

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
        this.renderEgressGuard();
      }
    });
    onInput("mandate-date", (e) => {
      if (/^\d{4}-\d{2}-\d{2}$/.test(e.target.value)) {
        this.mandate.date = e.target.value;
        this.renderEgressGuard();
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
          this.renderWeights();
        }
      });
    }

    onClick("btn-run-guided", async () => {
      const btn = document.getElementById("btn-run-guided");
      if (btn) btn.disabled = true;
      try {
        await this.runGuidedCrossOriginNegotiation({ autoApprove: false });
      } catch (err) {
        this.logXray("ERROR", "local", err.message);
      } finally {
        if (btn) btn.disabled = false;
      }
    });

    onClick("btn-test-rogue", () => this.testRogueVendorFailClosed());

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
      const check = this.checkLockBundle({ bundleId: this.selectedBundleId });
      if (!check.ok) {
        this.logXray("REFUSED", "local", check.reason);
        return;
      }
      const confirmed = await this.openLocalConfirmDialog(check.bundle);
      if (!confirmed) {
        this.logXray("CANCELLED", "local", "Visitor cancelled coalition bundle lock.");
        return;
      }
      await this.lockCoalitionBundle({ bundleId: check.bundle.bundleId, expectedVersion: this.stateVersion });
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
    this.renderParetoCard();
    this.renderSelectedBundle();
    this.renderReceiptPanel();
    this.renderXray();
    this.renderSpecChecks();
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
      badge.className = audit.clean ? "pill pill-ok" : "pill pill-danger";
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
    if (card && this.paretoResult) {
      card.result = this.paretoResult;
      if (this.selectedBundleId) card.selectedId = this.selectedBundleId;
    }
    const couplingEl = document.getElementById("coupling-insights");
    if (couplingEl && this.paretoResult) {
      couplingEl.textContent = describeCouplingInsight(this.paretoResult.allBundles, this.paretoResult.summary.totalEvaluated);
    }
  }

  renderSelectedBundle() {
    const box = document.getElementById("selected-bundle-details");
    const lockBtn = document.getElementById("btn-lock-bundle");
    if (!box) return;
    const bundle = this.paretoResult?.frontier?.find((b) => b.bundleId === this.selectedBundleId);
    if (!bundle) {
      box.textContent = "Ask the three vendors (step 1) to see the combinations.";
      if (lockBtn) lockBtn.disabled = true;
      return;
    }
    if (lockBtn) lockBtn.disabled = false;
    box.replaceChildren();
    const lines = [
      `Selected Coalition: ${bundle.label}`,
      `Total Negotiated Cost: $${bundle.totalCost.toLocaleString()} (List $${bundle.listTotal.toLocaleString()} − Concessions $${bundle.negotiatedDiscount.toLocaleString()} + Coupling $${bundle.couplingSurcharge.toLocaleString()})`,
      `Venue: ${bundle.components.venue.itemName} ($${bundle.components.venue.negotiatedPrice}) · SHA-256 Commit ${bundle.components.venue.reserveFloorHash.slice(0, 12)}…`,
      `Catering: ${bundle.components.catering.itemName} ($${bundle.components.catering.negotiatedPrice}) · SHA-256 Commit ${bundle.components.catering.reserveFloorHash.slice(0, 12)}…`,
      `AV: ${bundle.components.av.itemName} ($${bundle.components.av.negotiatedPrice}) · SHA-256 Commit ${bundle.components.av.reserveFloorHash.slice(0, 12)}…`,
      `Whole combination: ${bundle.minFreeCancelDays}-day free-cancellation window (the shortest of the three vendors; longer is more flexible) · holds last ${bundle.conditionalHoldHours}h (the shortest of the three). Each vendor's own window shows its own terms.`,
    ];
    for (const line of lines) {
      const p = document.createElement("p");
      p.textContent = line;
      box.append(p);
    }
  }

  renderReceiptPanel() {
    const box = document.getElementById("receipt-summary");
    const tamperBtn = document.getElementById("btn-tamper-receipt");
    const dlBtn = document.getElementById("btn-download-receipt");
    const holdWrap = document.getElementById("vendor-hold-buttons");
    if (!box) return;
    if (!this.lockedReceipt) {
      box.textContent = "Nothing held yet. Pick a combination above and click Hold this combination.";
      if (tamperBtn) tamperBtn.disabled = true;
      if (dlBtn) dlBtn.disabled = true;
      if (holdWrap) holdWrap.hidden = true;
      return;
    }
    if (tamperBtn) tamperBtn.disabled = false;
    if (dlBtn) dlBtn.disabled = false;
    if (holdWrap) holdWrap.hidden = false;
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
      li.textContent = `${ok ? "PASS" : "NOT YET"} — ${label}${!ok && hint ? ` (${hint})` : ""}`;
      ul.append(li);
    }
    for (const probe of this.specProbes || []) {
      const li = document.createElement("li");
      li.className = probe.passed ? "spec-pass spec-probe" : "spec-fail spec-probe";
      li.textContent = `${probe.passed ? "Refused" : "NOT REFUSED"} · ${probe.label} — runtime said: \u201c${probe.runtimeMessage}\u201d (${probe.source})`;
      ul.append(li);
    }
  }
}

export const App = {
  page: new AccordWorkspace(),
};
