import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { ActionRegistry } from "../runtime/actions.js";
import { AgentNetwork, validateNetwork } from "../runtime/kernel.js";
import { registerActions as registerBridge } from "../bridge/bridge-actions.js";
import { CateringStore } from "../js/store.js";
import { verifyAgentFacts } from "../vendor/pareto-arbiter/index.js";

test("accordmesh-catering: network, NANDA AgentFacts, hotbox coupling rules, and write-window callerOrigins verify cleanly", async () => {
  const manifestText = await readFile(new URL("../agent-manifest.json", import.meta.url), "utf8");
  const networkText = await readFile(new URL("../hearthtable_catering.network.json", import.meta.url), "utf8");
  const factsDoc = JSON.parse(await readFile(new URL("../.well-known/agent-facts.json", import.meta.url), "utf8"));

  const network = new AgentNetwork(JSON.parse(networkText), "hearthtable_catering");
  assert.equal(validateNetwork(network).errors.length, 0);
  assert.equal(network.findFrontMan(), "catering_desk");
  assert.equal((await verifyAgentFacts(factsDoc, { "agent-manifest.json": manifestText, "hearthtable_catering.network.json": networkText })).valid, true);

  const store = new CateringStore();
  const q = await store.issueSealedQuotes({ date: "2027-01-21", headcount: 40, sessionId: "cat-1" });
  assert.equal(q.ok, true);
  assert.equal(q.quotes[0].coupling.noKitchenHotboxSurcharge, 180);

  const registry = new ActionRegistry();
  registerBridge({ register: registry.register.bind(registry, { base: "https://accordmesh-catering.vercel.app", network: "hearthtable_catering" }) });
  const holdEntry = [...registry.entries.values()].find((e) => e.name === "place_conditional_hold");
  assert.equal(holdEntry.effect, "irreversible");
  assert.equal(holdEntry.confirmsInWindow, true);
  assert.deepEqual(holdEntry.callerOrigins, ["https://accordmesh-hub.vercel.app"]);
});
