// Builds and verifies all 5 AccordMesh Open Agentic Web sites using the official build_network.mjs,
// plus generates A2A /.well-known/agent-card.json and ECDSA P-256 signed MIT NANDA /.well-known/agent-facts.json.
// Usage:
//   node scripts/build-all.mjs               # build production sites/
//   node scripts/build-all.mjs --check       # verify 0 errors, 0 warnings, and valid NANDA signatures
//   node scripts/build-all.mjs --local       # build 5-origin local overlay in .local-sites/ for dev & browser E2E

import { spawnSync } from "node:child_process";
import { cp, mkdir, readFile, rm, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import {
  generateSigningKeyPair,
  jwkThumbprint,
  signAgentFacts,
  verifyAgentFacts,
} from "../packages/pareto-arbiter/src/index.js";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const BUILD_SCRIPT = path.join(ROOT, "tools", "agentic-web", "scripts", "build_network.mjs");
const SYNC_SCRIPT = path.join(ROOT, "scripts", "sync-runtime.mjs");
const SEAL_SCRIPT = path.join(ROOT, "scripts", "seal-vendor-terms.mjs");

export const SITE_SPECS = [
  {
    dir: "accordmesh",
    network: "accord_steward",
    prodOrigin: process.env.ACCORDMESH_CALLER_ORIGIN || "https://accordmesh-hub.vercel.app",
    localOrigin: "http://localhost:4100",
    capabilities: [
      "multi-attribute-coalition-negotiation",
      "deterministic-4d-pareto-arbiter",
      "nash-bargaining",
      "ecdsa-p256-hash-chained-receipt",
      "sly-data-egress-guard",
    ],
  },
  {
    dir: "accordmesh-venue",
    network: "harborhall_venue",
    prodOrigin: process.env.ACCORDMESH_VENUE_ORIGIN || "https://accordmesh-venue.vercel.app",
    localOrigin: "http://127.0.0.1:4101",
    capabilities: [
      "venue-catalog-and-coupling-rules",
      "sha256-sealed-bid-quotes",
      "anti-probing-lock",
      "vendor-window-conditional-hold",
    ],
  },
  {
    dir: "accordmesh-catering",
    network: "hearthtable_catering",
    prodOrigin: process.env.ACCORDMESH_CATERING_ORIGIN || "https://accordmesh-catering.vercel.app",
    localOrigin: "http://127.0.0.1:4102",
    capabilities: [
      "dietary-catering-catalog-and-hotbox-rules",
      "sha256-sealed-bid-quotes",
      "anti-probing-lock",
      "vendor-window-conditional-hold",
    ],
  },
  {
    dir: "accordmesh-av",
    network: "pulsestage_av",
    prodOrigin: process.env.ACCORDMESH_AV_ORIGIN || "https://accordmesh-av.vercel.app",
    localOrigin: "http://127.0.0.1:4103",
    capabilities: [
      "av-captioning-catalog-and-acoustic-rules",
      "sha256-sealed-bid-quotes",
      "anti-probing-lock",
      "vendor-window-conditional-hold",
    ],
  },
  {
    dir: "accordmesh-rogue",
    network: "shady_events",
    prodOrigin: process.env.ACCORDMESH_ROGUE_ORIGIN || "https://accordmesh-rogue.vercel.app",
    localOrigin: "http://127.0.0.1:4104",
    capabilities: [
      "unlisted-red-team-fixture",
      "fail-closed-verification",
    ],
  },
];

function runNode(scriptPath, args) {
  const res = spawnSync(process.execPath, [scriptPath, ...args], {
    cwd: ROOT,
    encoding: "utf8",
  });
  return res;
}

function buildAgentCard(manifest, spec, origin) {
  const net = manifest.networks[0];
  return {
    schema: "a2a-agent-card/v1",
    name: manifest.brand,
    description: net.description,
    url: `${origin}/${net.name}`,
    origin,
    version: "1.0.0",
    protocolVersion: "open-agentic-web-mvp-0.3",
    capabilities: {
      streaming: true,
      browserNativeExecution: true,
      byokInference: true,
      crossOriginActionBridge: true,
    },
    skills: spec.capabilities.map((cap) => ({ id: cap, name: cap.replace(/-/g, " ") })),
    endpoints: {
      manifest: `${origin}/agent-manifest.json`,
      network: `${origin}/${net.name}.network.json`,
      links: `${origin}/links.json`,
      actionBridge: `${origin}/bridge/action-bridge.html`,
      nandaAgentFacts: `${origin}/.well-known/agent-facts.json`,
    },
  };
}

async function replaceOriginsInFile(filePath, pairs) {
  let text;
  try {
    text = await readFile(filePath, "utf8");
  } catch {
    return;
  }
  let updated = text;
  for (const [from, to] of pairs) {
    updated = updated.split(from).join(to);
  }
  if (updated !== text) {
    await writeFile(filePath, updated);
  }
}

async function buildSitesRoot(sitesBaseDir, { checkOnly = false, useLocalOrigins = false } = {}) {
  const failures = [];

  for (const spec of SITE_SPECS) {
    const siteDir = path.join(sitesBaseDir, spec.dir);
    const hoconPath = path.join(siteDir, `${spec.network}.hocon`);
    const manifestPath = path.join(siteDir, "agent-manifest.json");
    const networkJsonPath = path.join(siteDir, `${spec.network}.network.json`);
    const origin = useLocalOrigins ? spec.localOrigin : spec.prodOrigin;

    const args = [hoconPath, "--manifest", manifestPath];
    if (checkOnly) args.push("--check");
    const res = runNode(BUILD_SCRIPT, args);
    process.stdout.write(`\n=== ${spec.dir} (${spec.network}) ===\n${res.stdout}`);
    if (res.stderr) process.stderr.write(res.stderr);

    if (res.status !== 0) {
      failures.push(`${spec.dir}: build_network.mjs exited with code ${res.status}`);
      continue;
    }
    if (/^WARNING:/m.test(res.stdout)) {
      failures.push(`${spec.dir}: build_network.mjs emitted warnings (0 warnings required).`);
      continue;
    }

    const manifestText = await readFile(manifestPath, "utf8");
    const networkText = await readFile(networkJsonPath, "utf8");
    const manifest = JSON.parse(manifestText);
    const wellKnownDir = path.join(siteDir, ".well-known");
    const cardPath = path.join(wellKnownDir, "agent-card.json");
    const factsPath = path.join(wellKnownDir, "agent-facts.json");
    const expectedCard = `${JSON.stringify(buildAgentCard(manifest, spec, origin), null, 2)}\n`;

    if (checkOnly) {
      const actualCard = await readFile(cardPath, "utf8").catch(() => null);
      if (actualCard !== expectedCard) {
        failures.push(`${spec.dir}: .well-known/agent-card.json is missing or out of date.`);
      }
      const factsRaw = await readFile(factsPath, "utf8").catch(() => null);
      if (!factsRaw) {
        failures.push(`${spec.dir}: .well-known/agent-facts.json is missing.`);
      } else {
        const verified = await verifyAgentFacts(JSON.parse(factsRaw), {
          "agent-manifest.json": manifestText,
          [`${spec.network}.network.json`]: networkText,
        });
        if (!verified.valid) {
          failures.push(`${spec.dir}: .well-known/agent-facts.json verification failed (${verified.reason}).`);
        } else {
          console.log(`  NANDA AgentFacts verified: ${verified.agentId} (ECDSA P-256 + SHA-256 OK)`);
        }
      }
    } else {
      await mkdir(wellKnownDir, { recursive: true });
      await writeFile(cardPath, expectedCard);
      const keyPair = await generateSigningKeyPair();
      const factsDoc = await signAgentFacts({
        agentId: `nanda:${new URL(origin).host}/${spec.network}`,
        brand: manifest.brand,
        origin,
        networkName: spec.network,
        networkUrl: `${origin}/${spec.network}`,
        mvpProfile: "0.3",
        capabilities: spec.capabilities,
        artifacts: {
          "agent-manifest.json": manifestText,
          [`${spec.network}.network.json`]: networkText,
        },
      }, keyPair);
      await writeFile(factsPath, `${JSON.stringify(factsDoc, null, 2)}\n`);
      console.log(`  Signed .well-known/agent-card.json + .well-known/agent-facts.json (${factsDoc.agent_id})`);
    }
  }

  failures.push(...await writeOrCheckPeerKeyPins(sitesBaseDir, { checkOnly, useLocalOrigins }));
  return failures;
}

// The caller pins each peer's AgentFacts signing key, so a peer document re-signed with
// another key fails verification in the browser. Pins are rebuilt whenever keys are.
async function writeOrCheckPeerKeyPins(sitesBaseDir, { checkOnly, useLocalOrigins }) {
  const pins = {};
  for (const spec of SITE_SPECS.filter((s) => s.dir !== "accordmesh")) {
    const factsRaw = await readFile(path.join(sitesBaseDir, spec.dir, ".well-known", "agent-facts.json"), "utf8").catch(() => null);
    if (!factsRaw) continue;
    const origin = useLocalOrigins ? spec.localOrigin : spec.prodOrigin;
    pins[origin] = await jwkThumbprint(JSON.parse(factsRaw).proof?.public_key_jwk);
  }
  const pinPath = path.join(sitesBaseDir, "accordmesh", "js", "peer-key-pins.js");
  const text = `// Generated by scripts/build-all.mjs. Do not edit.\n// SHA-256 thumbprints of each peer's AgentFacts signing key, pinned by the caller.\nexport const PEER_KEY_PINS = Object.freeze(${JSON.stringify(pins, null, 2)});\n`;
  if (checkOnly) {
    const actual = await readFile(pinPath, "utf8").catch(() => null);
    return actual === text ? [] : ["accordmesh: js/peer-key-pins.js is missing or does not match the peers' AgentFacts keys."];
  }
  await writeFile(pinPath, text);
  console.log(`  Pinned ${Object.keys(pins).length} peer AgentFacts signing keys -> accordmesh/js/peer-key-pins.js`);
  return [];
}

const isCheck = process.argv.includes("--check");
const isLocal = process.argv.includes("--local");

if (isLocal) {
  const syncRes = runNode(SYNC_SCRIPT, []);
  if (syncRes.status !== 0) {
    process.stderr.write(syncRes.stderr || syncRes.stdout);
    process.exit(1);
  }
  const localRoot = path.join(ROOT, ".local-sites");
  await rm(localRoot, { recursive: true, force: true });
  await cp(path.join(ROOT, "sites"), localRoot, { recursive: true });

  const pairs = SITE_SPECS.map((s) => [s.prodOrigin, s.localOrigin]);
  for (const spec of SITE_SPECS) {
    const dir = path.join(localRoot, spec.dir);
    for (const rel of [
      "agent-manifest.json",
      `${spec.network}.hocon`,
      "js/store.js",
      "js/workspace.js",
      "bridge/write-window.js",
      "_headers",
    ]) {
      await replaceOriginsInFile(path.join(dir, rel), pairs);
    }
  }

  const failures = await buildSitesRoot(localRoot, { checkOnly: false, useLocalOrigins: true });
  if (failures.length) {
    for (const f of failures) console.error(`ERROR: ${f}`);
    process.exit(1);
  }
  console.log("\nOK: Local 5-origin overlay built cleanly in .local-sites/");
} else {
  const syncRes = runNode(SYNC_SCRIPT, isCheck ? ["--check"] : []);
  process.stdout.write(syncRes.stdout);
  if (syncRes.stderr) process.stderr.write(syncRes.stderr);
  if (syncRes.status !== 0) process.exit(1);

  const sealRes = runNode(SEAL_SCRIPT, isCheck ? ["--check"] : []);
  process.stdout.write(sealRes.stdout);
  if (sealRes.stderr) process.stderr.write(sealRes.stderr);
  if (sealRes.status !== 0) process.exit(1);

  const failures = await buildSitesRoot(path.join(ROOT, "sites"), { checkOnly: isCheck, useLocalOrigins: false });
  if (failures.length) {
    console.error("\nBUILD CHECK FAILED:");
    for (const f of failures) console.error(`  - ${f}`);
    process.exit(1);
  }
  console.log(`\nOK: All ${SITE_SPECS.length} production sites passed with 0 errors, 0 warnings, and valid NANDA signatures.`);
}
