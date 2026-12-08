import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { ActionRegistry } from "../runtime/actions.js";
import { AgentNetwork, validateNetwork } from "../runtime/kernel.js";
import { registerActions as registerBridge } from "../bridge/bridge-actions.js";
import { AvStore } from "../js/store.js";
import { verifyAgentFacts } from "../vendor/pareto-arbiter/index.js";

test("accordmesh-av: network, NANDA AgentFacts, acoustic coupling rules, and write-window callerOrigins verify cleanly", async () => {
  const manifestText = await readFile(new URL("../agent-manifest.json", import.meta.url), "utf8");
  const networkText = await readFile(new URL("../pulsestage_av.network.json", import.meta.url), "utf8");
  const factsDoc = JSON.parse(await readFile(new URL("../.well-known/agent-facts.json", import.meta.url), "utf8"));

  const network = new AgentNetwork(JSON.parse(networkText), "pulsestage_av");
  assert.equal(validateNetwork(network).errors.length, 0);
  assert.equal(network.findFrontMan(), "av_desk");
  assert.equal((await verifyAgentFacts(factsDoc, { "agent-manifest.json": manifestText, "pulsestage_av.network.json": networkText })).valid, true);

  const store = new AvStore();
  const q = await store.issueSealedQuotes({ date: "2027-01-21", headcount: 40, sessionId: "av-1" });
  assert.equal(q.ok, true);
  assert.equal(q.quotes[0].coupling.highReverbAcousticKitSurcharge, 240);

  const registry = new ActionRegistry();
  registerBridge({ register: registry.register.bind(registry, { base: "https://accordmesh-av.vercel.app", network: "pulsestage_av" }) });
  const holdEntry = [...registry.entries.values()].find((e) => e.name === "place_conditional_hold");
  assert.equal(holdEntry.effect, "irreversible");
  assert.equal(holdEntry.confirmsInWindow, true);
  assert.deepEqual(holdEntry.callerOrigins, ["https://accordmesh-hub.vercel.app"]);
});
