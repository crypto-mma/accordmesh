// A vendor's own negotiation desk. The server half runs as one serverless function on the
// vendor's origin (api/negotiate.js) and is the only code that sees the floors, the chain
// seeds, the policy and the token key (environment variable VENDOR_SEALED_SECRETS). The browser half is the
// fetch the vendor's own pages make to it, same-origin.

import { answerKnockOnCost, awardWithProof } from "./counter-offer.js";
import { checkFacilityToken, checkWaiverToken, considerFacilityOffer, offerFacilities } from "./facility-swap.js";

const OPS = ["counter", "award", "facility", "consider"];

export const DESK_PATH = "/api/negotiate";

// role: "venue" | "catering" | "av"; quotesFor({date, headcount}) returns this vendor's
// committed quotes (the same ones its public site issues).
export function createVendorDesk({ role, vendorId, quotesFor, fetchVenueOffer = null }) {
  // overrides.fetchVenueOffer lets local tests point a partner at an in-process venue desk.
  async function handle(body, secrets, overrides = {}) {
    const op = body?.op;
    const args = body?.args || {};
    if (!OPS.includes(op)) return { status: 400, json: { ok: false, reason: `op must be one of ${OPS.join(", ")}.` } };
    if (op === "facility" && role !== "venue") return { status: 400, json: { ok: false, reason: "Only a venue offers facilities." } };
    if (op === "consider" && role === "venue") return { status: 400, json: { ok: false, reason: "A venue does not consider facility offers." } };
    if (!secrets) return { status: 503, json: { ok: false, reason: "This vendor's desk is not configured." } };
    // A partner never takes an offer from the request: it fetches it from the venue's desk.
    if (op === "consider") delete args.offer;
    const venueFetcher = overrides.fetchVenueOffer || fetchVenueOffer;
    if (op === "consider" && !venueFetcher) return { status: 503, json: { ok: false, reason: "This desk cannot reach the venue to check offers." } };
    const when = args;
    const issued = await quotesFor({ date: when.date, headcount: when.headcount });
    if (!issued?.ok) return { status: 200, json: { ok: false, reason: issued?.reason || "Could not quote." } };
    try {
      let json;
      if (op === "counter") json = await answerKnockOnCost({ role, vendorId, quotes: issued.quotes, secrets, request: args });
      else if (op === "facility") json = await offerFacilities({ vendorId, quotes: issued.quotes, secrets, request: args });
      else if (op === "consider") json = await considerFacilityOffer({ role, vendorId, quotes: issued.quotes, secrets, request: args, fetchVenueOffer: venueFetcher });
      else {
        // A venue's counter is made for its own room, so a venue hold may leave the room out.
        if (role === "venue" && args.counterToken && !args.contextVenueItemId) args.contextVenueItemId = args.itemId;
        // A partner drops only one kind of charge, so a waiver hold may leave the code out.
        if (role !== "venue" && args.waiverToken && !args.waivedCode) args.waivedCode = role === "catering" ? "NO_KITCHEN_HOTBOX" : "HIGH_REVERB_ACOUSTIC_PACK";
        // A hold may carry this vendor's part of a facility deal; each vendor checks only its own token.
        if (args.facilityToken && !(await checkFacilityToken({ vendorId, secrets, request: args }))) {
          json = { ok: false, reason: "That facility offer is not one we made for this room, date and fee." };
        } else if (args.waiverToken && !(await checkWaiverToken({ vendorId, secrets, request: args }))) {
          json = { ok: false, reason: "That waiver is not one we gave for this room, date and offer." };
        } else {
          json = await awardWithProof({ vendorId, quotes: issued.quotes, secrets, request: args });
          if (json.ok && args.facilityToken) json.facility = { facilityId: args.facilityId, feeUsd: Number(args.facilityFeeUsd) };
          if (json.ok && args.waiverToken) json.waiver = { code: args.waivedCode, offerHash: args.offerHash };
        }
      }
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

// Server side: a partner's desk asks the venue's own desk for an offer (server to server, a
// fixed origin, never one taken from the request).
export function venueOfferFetcher(venueOrigin) {
  return async (request) => {
    const resp = await fetch(new URL(DESK_PATH, venueOrigin).href, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ op: "facility", args: request }),
    });
    return resp.ok ? resp.json() : null;
  };
}
