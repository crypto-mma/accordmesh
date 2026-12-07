// Syncs the unmodified official Open Agentic Web runtime/ and MIT packages into all 5 independent static sites.
// Also verifies byte-for-byte integrity of runtime/ against tools/agentic-web/runtime/ when called with --check.

import { cp, mkdir, readdir, readFile, rm } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const OFFICIAL_RUNTIME = path.join(ROOT, "tools", "agentic-web", "runtime");
const PARETO_SRC = path.join(ROOT, "packages", "pareto-arbiter", "src");
const CARD_SRC = path.join(ROOT, "packages", "accord-pareto-card", "src");
const SITES = [
  "accordmesh",
  "accordmesh-venue",
  "accordmesh-catering",
  "accordmesh-av",
  "accordmesh-rogue",
];

async function listFilesRecursive(dir, base = dir) {
  const entries = await readdir(dir, { withFileTypes: true });
  const files = [];
  for (const entry of entries) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      files.push(...await listFilesRecursive(full, base));
    } else if (entry.isFile()) {
      files.push(path.relative(base, full));
    }
  }
  return files.sort();
}

async function verifyDirectoryExactMatch(sourceDir, targetDir, label) {
  const srcFiles = await listFilesRecursive(sourceDir);
  let dstFiles;
  try {
    dstFiles = await listFilesRecursive(targetDir);
  } catch {
    return [`${label}: missing directory ${targetDir}`];
  }
  const errors = [];
  if (JSON.stringify(srcFiles) !== JSON.stringify(dstFiles)) {
    errors.push(`${label}: file list differs from official source.`);
    return errors;
  }
  for (const rel of srcFiles) {
    const a = await readFile(path.join(sourceDir, rel));
    const b = await readFile(path.join(targetDir, rel));
    if (!a.equals(b)) {
      errors.push(`${label}: ${rel} differs from official source (runtime must stay unmodified).`);
    }
  }
  return errors;
}

const checkOnly = process.argv.includes("--check");
const errors = [];

for (const site of SITES) {
  const siteDir = path.join(ROOT, "sites", site);
  const runtimeTarget = path.join(siteDir, "runtime");
  const paretoTarget = path.join(siteDir, "vendor", "pareto-arbiter");
  const cardTarget = path.join(siteDir, "vendor", "accord-pareto-card");

  if (checkOnly) {
    errors.push(...await verifyDirectoryExactMatch(OFFICIAL_RUNTIME, runtimeTarget, `${site}/runtime`));
    errors.push(...await verifyDirectoryExactMatch(PARETO_SRC, paretoTarget, `${site}/vendor/pareto-arbiter`));
    if (site === "accordmesh") {
      errors.push(...await verifyDirectoryExactMatch(CARD_SRC, cardTarget, `${site}/vendor/accord-pareto-card`));
    }
  } else {
    await mkdir(siteDir, { recursive: true });
    await rm(runtimeTarget, { recursive: true, force: true });
    await cp(OFFICIAL_RUNTIME, runtimeTarget, { recursive: true });
    await rm(paretoTarget, { recursive: true, force: true });
    await cp(PARETO_SRC, paretoTarget, { recursive: true });
    if (site === "accordmesh") {
      await rm(cardTarget, { recursive: true, force: true });
      await cp(CARD_SRC, cardTarget, { recursive: true });
    }
    console.log(`Synced official runtime/ and vendor packages -> sites/${site}`);
  }
}

if (checkOnly) {
  if (errors.length) {
    for (const err of errors) {
      console.error(`ERROR: ${err}`);
    }
    process.exitCode = 1;
  } else {
    console.log(`OK: All ${SITES.length} sites match official runtime/ and vendor packages byte-for-byte.`);
  }
}
