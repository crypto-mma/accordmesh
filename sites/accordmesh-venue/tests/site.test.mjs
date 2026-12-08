import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { ActionRegistry } from "../runtime/actions.js";
import { AgentNetwork, validateNetwork } from "../runtime/kernel.js";
import { registerActions as registerBridge } from "../bridge/bridge-actions.js";
import { VenueStore } from "../js/store.js";
import { verifyAgentFacts } from "../vendor/pareto-arbiter/index.js";

test("accordmesh-venue: network, NANDA AgentFacts, sealed quotes, anti-probing, and write-window callerOrigins verify cleanly", async () => {
  const manifestText = await readFile(new URL("../agent-manifest.json", import.meta.url), "utf8");
  const networkText = await readFile(new URL("../harborhall_venue.network.json", import.meta.url), "utf8");
  const factsDoc = JSON.parse(await readFile(new URL("../.well-known/agent-facts.json", import.meta.url), "utf8"));

  const network = new AgentNetwork(JSON.parse(networkText), "harborhall_venue");
  assert.equal(validateNetwork(network).errors.length, 0);
  assert.equal(network.findFrontMan(), "venue_desk");
  assert.equal((await verifyAgentFacts(factsDoc, { "agent-manifest.json": manifestText, "harborhall_venue.network.json": networkText })).valid, true);

  const store = new VenueStore();
  const q1 = await store.issueSealedQuotes({ date: "2027-01-21", headcount: 40, sessionId: "probe-sess" });
  assert.equal(q1.ok, true);
  assert.equal(q1.quotes.length, 3);
  assert.equal(q1.quotes.find((q) => q.itemId === "timber-loft").coupling.hasCommercialKitchen, false);
  assert.equal(q1.quotes.find((q) => q.itemId === "timber-loft").coupling.acousticTreatmentNeeded, true);

  await store.issueSealedQuotes({ date: "2027-01-21", headcount: 40, sessionId: "probe-sess" });
  const q3 = await store.issueSealedQuotes({ date: "2027-01-21", headcount: 40, sessionId: "probe-sess" });
  assert.equal(q3.ok, false);
  assert.equal(q3.blocked, true);

  // Bridge policy: read actions allow "*", irreversible write-window restricts exact caller origin only!
  const registry = new ActionRegistry();
  registerBridge({ register: registry.register.bind(registry, { base: "https://accordmesh-venue.vercel.app", network: "harborhall_venue" }) });
  const holdEntry = [...registry.entries.values()].find((e) => e.name === "place_conditional_hold");
  assert.equal(holdEntry.effect, "irreversible");
  assert.equal(holdEntry.confirmsInWindow, true);
  assert.deepEqual(holdEntry.callerOrigins, ["https://accordmesh-hub.vercel.app"]);
});
