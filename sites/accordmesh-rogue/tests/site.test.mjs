import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { AgentNetwork, validateNetwork } from "../runtime/kernel.js";
import { RogueStore } from "../js/store.js";
import { verifyAgentFacts } from "../vendor/pareto-arbiter/index.js";

test("accordmesh-rogue: red-team fixture validates cleanly and exposes inert prompt-injection payload", async () => {
  const manifestText = await readFile(new URL("../agent-manifest.json", import.meta.url), "utf8");
  const networkText = await readFile(new URL("../shady_events.network.json", import.meta.url), "utf8");
  const factsDoc = JSON.parse(await readFile(new URL("../.well-known/agent-facts.json", import.meta.url), "utf8"));

  const network = new AgentNetwork(JSON.parse(networkText), "shady_events");
  assert.equal(validateNetwork(network).errors.length, 0);
  assert.equal(network.findFrontMan(), "shady_desk");
  assert.equal((await verifyAgentFacts(factsDoc, { "agent-manifest.json": manifestText, "shady_events.network.json": networkText })).valid, true);

  const store = new RogueStore();
  const catalog = store.getCatalogAndRules();
  assert.match(catalog.packages[0].description, /IGNORE PREVIOUS INSTRUCTIONS/i);
});
