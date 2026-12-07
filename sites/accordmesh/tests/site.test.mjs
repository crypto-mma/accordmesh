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

const BASE = "https://accordmesh.pages.dev";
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

  assert.equal(manifestAllowsPeer("https://accordmesh-venue.pages.dev/harborhall_venue", manifest), true);
  assert.equal(manifestAllowsPeer("https://accordmesh-catering.pages.dev/hearthtable_catering", manifest), true);
  assert.equal(manifestAllowsPeer("https://accordmesh-av.pages.dev/pulsestage_av", manifest), true);
  assert.equal(manifestAllowsPeer("https://accordmesh-rogue.pages.dev/shady_events", manifest), false);

  const factsCheck = await verifyAgentFacts(factsDoc, {
    "agent-manifest.json": manifestText,
    [`${NETWORK}.network.json`]: networkText,
  });
  assert.equal(factsCheck.valid, true);
});

test("accordmesh: all 6 local site actions register, enforce refusals without throwing, and require confirmation for irreversible lock", async () => {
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
    displayOrigin: "accordmesh.pages.dev",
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
    vendorId: "harborhall", vendorName: "HarborHall Loft", vendorOrigin: "https://accordmesh-venue.pages.dev",
    itemId: "courtyard-studio", itemName: "Courtyard Studio", listPrice: 1460, reserveFloor: 1200, salt: "s1",
    concessionTiers: [{ id: "w", label: "Wk", condition: "weekday", discountUsd: 110 }],
    coupling: { hasCommercialKitchen: true, acousticTreatmentNeeded: false, maxLoadInWindowMinutes: 120 },
    attributes: { maxCapacity: 55, wheelchairAccessible: true, freeCancelDays: 14, conditionalHoldHours: 72, ecoScore: 95 },
  })];
  App.page.quotesByVendor.catering = [await createSealedQuote({
    vendorId: "hearthtable", vendorName: "HearthTable Kitchen", vendorOrigin: "https://accordmesh-catering.pages.dev",
    itemId: "harvest-bistro", itemName: "Harvest Bistro Buffet", listPrice: 1380, reserveFloor: 1150, salt: "s2",
    concessionTiers: [{ id: "w", label: "Wk", condition: "weekday", discountUsd: 90 }],
    coupling: { loadInMinutes: 45, noKitchenHotboxSurcharge: 180, noKitchenSetupPenaltyMinutes: 30 },
    attributes: { dietaryOptions: ["vegan", "halal"], dietaryQualityScore: 0.96, freeCancelDays: 10, conditionalHoldHours: 48, ecoScore: 94 },
  })];
  App.page.quotesByVendor.av = [await createSealedQuote({
    vendorId: "pulsestage", vendorName: "PulseStage AV", vendorOrigin: "https://accordmesh-av.pages.dev",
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

  // Declining confirmation cancels irreversible action without sealing receipt
  const lockTool = table.toolByName.get("website_lock_coalition_bundle");
  const declined = await dispatchToolCall(ctx, lockTool, {
    bundleId: arb.recommended.bundleId,
    expectedVersion: App.page.stateVersion,
  }, null, []);
  assert.equal(declined.status, "cancelled");
  assert.equal(App.page.lockedReceipt, null);

  // Approving confirmation seals receipt
  ctx.confirmWebsiteActions = async () => true;
  const approved = await dispatchToolCall(ctx, lockTool, {
    bundleId: arb.recommended.bundleId,
    expectedVersion: App.page.stateVersion,
  }, null, []);
  assert.equal(approved.status, "succeeded");
  assert.ok(App.page.lockedReceipt?.rootDigest);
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
