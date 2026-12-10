// Starts all 5 AccordMesh independent sites on 5 distinct browser origins locally!
// Caller runs on http://localhost:4100 and the 4 Peers run on http://127.0.0.1:4101..4104
// so that (1) every site is a distinct CORS origin triggering real Consent Cards, and
// (2) loopback cookies on localhost NEVER reach 127.0.0.1 peers (Trap T-09 compliance!).

import { spawnSync } from "node:child_process";
import { appendFileSync, mkdirSync } from "node:fs";
import { existsSync } from "node:fs";
import { readFile, realpath } from "node:fs/promises";
import http from "node:http";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { deskSecretsFor } from "./seal-vendor-terms.mjs";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const LOCAL_ROOT = path.join(ROOT, ".local-sites");

export const LOCAL_SERVERS = [
  { key: "accordmesh", dir: "accordmesh", host: "localhost", listenHost: "127.0.0.1", port: 4100, origin: "http://localhost:4100", network: "accord_steward" },
  { key: "venue", dir: "accordmesh-venue", host: "127.0.0.1", listenHost: "127.0.0.1", port: 4101, origin: "http://127.0.0.1:4101", network: "harborhall_venue" },
  { key: "catering", dir: "accordmesh-catering", host: "127.0.0.1", listenHost: "127.0.0.1", port: 4102, origin: "http://127.0.0.1:4102", network: "hearthtable_catering" },
  { key: "av", dir: "accordmesh-av", host: "127.0.0.1", listenHost: "127.0.0.1", port: 4103, origin: "http://127.0.0.1:4103", network: "pulsestage_av" },
  { key: "rogue", dir: "accordmesh-rogue", host: "127.0.0.1", listenHost: "127.0.0.1", port: 4104, origin: "http://127.0.0.1:4104", network: "shady_events" },
];

const MIME = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".mjs": "text/javascript; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".svg": "image/svg+xml",
  ".txt": "text/plain; charset=utf-8",
};

const VENDOR_IDS = { venue: "harborhall", catering: "hearthtable", av: "pulsestage" };

// Locally, each vendor's /api/negotiate runs in this process with that vendor's own secrets,
// the way Vercel runs it with that project's VENDOR_SEALED_SECRETS.
// Partner desks check facility offers with the venue's own desk; locally that is 127.0.0.1:4101.
process.env.VENUE_DESK_ORIGIN = process.env.VENUE_DESK_ORIGIN || "http://127.0.0.1:4101";

async function loadDesk(folder, key) {
  const file = path.join(folder, "api", "negotiate.js");
  const secretsPath = path.join(ROOT, ".vendor-secrets.json");
  if (!VENDOR_IDS[key] || !existsSync(file) || !existsSync(secretsPath)) return null;
  const mod = await import(pathToFileURL(file).href);
  const secrets = deskSecretsFor(JSON.parse(await readFile(secretsPath, "utf8")), VENDOR_IDS[key]);
  return { desk: mod.desk, secrets };
}

async function readJsonBody(req) {
  let raw = "";
  for await (const chunk of req) raw += chunk;
  try {
    return raw ? JSON.parse(raw) : {};
  } catch {
    return {};
  }
}

const WORKER_CSP = "default-src 'none'; script-src blob:; connect-src 'none'; worker-src 'none'";

function isPublicCorsPath(urlPath, networkName) {
  return (
    urlPath === "/agent-manifest.json" ||
    urlPath === `/${networkName}` ||
    urlPath.endsWith(".network.json") ||
    urlPath === "/links.json" ||
    urlPath === "/agent-mcp.json" ||
    urlPath.startsWith("/.well-known/") ||
    urlPath === "/bridge/agent-manifest.json"
  );
}

export async function startAllLocalServers({ logDir = null, rebuild = true } = {}) {
  if (rebuild) {
    const build = spawnSync(process.execPath, [path.join(ROOT, "scripts", "build-all.mjs"), "--local"], {
      cwd: ROOT,
      encoding: "utf8",
    });
    if (build.status !== 0) {
      throw new Error(`Local overlay build failed:\n${build.stdout}\n${build.stderr}`);
    }
  }
  if (logDir) {
    mkdirSync(logDir, { recursive: true });
  }

  const running = [];
  for (const cfg of LOCAL_SERVERS) {
    const folder = await realpath(path.join(LOCAL_ROOT, cfg.dir));
    const logFile = logDir ? path.join(logDir, `${cfg.key}.jsonl`) : null;
    const requestLog = [];
    const desk = await loadDesk(folder, cfg.key);

    const server = http.createServer(async (req, res) => {
      const urlPath = new URL(req.url || "/", `http://${cfg.host}:${cfg.port}`).pathname;
      if (urlPath === "/api/negotiate" && desk) {
        const body = req.method === "POST" ? await readJsonBody(req) : null;
        const out = body ? await desk.desk.handle(body, desk.secrets) : { status: 405, json: { ok: false, reason: "POST only." } };
        // fromServer: another vendor's desk checking an offer server to server (no browser Origin).
        const entry = { ts: new Date().toISOString(), site: cfg.key, method: req.method, path: urlPath, op: body?.op || null, fromServer: !req.headers.origin, status: out.status, origin: req.headers.origin || null, hasAuthorizationHeader: Boolean(req.headers.authorization), hasCookieHeader: Boolean(req.headers.cookie) };
        requestLog.push(entry);
        if (logFile) appendFileSync(logFile, `${JSON.stringify(entry)}\n`);
        res.writeHead(out.status, { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store", "X-Content-Type-Options": "nosniff" });
        res.end(JSON.stringify(out.json));
        return;
      }
      const safeRel = urlPath === "/"
        ? "index.html"
        : urlPath === `/${cfg.network}`
          ? `${cfg.network}.network.json`
          : urlPath.replace(/^\/+/, "");
      const target = path.resolve(folder, safeRel);
      const headers = {
        "Cache-Control": "no-cache",
        "X-Content-Type-Options": "nosniff",
      };
      if (isPublicCorsPath(urlPath, cfg.network)) {
        headers["Access-Control-Allow-Origin"] = "*";
      }
      if (urlPath === "/runtime/sandbox-worker.js") {
        headers["Content-Security-Policy"] = WORKER_CSP;
      }

      let status = 200;
      let body = null;
      if (!target.startsWith(folder)) {
        status = 403;
      } else {
        try {
          body = await readFile(target);
          headers["Content-Type"] = MIME[path.extname(target)] || "application/octet-stream";
        } catch {
          status = 404;
        }
      }

      const logEntry = {
        ts: new Date().toISOString(),
        site: cfg.key,
        method: req.method,
        path: urlPath,
        status,
        origin: req.headers.origin || null,
        hasAuthorizationHeader: Boolean(req.headers.authorization),
        hasCookieHeader: Boolean(req.headers.cookie),
      };
      requestLog.push(logEntry);
      if (logFile) {
        appendFileSync(logFile, `${JSON.stringify(logEntry)}\n`);
      }

      res.writeHead(status, headers);
      res.end(body || (status === 404 ? "Not Found" : "Forbidden"));
    });

    await new Promise((resolve, reject) => {
      server.once("error", reject);
      server.listen(cfg.port, cfg.listenHost, resolve);
    });

    running.push({ ...cfg, server, requestLog });
  }

  return {
    servers: running,
    async close() {
      await Promise.all(running.map((item) => new Promise((resolve) => item.server.close(resolve))));
    },
  };
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const cluster = await startAllLocalServers({ logDir: path.join(ROOT, ".logs"), rebuild: true });
  console.log("AccordMesh 5-Origin Local Dev Cluster Running:");
  for (const s of cluster.servers) {
    console.log(`  - ${s.key.padEnd(10)} ${s.origin}/   (network: ${s.origin}/${s.network})`);
  }
  console.log("\nOpen http://localhost:4100/ in Chrome. Press Ctrl+C to stop.");
  process.on("SIGINT", async () => {
    await cluster.close();
    process.exit(0);
  });
}
