import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { ActionRegistry } from "../runtime/actions.js";
import { AgentNetwork, validateNetwork } from "../runtime/kernel.js";
import { manifestAllowsPeer } from "../runtime/engine.js";
import { buildToolTable, dispatchToolCall } from "../runtime/runner.js";
import { TraceBus } from "../runtime/trace.js";
import { registerActions as registerBridgeActions } from "../bridge/bridge-actions.js";
import { createSealedQuote, verifyAgentFacts } from "../vendor/pareto-arbiter/index.js";

const BASE = "https://accordmesh-hub.vercel.app";
const NETWORK = "accord_steward";

const { registerActions } = await import("../site-actions.js");
const { App } = await import("../js/workspace.js");
const { AssistantMount } = await import("../site.js");

test("accordmesh: network & manifest validate cleanly and peer_policy blocks rogue origin", async () => {
  const manifestText = await readFile(new URL("../agent-manifest.json", import.meta.url), "utf8");
  const networkText = await readFile(new URL(`../${NETWORK}.network.json`, import.meta.url), "utf8");
  const factsDoc = JSON.parse(await readFile(new URL("../.well-known/agent-facts.json", import.meta.url), "utf8"));

  const manifest = JSON.parse(manifestText);
  const config = JSON.parse(networkText);
  const network = new AgentNetwork(config, NETWORK);
  const validation = validateNetwork(network);

  assert.equal(validation.errors.length, 0);
  assert.equal(network.findFrontMan(), "coalition_concierge");
  assert.equal(config.tools.length, 3);
  assert.equal(manifest.llm_router.mock, false);
  assert.equal(config.llm_config.model_name, "alibaba/qwen3.8-flash");

  assert.equal(manifestAllowsPeer("https://accordmesh-venue.vercel.app/harborhall_venue", manifest), true);
  assert.equal(manifestAllowsPeer("https://accordmesh-catering.vercel.app/hearthtable_catering", manifest), true);
  assert.equal(manifestAllowsPeer("https://accordmesh-av.vercel.app/pulsestage_av", manifest), true);
  assert.equal(manifestAllowsPeer("https://accordmesh-rogue.vercel.app/shady_events", manifest), false);
  assert.ok(manifest.actions.agentTools.includes("evaluate_pareto_quotes"));
  assert.ok(manifest.actions.agentTools.includes("verify_coalition_receipt"));

  const factsCheck = await verifyAgentFacts(factsDoc, {
    "agent-manifest.json": manifestText,
    [`${NETWORK}.network.json`]: networkText,
  });
  assert.equal(factsCheck.valid, true);
});

test("accordmesh: all 6 local site actions register, enforce refusals without throwing, and seal only on the visitor's confirmation", async () => {
  const manifest = JSON.parse(await readFile(new URL("../agent-manifest.json", import.meta.url), "utf8"));
  const config = JSON.parse(await readFile(new URL(`../${NETWORK}.network.json`, import.meta.url), "utf8"));
  const network = new AgentNetwork(config, NETWORK);
  const registry = new ActionRegistry();
  const scope = { base: BASE, network: NETWORK };
  await registerActions({ register: registry.register.bind(registry, scope) });

  assert.equal(registry.catalog(scope).length, 6);

  const ctx = {
    network,
    manifest,
    actions: registry,
    baseOrigin: BASE,
    displayOrigin: "accordmesh-hub.vercel.app",
    trace: new TraceBus(),
    isTop: true,
    frontMan: "coalition_concierge",
    history: [],
    confirmWebsiteActions: async () => false,
  };
  const frontSpec = network.getAgentSpec("coalition_concierge");
  const table = await buildToolTable(ctx, frontSpec, [], null);
  assert.ok(table.toolByName.has("website_get_workspace_state"));
  assert.ok(table.toolByName.has("website_lock_coalition_bundle"));

  // Bad preference returns { ok: false } without throwing
  const badPref = App.page.updateMandatePreferences({ headcount: 500 });
  assert.equal(badPref.ok, false);
  assert.equal(badPref.field, "headcount");

  // Seed quotes directly to verify arbiter + stale version refusal + irreversible decline
  App.page.quotesByVendor.venue = [await createSealedQuote({
    vendorId: "harborhall", vendorName: "HarborHall Loft", vendorOrigin: "https://accordmesh-venue.vercel.app",
    itemId: "courtyard-studio", itemName: "Courtyard Studio", listPrice: 1460, reserveFloor: 1200, salt: "s1",
    concessionTiers: [{ id: "w", label: "Wk", condition: "weekday", discountUsd: 110 }],
    coupling: { hasCommercialKitchen: true, acousticTreatmentNeeded: false, maxLoadInWindowMinutes: 120 },
    attributes: { maxCapacity: 55, wheelchairAccessible: true, freeCancelDays: 14, conditionalHoldHours: 72, ecoScore: 95 },
  })];
  App.page.quotesByVendor.catering = [await createSealedQuote({
    vendorId: "hearthtable", vendorName: "HearthTable Kitchen", vendorOrigin: "https://accordmesh-catering.vercel.app",
    itemId: "harvest-bistro", itemName: "Harvest Bistro Buffet", listPrice: 1380, reserveFloor: 1150, salt: "s2",
    concessionTiers: [{ id: "w", label: "Wk", condition: "weekday", discountUsd: 90 }],
    coupling: { loadInMinutes: 45, noKitchenHotboxSurcharge: 180, noKitchenSetupPenaltyMinutes: 30 },
    attributes: { dietaryOptions: ["vegan", "halal"], dietaryQualityScore: 0.96, freeCancelDays: 10, conditionalHoldHours: 48, ecoScore: 94 },
  })];
  App.page.quotesByVendor.av = [await createSealedQuote({
    vendorId: "pulsestage", vendorName: "PulseStage AV", vendorOrigin: "https://accordmesh-av.vercel.app",
    itemId: "clarity-pro", itemName: "Clarity Pro + Live Captions", listPrice: 920, reserveFloor: 760, salt: "s3",
    concessionTiers: [{ id: "w", label: "Wk", condition: "weekday", discountUsd: 70 }],
    coupling: { loadInMinutes: 50, highReverbAcousticKitSurcharge: 240, highReverbSetupPenaltyMinutes: 20 },
    attributes: { liveCaptions: true, recordingIncluded: true, freeCancelDays: 10, conditionalHoldHours: 48, ecoScore: 88 },
  })];

  const arb = App.page.recomputeParetoLocal("unit_test");
  assert.equal(arb.ok, true);
  assert.equal(arb.frontier.length, 1);

  // Stale expectedVersion must be refused by reviewDetails and lockCoalitionBundle
  const staleReview = AssistantMount.reviewDetails("lock_coalition_bundle", {
    bundleId: arb.recommended.bundleId,
    expectedVersion: 1,
  });
  assert.ok(staleReview.refusal, "Stale expectedVersion should refuse before opening dialog");

  // The assistant's lock returns at once (the seal dialog must not run out the runtime's
  // 90 seconds for one message), selects the bundle, and seals only when the visitor confirms.
  const lockTool = table.toolByName.get("website_lock_coalition_bundle");
  let answerSeal;
  App.page.askVisitorToSeal = () => new Promise((resolve) => { answerSeal = resolve; });
  const declined = await dispatchToolCall(ctx, lockTool, {
    bundleId: arb.recommended.bundleId,
    expectedVersion: App.page.stateVersion,
  }, null, []);
  assert.equal(declined.status, "succeeded");
  assert.equal(declined.result.ok, true);
  assert.equal(App.page.selectedBundleId, arb.recommended.bundleId);
  assert.equal(App.page.getWorkspaceState().sealPending, true);
  assert.equal(App.page.lockedReceipt, null, "nothing is sealed before the visitor answers");
  // Run 5 gaps: the result tells the model the page asks for the seal and that the holds
  // go out in the same turn, and the state never invites a second seal request.
  assert.match(declined.result.status, /do not ask them/);
  assert.match(declined.result.next, /same turn/);
  assert.deepEqual(declined.result.holdMessages, App.page.holdMessagesForSelected());
  assert.match(App.page.getWorkspaceState().receipt, /page is asking the visitor/);
  const again = await dispatchToolCall(ctx, lockTool, { bundleId: arb.recommended.bundleId, expectedVersion: App.page.stateVersion }, null, []);
  assert.equal(again.result.ok, false, "one seal question at a time");
  answerSeal(false);
  await new Promise((r) => setTimeout(r, 20));
  assert.equal(App.page.lockedReceipt, null, "declining seals nothing");
  assert.equal(App.page.getWorkspaceState().sealPending, false);

  const approved = await dispatchToolCall(ctx, lockTool, {
    bundleId: arb.recommended.bundleId,
    expectedVersion: App.page.stateVersion,
  }, null, []);
  assert.equal(approved.status, "succeeded");
  answerSeal(true);
  for (let i = 0; i < 50 && !App.page.lockedReceipt; i += 1) await new Promise((r) => setTimeout(r, 20));
  assert.ok(App.page.lockedReceipt?.rootDigest);
  assert.match(App.page.getWorkspaceState().receipt, /^sealed by the visitor/);
  App.page.askVisitorToSeal = undefined;
});

test("accordmesh: public read-only bridge allows any callerOrigin (*) for Pareto evaluation and receipt verification", async () => {
  const bridgeRegistry = new ActionRegistry();
  const scope = { base: BASE, network: NETWORK };
  registerBridgeActions({ register: bridgeRegistry.register.bind(bridgeRegistry, scope) });
  const entries = [...bridgeRegistry.entries.values()];
  assert.equal(entries.length, 2);
  for (const entry of entries) {
    assert.equal(entry.effect, "read");
    assert.deepEqual(entry.callerOrigins, ["*"]);
  }
});

test("accordmesh: weight updates preserve 0..100 raw scale and BYOK runtime action observer syncs peer sealed quotes", async () => {
  // #4: Weight scale consistency (35/25/25/15 -> set flex=60 -> 35/60/25/15 -> normalized ~26%/44%/19%/11%)
  const updated = App.page.updateMandatePreferences({
    weightCost: 35,
    weightFlexibility: 60,
    weightFit: 25,
    weightEco: 15,
  });
  assert.equal(updated.ok, true);
  assert.deepEqual(updated.rawWeights, { cost: 35, flexibility: 60, fit: 25, eco: 15 });
  assert.equal(Math.round(updated.weights.cost * 100), 26);
  assert.equal(Math.round(updated.weights.flexibility * 100), 44);
  assert.equal(Math.round(updated.weights.fit * 100), 19);
  assert.equal(Math.round(updated.weights.eco * 100), 11);

  // #3: BYOK runtime action observer syncs remote peer issue_sealed_quote receipts into workspace
  App.page.quotesByVendor = { venue: [], catering: [], av: [] };
  App.page.paretoResult = null;
  const mockActions = new ActionRegistry();
  const venueQuote = await createSealedQuote({
    vendorId: "harborhall", vendorName: "HarborHall Loft", vendorOrigin: "https://accordmesh-venue.vercel.app",
    itemId: "atrium-main", itemName: "Atrium Main Hall", listPrice: 1420, reserveFloor: 1180, salt: "vs1",
    concessionTiers: [{ id: "w", label: "Wk", condition: "weekday", discountUsd: 120 }],
    coupling: { hasCommercialKitchen: true, acousticTreatmentNeeded: false, maxLoadInWindowMinutes: 120 },
    attributes: { maxCapacity: 80, wheelchairAccessible: true, freeCancelDays: 7, conditionalHoldHours: 48, ecoScore: 86 },
  });
  const cateringQuote = await createSealedQuote({
    vendorId: "hearthtable", vendorName: "HearthTable Kitchen", vendorOrigin: "https://accordmesh-catering.vercel.app",
    itemId: "harvest-bistro", itemName: "Harvest Bistro Buffet", listPrice: 1380, reserveFloor: 1150, salt: "cs1",
    concessionTiers: [{ id: "w", label: "Wk", condition: "weekday", discountUsd: 90 }],
    coupling: { loadInMinutes: 45, noKitchenHotboxSurcharge: 180, noKitchenSetupPenaltyMinutes: 30 },
    attributes: { dietaryOptions: ["vegan", "halal"], dietaryQualityScore: 0.96, freeCancelDays: 10, conditionalHoldHours: 48, ecoScore: 94 },
  });
  const avQuote = await createSealedQuote({
    vendorId: "pulsestage", vendorName: "PulseStage AV", vendorOrigin: "https://accordmesh-av.vercel.app",
    itemId: "clarity-pro", itemName: "Clarity Pro + Live Captions", listPrice: 920, reserveFloor: 760, salt: "as1",
    concessionTiers: [{ id: "w", label: "Wk", condition: "weekday", discountUsd: 70 }],
    coupling: { loadInMinutes: 50, highReverbAcousticKitSurcharge: 240, highReverbSetupPenaltyMinutes: 20 },
    attributes: { liveCaptions: true, recordingIncluded: true, freeCancelDays: 10, conditionalHoldHours: 48, ecoScore: 88 },
  });

  const peerDefs = [
    [{ base: "https://accordmesh-venue.vercel.app", network: "harborhall_venue" }, "venue", [venueQuote]],
    [{ base: "https://accordmesh-catering.vercel.app", network: "hearthtable_catering" }, "catering", [cateringQuote]],
    [{ base: "https://accordmesh-av.vercel.app", network: "pulsestage_av" }, "av", [avQuote]],
  ];
  for (const [scope, category, quotes] of peerDefs) {
    mockActions.register(scope, {
      name: "issue_sealed_quote",
      description: "Test peer quote",
      effect: "read",
      inputSchema: { type: "object", properties: {}, additionalProperties: false },
      execute: () => ({ ok: true, vendor: { category }, quotes }),
    });
  }

  AssistantMount.attachActionReceiptObserver(mockActions, App.page);
  for (const [scope] of peerDefs) {
    const ref = mockActions.catalog(scope)[0].ref;
    const plan = mockActions.prepare({ kind: "action", action: ref, arguments: {} });
    await mockActions.execute(plan, async () => true, `byok-sync-${scope.network}`);
  }

  assert.equal(App.page.quotesByVendor.venue.length, 1);
  assert.equal(App.page.quotesByVendor.catering.length, 1);
  assert.equal(App.page.quotesByVendor.av.length, 1);
  assert.ok(App.page.paretoResult?.recommended, "Pareto arbiter should automatically compute once all 3 BYOK peer quotes arrive");
});

test("accordmesh: §6.7 probes run the official runtime's own guards and all four refuse", async () => {
  const { loadRuntimeForProbes, runSpecProbes } = await import("../js/spec-probes.js");
  const manifest = JSON.parse(await readFile(new URL("../agent-manifest.json", import.meta.url), "utf8"));
  const runtime = await loadRuntimeForProbes(new URL("../runtime/", import.meta.url));
  const probes = await runSpecProbes({
    runtime,
    manifest,
    callerFolder: "https://accordmesh-hub.vercel.app",
    peerUrl: "https://accordmesh-venue.vercel.app/harborhall_venue",
    rogueUrl: "https://accordmesh-rogue.vercel.app/shady_events",
  });
  assert.deepEqual(probes.map((p) => p.id), ["invalid_network", "composition_cycle", "over_budget", "denied_origin"]);
  for (const p of probes) assert.equal(p.passed, true, `${p.id}: ${p.runtimeMessage}`);
  assert.match(probes[1].runtimeMessage, /composition cycle detected/);
  assert.match(probes[3].runtimeMessage, /not in accord_steward's allowed_peers/);
});

test("accordmesh: spec drawer starts with no passes and peer AgentFacts verify only with the pinned key", async () => {
  const { App } = await import("../js/workspace.js");
  const { PEER_KEY_PINS } = await import("../js/peer-key-pins.js");
  const fresh = new App.page.constructor();
  assert.equal(fresh.specChecks.zeroKeyLeakVerified, false);
  assert.equal(fresh.specChecks.slyDataIsolated, false);
  const venueFacts = JSON.parse(await readFile(new URL("../../accordmesh-venue/.well-known/agent-facts.json", import.meta.url), "utf8"));
  const pin = PEER_KEY_PINS["https://accordmesh-venue.vercel.app"];
  assert.equal(pin.length, 64);
  assert.equal((await verifyAgentFacts(venueFacts, null, { pinnedThumbprint: pin })).valid, true);
  const wrongPin = (await verifyAgentFacts(venueFacts, null, { pinnedThumbprint: "0".repeat(64) }));
  assert.equal(wrongPin.valid, false);
  assert.match(wrongPin.reason, /pinned/);
});

test("accordmesh: coupling insight names the cheapest room and why it is not the cheapest event", async () => {
  const { describeCouplingInsight } = await import("../js/workspace.js");
  const bundle = (venue, price, total, surcharge, cancel) => ({
    totalCost: total,
    couplingSurcharge: surcharge,
    minFreeCancelDays: cancel,
    components: { venue: { itemId: venue, itemName: venue === "loft" ? "Timber Loft" : "Atrium Main Hall", negotiatedPrice: price } },
  });
  const text = describeCouplingInsight([bundle("loft", 820, 2830, 420, 3), bundle("atrium", 1220, 2810, 0, 5)], 2);
  assert.match(text, /Timber Loft is the cheapest room \(\$820, \$400 less than Atrium Main Hall\)/);
  assert.match(text, /add \$420/);
  assert.match(text, /\$20 more than Atrium Main Hall's \$2,810/);
  // When the cheap room still wins, the page must not claim otherwise.
  const plain = describeCouplingInsight([bundle("loft", 820, 2700, 420, 3), bundle("atrium", 1220, 2810, 0, 5)], 2);
  assert.doesNotMatch(plain, /cheapest room/);
});

test("accordmesh: conclusion splits recommendation and cheaper trade-off onto two lines", async () => {
  const { describeConclusion } = await import("../js/workspace.js");
  const atrium = { bundleId: "atrium", label: "Atrium Main Hall + HearthTable + PulseStage", totalCost: 2810, minFreeCancelDays: 5, feasible: true, components: { venue: { itemId: "atrium-main", itemName: "Atrium Main Hall" } } };
  const loftBefore = { bundleId: "loft", label: "Timber Loft + HearthTable + PulseStage", totalCost: 3030, minFreeCancelDays: 3, feasible: true, components: { venue: { itemId: "timber-loft", itemName: "Timber Loft" } } };
  const loftAfter = { ...loftBefore, totalCost: 2769 };
  const text = describeConclusion({ recommended: atrium, frontier: [atrium, loftAfter] }, { allBundles: [atrium, loftBefore] });
  const [line1, line2] = text.split("\n");
  assert.match(line1, /^Recommended: Atrium Main Hall.*\$2,810, 5-day free cancellation\.$/);
  assert.match(line2, /^Timber Loft: \$41 cheaper, 3 days to cancel.*\(\$3,030 → \$2,769\)\.$/);
});

test("accordmesh: AI path cannot leak (model never sees the budget figure and the consent hook refuses leaky requests)", async () => {
  const { App } = await import("../js/workspace.js");
  const { AssistantMount } = await import("../site.js");
  const summary = App.page.getPrivateVaultSummary();
  assert.equal(JSON.stringify(summary).includes(String(App.page.privateVault.maxBudget)), false);
  assert.equal(summary.budgetSet, true);

  let shown = 0;
  const saved = AssistantMount.defaultConsent;
  AssistantMount.defaultConsent = async () => { shown += 1; return "allow"; };
  try {
    const budget = String(App.page.privateVault.maxBudget);
    await assert.rejects(
      AssistantMount.consent({ peerOrigin: "https://accordmesh-venue.vercel.app", requestText: `40 guests on 2027-01-21, our max is $${budget}` }),
      (err) => /Nothing was sent/.test(err.message) && !err.message.includes(budget),
      "a leaky request is refused with a reason the model can act on, without repeating the private value",
    );
    // A free model wrote a 190-character request on the live run; it must come back as
    // "rewrite it shorter", not as a visitor refusal.
    await assert.rejects(
      AssistantMount.consent({ peerOrigin: "https://accordmesh-venue.vercel.app", requestText: "x".repeat(190) }),
      /190 characters .* at most 140/,
    );
    assert.equal(shown, 0, "a leaky or over-long request must be refused before the card is shown");
  } finally {
    AssistantMount.defaultConsent = saved;
  }
});

test("accordmesh: one counter-offer round against the three vendor desks, then a floor proof the hub checks", async () => {
  const { existsSync } = await import("node:fs");
  const secretsUrl = new URL("../../../.vendor-secrets.json", import.meta.url);
  if (!existsSync(secretsUrl)) {
    // Floors live only on each vendor's server and in the builder's gitignored file.
    return;
  }
  const { deskSecretsFor } = await import("../../../scripts/seal-vendor-terms.mjs");
  const { describeCounterRound } = await import("../js/workspace.js");
  const all = JSON.parse(await readFile(secretsUrl, "utf8"));
  const page = App.page;
  const vendors = [
    ["venue", "accordmesh-venue", "harborhall"],
    ["catering", "accordmesh-catering", "hearthtable"],
    ["av", "accordmesh-av", "pulsestage"],
  ];
  const desks = {};
  for (const [key, dir, vendorId] of vendors) {
    const { desk } = await import(`../../${dir}/api/negotiate.js`);
    desks[key] = { desk, secrets: deskSecretsFor(all, vendorId) };
    const quoted = await desk.handle({ op: "counter", args: {} }, desks[key].secrets);
    assert.equal(quoted.json.ok, false, "a counter request without a date is refused");
    const store = await import(`../../${dir}/js/store.js`);
    const Store = Object.values(store).find((x) => typeof x === "function" && x.itemIds);
    page.quotesByVendor[key] = (await new Store().issueSealedQuotes({ date: page.mandate.date, headcount: page.mandate.headcount })).quotes;
  }
  page.counterRound = null;
  page.facilityRound = null;
  page.recomputeParetoLocal("test");
  const { planCounterRound, planFacilityRound } = await import("../vendor/pareto-arbiter/index.js");

  // Facility round first: the venue's desk offers what its private terms allow; each partner's
  // desk decides on its own needs. The caterer drops its hotbox; the AV crew declines the drapes.
  const fplan = planFacilityRound(page.baselineResult, page.mandate);
  assert.equal(fplan.request.venueItemId, "timber-loft");
  page.facilityRound = { plan: fplan, offers: [], answers: [], deals: [], declined: [], rejected: [], done: false };
  const offered = await desks.venue.desk.handle({ op: "facility", args: fplan.request }, desks.venue.secrets);
  page.ingestFacilityOffers(offered.json);
  assert.equal(page.facilityRound.offers.length, 2);
  for (const offer of page.facilityRound.offers) {
    const key = offer.contingentOn.role === "catering" ? "catering" : "av";
    const fetchVenueOffer = async (req) => (await desks.venue.desk.handle({ op: "facility", args: req }, desks.venue.secrets)).json;
    // A forged inline offer is ignored: the partner fetches the real one from the venue's desk.
    const forged = await desks[key].desk.handle({ op: "consider", args: { ...page.facilityReference(offer), offerHash: "f".repeat(64), offer: { ...offer, feeUsd: 0 } } }, desks[key].secrets, { fetchVenueOffer });
    assert.equal(forged.json.ok, false, "a reference that matches no venue offer is refused");
    const answer = await desks[key].desk.handle({ op: "consider", args: page.facilityReference(offer) }, desks[key].secrets, { fetchVenueOffer });
    await page.ingestFacilityAnswer(key, answer.json);
  }
  await page.finishFacilityRound("test_facility");
  assert.equal(page.facilityRound.deals.length, 1);
  assert.equal(page.facilityRound.deals[0].partnerRole, "catering");
  assert.equal(page.facilityRound.declined.length, 1);
  const loftBase = page.baselineResult.allBundles.filter((b) => b.components.venue.itemId === "timber-loft").sort((a, b) => a.totalCost - b.totalCost)[0];
  const loftDeal = page.dealResult.allBundles.filter((b) => b.components.venue.itemId === "timber-loft").sort((a, b) => a.totalCost - b.totalCost)[0];
  assert.equal(loftBase.totalCost - loftDeal.totalCost, page.facilityRound.deals[0].netSavingUsd);

  const plan = planCounterRound(page.dealResult, page.mandate);
  assert.equal(plan.request.venueItemId, "timber-loft");
  assert.deepEqual(plan.request.knockOnCosts.map((k) => k.code), ["HIGH_REVERB_ACOUSTIC_PACK"]);
  // The assistant path gets a ready-made partner message that fits the consent card
  // (a live free-model run composed a 163-character one from the raw fields).
  const agentCounter = page.counterStateForAgent();
  assert.deepEqual(agentCounter.request, plan.request);
  assert.ok(agentCounter.message.length <= 140, agentCounter.message);
  assert.match(agentCounter.message, /^Counter-offer once: timber-loft, 2027-01-21, 40 guests; echoey; AV mic pack \+\$240\.$/);
  page.counterRound = { plan, answers: {}, counters: [], rejected: [], done: false, summary: "" };
  for (const [key] of vendors) {
    const out = await desks[key].desk.handle({ op: "counter", args: plan.request }, desks[key].secrets);
    await page.applyCounterAnswer(key, out.json, plan);
  }
  const result = page.finishCounterRound("test_counter");
  assert.ok(result.counters >= 2);
  for (const c of page.counterRound.counters) {
    const floor = all[c.vendorId][c.itemId].reserveFloor;
    assert.ok(c.counterPriceUsd > floor, `${c.itemId} counter stays above its floor`);
    assert.ok(c.floorAtLeastUsd <= floor && floor <= c.counterPriceUsd, `${c.itemId} proof brackets the floor`);
    assert.ok(c.counterPriceUsd < c.postedPriceUsd);
  }
  const summary = page.counterRound.summary;
  assert.match(summary, /lends .*prep room.* so the caterer drops its \$180 charge/);
  assert.match(summary, /PulseStage AV declined: .*echo/);
  assert.match(summary, /One counter-offer round on what was left: HarborHall Loft −\$\d+/);
  assert.match(summary, /Timber Loft's cheapest event: \$3,030 → \$/);
  assert.equal(typeof describeCounterRound, "function");
  // Hold arguments carry each half of the deal to its own vendor.
  page.selectedBundleId = page.paretoResult.frontier.find((b) => b.components.venue.itemId === "timber-loft")?.bundleId || page.selectedBundleId;
  const args = page.holdArgumentsForSelected();
  if (page.paretoResult.frontier.some((b) => b.bundleId === page.selectedBundleId && b.components.venue.itemId === "timber-loft")) {
    assert.ok(args.venue.facilityToken && args.catering.waiverToken);
    const catHold = await desks.catering.desk.handle({ op: "award", args: { ...args.catering } }, desks.catering.secrets);
    assert.equal(catHold.json.ok, true);
    assert.equal(catHold.json.waiver.code, "NO_KITCHEN_HOTBOX");
    const forged = await desks.catering.desk.handle({ op: "award", args: { ...args.catering, offerHash: "0".repeat(64) } }, desks.catering.secrets);
    assert.equal(forged.json.ok, false);

    // The AI path sends holdMessages: each fits the consent card, passes the privacy check
    // (hex token references are not phone numbers) and carries 16-character references.
    // Live run 4 could not send the venue and catering holds (175 and 211 characters).
    const { inspectEgressMessage } = await import("../vendor/pareto-arbiter/index.js");
    const messages = page.holdMessagesForSelected();
    for (const [key, { partner, message }] of Object.entries(messages)) {
      assert.ok(message.length <= 140, `${key}: ${message.length} chars: ${message}`);
      assert.equal(inspectEgressMessage(message, page.privateVault).clean, true, message);
      assert.equal(partner, page.peers.find((p) => p.key === key).networkName);
    }
    assert.match(messages.venue.message, /^Hold timber-loft 2027-01-21 40 guests \$\d+\. counterToken [0-9a-f]{16}\. facility loft-prep-room \$\d+ facilityToken [0-9a-f]{16}\.$/);
    assert.match(messages.catering.message, /room timber-loft\. waiver offerHash [0-9a-f]{16} waiverToken [0-9a-f]{16}\.$/);
    // What a vendor agent reads from those messages (no room for the venue, no code for the
    // caterer) is enough for each desk, which checks the references against its own tokens.
    const venueHold = await desks.venue.desk.handle({ op: "award", args: { itemId: args.venue.itemId, date: args.venue.date, headcount: args.venue.headcount, agreedPriceUsd: args.venue.agreedPriceUsd, counterToken: args.venue.counterToken, facilityId: args.venue.facilityId, facilityFeeUsd: args.venue.facilityFeeUsd, facilityToken: args.venue.facilityToken } }, desks.venue.secrets);
    assert.equal(venueHold.json.ok, true, venueHold.json.reason);
    assert.equal(venueHold.json.basis, "counter");
    const { waivedCode, ...catArgs } = args.catering;
    assert.equal(waivedCode, "NO_KITCHEN_HOTBOX");
    const catHoldShort = await desks.catering.desk.handle({ op: "award", args: catArgs }, desks.catering.secrets);
    assert.equal(catHoldShort.json.ok, true, catHoldShort.json.reason);
    const avHold = await desks.av.desk.handle({ op: "award", args: { ...args.av } }, desks.av.secrets);
    assert.equal(avHold.json.ok, true, avHold.json.reason);
    const badRef = await desks.venue.desk.handle({ op: "award", args: { ...args.venue, counterToken: "0123456789abcdef" } }, desks.venue.secrets);
    assert.equal(badRef.json.ok, false, "a reference that is not the start of this desk's token is refused");

    // Holds a vendor agent placed come back through the runtime; the page checks each one.
    page.floorReveals = {};
    page.holdReferences = [];
    const asReturned = (key, json, ref) => ({ ok: true, holdReference: ref, itemId: args[key].itemId, itemName: args[key].itemId, vendorName: key, award: json });
    for (const [key, json] of [["venue", venueHold.json], ["catering", catHoldShort.json], ["av", avHold.json]]) {
      const v = await page.ingestHoldResultFromRuntime(page.peers.find((p) => p.key === key).origin, asReturned(key, json, `${key}-1`));
      assert.equal(v.valid, true, `${key}: ${v.reason}`);
    }
    assert.equal(page.holdReferences.length, 3);
    const wrongItem = await page.ingestHoldResultFromRuntime("pulsestage", { ...asReturned("av", avHold.json, "av-2"), itemId: "clarity-pro" });
    assert.equal(wrongItem.valid, false);
    assert.match(wrongItem.reason, /does not match your choice/);
    const noFacility = await page.ingestHoldResultFromRuntime("harborhall", asReturned("venue", { ...venueHold.json, facility: undefined }, "venue-2"));
    assert.equal(noFacility.valid, false);
    page.floorReveals = {};
    page.holdReferences = [];
  }

  // A second answer from the same vendor is ignored: one round only.
  const replay = await page.ingestCounterAnswerFromRuntime("harborhall", { ok: true, counters: [] });
  assert.equal(replay.ok, false);

  // Award on the loft at its counter: the venue's desk proves the floor is below it; the hub checks it.
  const loftCounter = page.counterRound.counters.find((c) => c.itemId === "timber-loft");
  const award = await desks.venue.desk.handle({ op: "award", args: { itemId: "timber-loft", date: page.mandate.date, headcount: page.mandate.headcount, agreedPriceUsd: loftCounter.counterPriceUsd, counterToken: loftCounter.counterToken, contextVenueItemId: "timber-loft" } }, desks.venue.secrets);
  assert.equal(award.json.ok, true);
  const verdict = await page.verifyHoldReveal("venue", { ok: true, itemId: "timber-loft", itemName: "Timber Loft", vendorName: "HarborHall Loft", award: award.json });
  assert.equal(verdict.valid, true);
  assert.equal(JSON.stringify(award.json).includes(`${all.harborhall["timber-loft"].reserveFloor}`), false, "the floor is never sent");
  const tampered = await page.verifyHoldReveal("venue", { ok: true, itemId: "timber-loft", award: { ...award.json, agreedPriceUsd: award.json.agreedPriceUsd - 1 } });
  assert.equal(tampered.valid, false);
  // A price this page never agreed is refused even with a trivially true proof.
  const loftQuote = page.quotesByVendor.venue.find((q) => q.itemId === "timber-loft");
  const inflated = await page.verifyHoldReveal("venue", { ok: true, itemId: "timber-loft", award: { basis: "counter", agreedPriceUsd: loftQuote.floorChain.cap + 500, proof: { atMostWitness: loftQuote.floorChain.up } } });
  assert.equal(inflated.valid, false);
  assert.equal(tampered.valid, false);
  page.counterRound = null;
  page.facilityRound = null;
  page.floorReveals = {};
});

test("accordmesh: declining facility and counter consent cards sends zero vendor desk calls", async () => {
  const fresh = new App.page.constructor();
  const [venueMod, cateringMod, avMod] = await Promise.all([
    import("../../accordmesh-venue/js/store.js"),
    import("../../accordmesh-catering/js/store.js"),
    import("../../accordmesh-av/js/store.js"),
  ]);
  fresh.quotesByVendor.venue = (await new venueMod.VenueStore().issueSealedQuotes({ date: fresh.mandate.date, headcount: fresh.mandate.headcount })).quotes;
  fresh.quotesByVendor.catering = (await new cateringMod.CateringStore().issueSealedQuotes({ date: fresh.mandate.date, headcount: fresh.mandate.headcount })).quotes;
  fresh.quotesByVendor.av = (await new avMod.AvStore().issueSealedQuotes({ date: fresh.mandate.date, headcount: fresh.mandate.headcount })).quotes;
  fresh.recomputeParetoLocal("decline_guard_test");

  let remoteInvocations = 0;
  const fakeRegistry = {
    catalog: () => [{ name: "offer_facility", ref: "fake#offer" }, { name: "answer_knock_on_cost", ref: "fake#counter" }],
    prepare: (x) => x,
    execute: async () => { remoteInvocations += 1; return []; },
  };
  for (const key of ["venue", "catering", "av"]) {
    fresh.remoteRegistries.set(key, { registry: fakeRegistry, scope: {} });
  }

  let seenCounterText = "";
  fresh.promptFacilityConsentCard = async () => "decline";
  fresh.promptCounterConsentCard = async (_plan, text) => {
    seenCounterText = text;
    return "decline";
  };

  const out = await fresh.runCounterRound({ autoApprove: false });
  assert.equal(out.ok, false);
  assert.equal(out.reason, "Declined.");
  assert.equal(remoteInvocations, 0, "declining both consent cards must send zero vendor desk requests");
  assert.equal(fresh.facilityRound?.skipped, true);
  assert.equal(fresh.counterRound, null, "declining counter card must leave counterRound unset");
  assert.match(seenCounterText, /hotbox/);
  assert.match(seenCounterText, /mic pack/);
});

test("accordmesh: 0ms verified snapshot computes real 27-combo Pareto frontier locally with zero em dashes and Zero-Leak CSP", async () => {
  const { buildSnapshotQuotes, buildSnapshotCounterPreview } = await import("../js/snapshot-catalog.js");
  const { runParetoArbiter } = await import("../vendor/pareto-arbiter/index.js");
  const html = await readFile(new URL("../index.html", import.meta.url), "utf8");
  const css = await readFile(new URL("../styles.css", import.meta.url), "utf8");

  assert.equal(html.includes("\u2014"), false, "index.html must contain zero em dashes");
  assert.equal(css.includes("\u2014"), false, "styles.css must contain zero em dashes");
  assert.equal(html.includes("Waiting for the vendors' quotes"), false, "no empty waiting placeholder");
  assert.equal(html.includes("Booting official Open Agentic Web"), false, "no blocking boot placeholder");
  assert.equal(html.includes("cdn.tailwindcss.com"), false, "Zero-Leak CSP forbids Tailwind CDN");
  assert.equal(html.includes("fonts.googleapis.com"), false, "Zero-Leak CSP forbids Google Fonts CDN");

  const snap = buildSnapshotQuotes({ date: "2027-01-21", headcount: 40 });
  const mandate = {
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
  const base = runParetoArbiter({ venues: snap.venue, caterers: snap.catering, avProviders: snap.av, mandate });
  assert.equal(base.summary.totalEvaluated, 27);
  assert.equal(base.recommended.totalCost, 2810);
  assert.ok(base.infeasible.some((b) => b.components.venue.itemId === "timber-loft" && b.totalCost > 3800));

  const preview = buildSnapshotCounterPreview(snap);
  const after = runParetoArbiter({
    venues: snap.venue,
    caterers: snap.catering,
    avProviders: snap.av,
    mandate,
    facilityDeals: preview.facilityDeals,
    counterOffers: preview.counters,
  });
  assert.ok(after.frontier.some((b) => b.components.venue.itemId === "timber-loft" && b.totalCost < 2810));
});

test("accordmesh: Audit Drawer Live LLM proof is a clean same-origin static file the drawer fetches once", async () => {
  const text = await readFile(new URL("../evidence/live-llm-proof.json", import.meta.url), "utf8");
  // Em dash, local home paths, the builder's account handle, and key-like strings.
  const forbidden = new RegExp(["\\u2014", ["", "Users", ""].join("/"), ["super", "sw"].join(""), "sk-or-", "Bearer ", "Authorization"].join("|"));
  assert.equal(forbidden.test(text), false);
  const proof = JSON.parse(text);
  const traced = proof.runs.filter((r) => r.traceFile);
  assert.equal(proof.totals.runsWithTrace, traced.length);
  assert.equal(proof.totals.verifiedRealModelCalls, traced.reduce((n, r) => n + r.verifiedRealCalls, 0));
  assert.equal(proof.totals.totalTokens, traced.reduce((n, r) => n + r.totalTokens, 0));
  assert.equal(proof.totals.costUsd, 0);
  for (const run of traced) {
    assert.match(run.traceSha256, /^[0-9a-f]{64}$/);
    assert.ok(run.model.endsWith(":free"), `${run.runId} used a non-free model`);
  }

  const { loadLiveLlmProof } = await import("../js/live-llm-proof.js");
  const calls = [];
  const body = { dataset: {}, replaceChildren() {} };
  const fakeFetch = async (url) => {
    calls.push(url);
    return { ok: false, status: 404 };
  };
  const hadDocument = "document" in globalThis;
  const previousDocument = globalThis.document;
  globalThis.document = { createElement: () => ({ append() {}, dataset: {} }) };
  try {
    await loadLiveLlmProof(body, fakeFetch);
  } finally {
    if (hadDocument) globalThis.document = previousDocument;
    else delete globalThis.document;
  }
  assert.deepEqual(calls, ["./evidence/live-llm-proof.json"]);
  assert.equal(body.dataset.state, "error");
});
