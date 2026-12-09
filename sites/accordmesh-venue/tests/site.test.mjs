import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { ActionRegistry } from "../runtime/actions.js";
import { AgentNetwork, validateNetwork } from "../runtime/kernel.js";
import { registerActions as registerBridge } from "../bridge/bridge-actions.js";
import { VenueStore } from "../js/store.js";
import { verifyAgentFacts } from "../vendor/pareto-arbiter/index.js";

test("accordmesh-venue: network, NANDA AgentFacts, sealed quotes (no floor shipped), and write-window callerOrigins verify cleanly", async () => {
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

  // Same question, same answer: asking again (any session) returns identical prices, so there is
  // nothing to probe. The quote carries only the floor's commitment, never the floor or salt.
  const q2 = await store.issueSealedQuotes({ date: "2027-01-21", headcount: 40, sessionId: "another-session" });
  assert.equal(q2.ok, true);
  assert.deepEqual(q2.quotes.map((q) => [q.listPrice, q.maxConcessionUsd, q.reserveFloorHash]), q1.quotes.map((q) => [q.listPrice, q.maxConcessionUsd, q.reserveFloorHash]));
  for (const q of q1.quotes) {
    assert.equal(q.reserveFloorHash.length, 64);
    assert.equal("reserveFloor" in q, false);
    assert.equal("salt" in q, false);
  }
  const storeSource = await readFile(new URL("../js/store.js", import.meta.url), "utf8");
  const termsSource = await readFile(new URL("../js/sealed-terms.js", import.meta.url), "utf8");
  assert.doesNotMatch(storeSource + termsSource, /reserveFloor\s*:\s*\d|salt\s*:/);

  // Bridge policy: read actions allow "*", irreversible write-window restricts exact caller origin only!
  const registry = new ActionRegistry();
  registerBridge({ register: registry.register.bind(registry, { base: "https://accordmesh-venue.vercel.app", network: "harborhall_venue" }) });
  const holdEntry = [...registry.entries.values()].find((e) => e.name === "place_conditional_hold");
  assert.equal(holdEntry.effect, "irreversible");
  assert.equal(holdEntry.confirmsInWindow, true);
  assert.deepEqual(holdEntry.callerOrigins, ["https://accordmesh-hub.vercel.app"]);
});
