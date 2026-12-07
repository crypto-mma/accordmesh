// Unified 4-Gate Automated Verification Harness for AccordMesh (V-1, V-2, V-3, V-4).
// Usage: node scripts/verify-all.mjs

import { spawn } from "node:child_process";
import { rm } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { startAllLocalServers } from "./dev-multi-origin.mjs";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const CHECK_PARTNER = path.join(ROOT, "tools", "agentic-web", "scripts", "check_partner.mjs");
const E2E_SCRIPT = path.join(ROOT, "scripts", "e2e_multi_origin.py");
const LOG_DIR = path.join(ROOT, ".logs", "verify");

function runCmd(cmd, args, label) {
  console.log(`\n============================================================`);
  console.log(`GATE: ${label}`);
  console.log(`CMD:  ${cmd} ${args.join(" ")}`);
  console.log(`============================================================`);
  return new Promise((resolve, reject) => {
    const child = spawn(cmd, args, { cwd: ROOT, stdio: "inherit" });
    child.on("error", reject);
    child.on("close", (code) => {
      if (code !== 0) {
        reject(new Error(`Gate failed: ${label} (exit code ${code})`));
      } else {
        resolve();
      }
    });
  });
}

// V-1: Official build_network.mjs --check (0 errors, 0 warnings) + unmodified runtime/ + NANDA ECDSA verify
await runCmd(process.execPath, ["scripts/build-all.mjs", "--check"], "V-1 Production Build, Spec & Runtime Integrity Check");

// V-3: Package & Site unit/integration tests
await runCmd("npm", ["test"], "V-3 Deterministic Engine, Web Component & Site Action Unit Tests");

// Start 5-Origin Local Cluster for V-2 and V-4
await rm(LOG_DIR, { recursive: true, force: true });
let cluster = await startAllLocalServers({ logDir: LOG_DIR, rebuild: true });
console.log("\nStarted 5-origin local verification cluster on localhost:4100 and 127.0.0.1:4101..4104.");

try {
  // V-2: Official check_partner.mjs across Caller + 3 Independent Vendor Peers (both without --origin and with --origin)
  await runCmd(process.execPath, [CHECK_PARTNER, "http://localhost:4100/accord_steward"], "V-2a check_partner.mjs -> AccordMesh Caller (any origin)");
  await runCmd(process.execPath, [CHECK_PARTNER, "http://127.0.0.1:4101/harborhall_venue"], "V-2b1 check_partner.mjs -> HarborHall Loft (any origin)");
  await runCmd(process.execPath, [CHECK_PARTNER, "http://127.0.0.1:4102/hearthtable_catering"], "V-2c1 check_partner.mjs -> HearthTable Kitchen (any origin)");
  await runCmd(process.execPath, [CHECK_PARTNER, "http://127.0.0.1:4103/pulsestage_av"], "V-2d1 check_partner.mjs -> PulseStage AV (any origin)");
  await runCmd(process.execPath, [CHECK_PARTNER, "http://127.0.0.1:4101/harborhall_venue", "--origin", "http://localhost:4100"], "V-2b2 check_partner.mjs -> HarborHall Loft (from Caller)");
  await runCmd(process.execPath, [CHECK_PARTNER, "http://127.0.0.1:4102/hearthtable_catering", "--origin", "http://localhost:4100"], "V-2c2 check_partner.mjs -> HearthTable Kitchen (from Caller)");
  await runCmd(process.execPath, [CHECK_PARTNER, "http://127.0.0.1:4103/pulsestage_av", "--origin", "http://localhost:4100"], "V-2d2 check_partner.mjs -> PulseStage AV (from Caller)");

  // Reset peer logs right before Browser E2E so we verify strictly 0 peer requests prior to Consent Cards!
  await cluster.close();
  await rm(LOG_DIR, { recursive: true, force: true });
  cluster = await startAllLocalServers({ logDir: LOG_DIR, rebuild: false });

  // V-4: Real Chromium Multi-Origin Browser E2E
  await runCmd("python3", [E2E_SCRIPT, LOG_DIR], "V-4 Real Chromium Multi-Origin §6 Interop, Consent Card, Zero-Key-Leak & Write-Window E2E");
} finally {
  await cluster.close();
}

console.log("\nALL 4 AUTOMATED VERIFICATION GATES (V-1, V-2, V-3, V-4) PASSED 100%!");
