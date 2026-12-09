// A vendor's own negotiation desk. The server half runs as one serverless function on the
// vendor's origin (api/negotiate.js) and is the only code that sees the floors, the chain
// seeds, the policy and the token key (environment variable VENDOR_SEALED_SECRETS). The browser half is the
// fetch the vendor's own pages make to it, same-origin.

import { answerKnockOnCost, awardWithProof } from "./counter-offer.js";

export const DESK_PATH = "/api/negotiate";

// role: "venue" | "catering" | "av"; quotesFor({date, headcount}) returns this vendor's
// committed quotes (the same ones its public site issues).
export function createVendorDesk({ role, vendorId, quotesFor }) {
  async function handle(body, secrets) {
    const op = body?.op;
    const args = body?.args || {};
    if (op !== "counter" && op !== "award") return { status: 400, json: { ok: false, reason: "op must be counter or award." } };
    if (!secrets) return { status: 503, json: { ok: false, reason: "This vendor's desk is not configured." } };
    const issued = await quotesFor({ date: args.date, headcount: args.headcount });
    if (!issued?.ok) return { status: 200, json: { ok: false, reason: issued?.reason || "Could not quote." } };
    try {
      const json = op === "counter"
        ? await answerKnockOnCost({ role, vendorId, quotes: issued.quotes, secrets, request: args })
        : await awardWithProof({ vendorId, quotes: issued.quotes, secrets, request: args });
      return { status: 200, json: { ...json, vendor: issued.vendor } };
    } catch (error) {
      return { status: 500, json: { ok: false, reason: `Desk error: ${error.message}` } };
    }
  }

  async function nodeHandler(req, res) {
    let body = req.body;
    if (body === undefined || typeof body === "string") {
      let raw = typeof body === "string" ? body : "";
      if (!raw) {
        for await (const chunk of req) raw += chunk;
      }
      try {
        body = raw ? JSON.parse(raw) : {};
      } catch {
        body = {};
      }
    }
    let secrets = null;
    try {
      secrets = process.env.VENDOR_SEALED_SECRETS ? JSON.parse(process.env.VENDOR_SEALED_SECRETS) : null;
    } catch {
      secrets = null;
    }
    const out = req.method === "POST" ? await handle(body, secrets) : { status: 405, json: { ok: false, reason: "POST only." } };
    res.statusCode = out.status;
    res.setHeader("Content-Type", "application/json; charset=utf-8");
    res.setHeader("Cache-Control", "no-store");
    res.end(JSON.stringify(out.json));
  }

  return { handle, nodeHandler };
}

// Browser side: the vendor's bridge and hold window call their own origin's desk.
export async function callVendorDesk(op, args, { origin = globalThis.location?.origin } = {}) {
  const resp = await fetch(new URL(DESK_PATH, origin).href, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    credentials: "omit",
    cache: "no-store",
    body: JSON.stringify({ op, args }),
  });
  let json = null;
  try {
    json = await resp.json();
  } catch {
    json = null;
  }
  if (!json) return { ok: false, reason: `Vendor desk HTTP ${resp.status}.` };
  return json;
}
