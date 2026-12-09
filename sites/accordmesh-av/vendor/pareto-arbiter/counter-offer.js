// One counter-offer round on knock-on costs, plus award-time reveal of the sealed floor.
//
// Buyer side (runs in the visitor's browser):
//   planCounterRound()     which room causes costs at the other vendors, and what to ask
//   acceptCounterOffers()  keep only counters that lower a price the buyer computed itself
//   verifyRevealedFloor()  check a revealed floor against the commitment published earlier
//
// Vendor side (runs only on the vendor's own server, which holds the floor and salt):
//   answerKnockOnCost()    one counter per item, never below the floor, with a signed token
//   awardAndReveal()       accept an agreed price and reveal the floor, or refuse below it
//
// Every number is computed in code on each side. Nothing here asks a model for a price.

import { canonicalJson, computeReserveCommitment, verifyReserveCommitment } from "./sealed-bid.js";
import { priceQuote } from "./pricing.js";

const encoder = new TextEncoder();

export const KNOCK_ON_CODES = Object.freeze({
  NO_KITCHEN_HOTBOX: { flag: "venueHasCommercialKitchen", triggersWhen: false, role: "catering", surchargeField: "noKitchenHotboxSurcharge" },
  HIGH_REVERB_ACOUSTIC_PACK: { flag: "venueNeedsAcousticPack", triggersWhen: true, role: "av", surchargeField: "highReverbAcousticKitSurcharge" },
});

const MAX_KNOCK_ON_USD = 500;

async function hmacHex(keyHex, text) {
  if (typeof keyHex !== "string" || keyHex.length < 32) {
    throw new Error("Vendor desk token key is missing or too short.");
  }
  const keyBytes = new Uint8Array(keyHex.match(/../g).map((h) => parseInt(h, 16)));
  const key = await globalThis.crypto.subtle.importKey("raw", keyBytes, { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const sig = await globalThis.crypto.subtle.sign("HMAC", key, encoder.encode(text));
  return [...new Uint8Array(sig)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

function counterTokenBody({ vendorId, itemId, date, headcount, contextVenueItemId, counterPriceUsd }) {
  return canonicalJson({
    scheme: "accordmesh-counter-v1",
    vendorId: String(vendorId),
    itemId: String(itemId),
    date: String(date),
    headcount: Number(headcount),
    contextVenueItemId: String(contextVenueItemId),
    counterPriceUsd: Number(counterPriceUsd),
  });
}

function constantTimeEqual(a, b) {
  if (typeof a !== "string" || typeof b !== "string" || a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i += 1) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

// ---------- Buyer side ----------

// Finds the cheapest room that makes the other vendors charge more, and builds the one
// request every vendor receives. Returns null when no combination has a knock-on cost.
export function planCounterRound(paretoResult, mandate = {}) {
  const bundles = paretoResult?.allBundles || [];
  const coupled = bundles.filter((b) => b.couplingSurcharge > 0 && b.feasible);
  if (!coupled.length) return null;
  const byRoom = new Map();
  for (const b of coupled) {
    const v = b.components.venue;
    const current = byRoom.get(v.itemId);
    if (!current || b.totalCost < current.totalCost) byRoom.set(v.itemId, b);
  }
  const anchor = [...byRoom.values()].sort((a, b) => a.components.venue.negotiatedPrice - b.components.venue.negotiatedPrice)[0];
  const codes = new Set(anchor.couplingAdjustments.map((a) => a.code));
  const knockOnCosts = anchor.couplingAdjustments
    .filter((a) => KNOCK_ON_CODES[a.code])
    .map((a) => ({ code: a.code, amountUsd: Math.round(a.amountUsd) }));
  const request = {
    date: String(mandate.date || ""),
    headcount: Number(mandate.headcount || 0),
    venueItemId: anchor.components.venue.itemId,
    venueHasCommercialKitchen: !codes.has("NO_KITCHEN_HOTBOX"),
    venueNeedsAcousticPack: codes.has("HIGH_REVERB_ACOUSTIC_PACK"),
    knockOnCosts,
  };
  return {
    request,
    venueItemName: anchor.components.venue.itemName,
    knockOnTotalUsd: knockOnCosts.reduce((s, k) => s + k.amountUsd, 0),
    cheapestBefore: { bundleId: anchor.bundleId, totalCost: anchor.totalCost },
  };
}

// Plain text of the request (within the 140-character consent preview), for the consent
// card, the egress check and the assistant path's partner message.
export function describeCounterRequest(plan) {
  const r = plan.request;
  const traits = [r.venueHasCommercialKitchen ? null : "no kitchen", r.venueNeedsAcousticPack ? "echoey" : null].filter(Boolean).join(", ");
  const costs = r.knockOnCosts.map((k) => `${k.code === "NO_KITCHEN_HOTBOX" ? "caterer hotbox" : "AV mic pack"} +$${k.amountUsd}`).join(", ");
  return `Counter-offer once: ${r.venueItemId}, ${r.date}, ${r.headcount} guests${traits ? `; ${traits}` : ""}; ${costs}.`;
}

// A counter is kept only if it is for an item the buyer was quoted, names the same room,
// and lowers the price the buyer computed itself from the vendor's public quote.
export function acceptCounterOffers({ answer, quotes = [], plan, mandate = {} }) {
  const kept = [];
  const rejected = [];
  for (const c of answer?.counters || []) {
    const quote = quotes.find((q) => q.itemId === c.itemId && q.vendorId === answer.vendor?.vendorId);
    if (!quote) {
      rejected.push({ itemId: c.itemId, reason: "not an item this vendor quoted" });
      continue;
    }
    const posted = priceQuote(quote, mandate).negotiatedPrice;
    const price = Number(c.counterPriceUsd);
    if (c.contextVenueItemId !== plan.request.venueItemId) {
      rejected.push({ itemId: c.itemId, reason: "counter is for a different room" });
    } else if (!Number.isInteger(price) || price <= 0 || price > posted) {
      rejected.push({ itemId: c.itemId, reason: `counter $${price} does not lower the posted $${posted}` });
    } else if (typeof c.counterToken !== "string" || c.counterToken.length !== 64) {
      rejected.push({ itemId: c.itemId, reason: "missing vendor token" });
    } else {
      kept.push({
        vendorId: quote.vendorId,
        vendorName: quote.vendorName,
        itemId: quote.itemId,
        itemName: quote.itemName,
        contextVenueItemId: c.contextVenueItemId,
        postedPriceUsd: posted,
        counterPriceUsd: price,
        concessionUsd: posted - price,
        counterToken: c.counterToken,
      });
    }
  }
  return { kept, rejected };
}

export async function verifyRevealedFloor({ quote, reveal, agreedPriceUsd }) {
  if (!quote || !reveal) return { valid: false, reason: "No reveal returned." };
  const matches = await verifyReserveCommitment({
    vendorId: quote.vendorId,
    itemId: quote.itemId,
    reserveFloor: Number(reveal.reserveFloor),
    salt: String(reveal.salt || ""),
    commitment: quote.reserveFloorHash,
  });
  if (!matches) {
    return { valid: false, reason: "Revealed floor and salt do not hash to the commitment the vendor published with its quote." };
  }
  const floor = Number(reveal.reserveFloor);
  if (Number(agreedPriceUsd) < floor) {
    return { valid: false, reason: `Agreed $${agreedPriceUsd} is below the revealed floor $${floor}.` };
  }
  return { valid: true, floor, marginUsd: Number(agreedPriceUsd) - floor };
}

// ---------- Vendor side (server only) ----------

function validateCounterRequest(r) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(String(r?.date || ""))) return "Provide a valid YYYY-MM-DD event date.";
  const h = Number(r.headcount);
  if (!Number.isInteger(h) || h < 5 || h > 120) return "Headcount must be an integer between 5 and 120.";
  if (typeof r.venueItemId !== "string" || !r.venueItemId) return "Name the room (venueItemId) the knock-on cost comes from.";
  return null;
}

function itemFloor(secrets, itemId) {
  const entry = secrets?.items?.[itemId];
  if (!entry || !Number.isFinite(Number(entry.reserveFloor)) || !entry.salt) {
    throw new Error(`No sealed floor configured for ${itemId}.`);
  }
  return { reserveFloor: Number(entry.reserveFloor), salt: String(entry.salt) };
}

// Refuses to run if the server's floor does not match the commitment the public site ships.
async function assertCommitmentMatches(vendorId, quote, secrets) {
  const { reserveFloor, salt } = itemFloor(secrets, quote.itemId);
  const expected = await computeReserveCommitment({ vendorId, itemId: quote.itemId, reserveFloor, salt });
  if (expected !== quote.reserveFloorHash) {
    throw new Error(`Server floor for ${quote.itemId} does not match the published commitment.`);
  }
  return reserveFloor;
}

// role: "venue" | "catering" | "av". quotes: this vendor's own committed quotes for the
// request's date and headcount. secrets: { items: {itemId: {reserveFloor, salt}}, policy: {knockOnShare}, tokenKey }.
export async function answerKnockOnCost({ role, vendorId, quotes, secrets, request }) {
  const invalid = validateCounterRequest(request);
  if (invalid) return { ok: false, reason: invalid };
  const share = Number(secrets?.policy?.knockOnShare);
  if (!(share > 0 && share <= 1)) throw new Error("Vendor desk policy is missing.");
  const mandate = { date: request.date, headcount: Number(request.headcount) };

  let targets = [];
  let pressureUsd = 0;
  let basis = "";
  if (role === "venue") {
    const room = quotes.find((q) => q.itemId === request.venueItemId);
    if (!room) return { ok: false, reason: `Unknown room id "${request.venueItemId}".` };
    // The venue only accepts knock-on claims its own room's features can cause, each capped.
    for (const k of Array.isArray(request.knockOnCosts) ? request.knockOnCosts : []) {
      const amount = Math.max(0, Math.min(MAX_KNOCK_ON_USD, Math.round(Number(k?.amountUsd) || 0)));
      if (k?.code === "NO_KITCHEN_HOTBOX" && room.coupling?.hasCommercialKitchen === false) pressureUsd += amount;
      if (k?.code === "HIGH_REVERB_ACOUSTIC_PACK" && room.coupling?.acousticTreatmentNeeded === true) pressureUsd += amount;
    }
    targets = [room];
    basis = `${room.itemName} causes $${pressureUsd} at the other vendors`;
  } else {
    const code = Object.keys(KNOCK_ON_CODES).find((c) => KNOCK_ON_CODES[c].role === role);
    const rule = KNOCK_ON_CODES[code];
    if (!rule) return { ok: false, reason: `Unknown vendor role "${role}".` };
    if (request[rule.flag] !== rule.triggersWhen) {
      return { ok: true, counters: [], note: "That room adds no extra cost on our side, so our posted prices stand." };
    }
    targets = quotes;
    basis = "our own surcharge for that room";
  }

  const counters = [];
  for (const quote of targets) {
    const floor = await assertCommitmentMatches(vendorId, quote, secrets);
    const posted = priceQuote(quote, mandate).negotiatedPrice;
    let pressure = pressureUsd;
    if (role !== "venue") {
      const field = Object.values(KNOCK_ON_CODES).find((r) => r.role === role).surchargeField;
      pressure = Math.round(Number(quote.coupling?.[field] || 0));
    }
    const room = Math.max(0, posted - floor);
    const concession = Math.min(room, Math.round(share * pressure));
    if (concession <= 0) continue;
    const counterPriceUsd = posted - concession;
    const tokenFields = {
      vendorId,
      itemId: quote.itemId,
      date: request.date,
      headcount: Number(request.headcount),
      contextVenueItemId: request.venueItemId,
      counterPriceUsd,
    };
    counters.push({
      itemId: quote.itemId,
      itemName: quote.itemName,
      contextVenueItemId: request.venueItemId,
      postedPriceUsd: posted,
      counterPriceUsd,
      concessionUsd: concession,
      reason: `One-time counter for this combination, based on ${basis}.`,
      counterToken: await hmacHex(secrets.tokenKey, counterTokenBody(tokenFields)),
    });
  }
  return {
    ok: true,
    counters,
    note: counters.length
      ? "One round only: asking again returns the same counter. The floor stays sealed until you confirm a hold."
      : "No room to move on that combination; our posted prices stand.",
  };
}

// Called from the vendor's own hold window after the visitor confirms. Reveals the floor
// only for a price the vendor accepts: its posted price, or a counter it signed.
export async function awardAndReveal({ vendorId, quotes, secrets, request }) {
  const quote = quotes.find((q) => q.itemId === request?.itemId);
  if (!quote) return { ok: false, reason: `Unknown item id "${request?.itemId}".` };
  if (!/^\d{4}-\d{2}-\d{2}$/.test(String(request.date || ""))) return { ok: false, reason: "Provide a valid YYYY-MM-DD event date." };
  const headcount = Number(request.headcount);
  const agreed = Number(request.agreedPriceUsd);
  if (!Number.isInteger(agreed) || agreed <= 0) return { ok: false, reason: "agreedPriceUsd must be a whole dollar amount." };

  const floor = await assertCommitmentMatches(vendorId, quote, secrets);
  const posted = priceQuote(quote, { date: request.date, headcount }).negotiatedPrice;
  let basis = "posted";
  if (request.counterToken) {
    const expected = await hmacHex(secrets.tokenKey, counterTokenBody({
      vendorId,
      itemId: quote.itemId,
      date: request.date,
      headcount,
      contextVenueItemId: request.contextVenueItemId || "",
      counterPriceUsd: agreed,
    }));
    if (!constantTimeEqual(expected, String(request.counterToken))) {
      return { ok: false, reason: "That counter-offer token is not one we issued for this price, date and room." };
    }
    basis = "counter";
  } else if (agreed < posted) {
    return { ok: false, reason: `$${agreed} is below our posted $${posted} for this date. Ask for a counter-offer first.` };
  }
  if (agreed < floor) {
    return { ok: false, reason: `We cannot accept $${agreed} for ${quote.itemName}.` };
  }
  const { salt } = itemFloor(secrets, quote.itemId);
  return {
    ok: true,
    basis,
    agreedPriceUsd: agreed,
    reveal: { vendorId, itemId: quote.itemId, reserveFloor: floor, salt, reserveCommitment: quote.reserveFloorHash },
  };
}
