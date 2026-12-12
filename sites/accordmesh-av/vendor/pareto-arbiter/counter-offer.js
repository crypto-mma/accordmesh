// One counter-offer round on knock-on costs, with floor range proofs instead of a reveal.
//
// Buyer side (runs in the visitor's browser):
//   planCounterRound()     which room causes costs at the other vendors, and what to ask
//   acceptCounterOffers()  keep only counters that lower the buyer's own computed price and
//                          carry a valid proof of where the vendor's floor lies
//   verifyAwardProof()     on hold, check the vendor's proof that its floor is at or below
//                          the agreed price, against the chain it published with the quote
//
// Vendor side (runs only on the vendor's own server, which holds the floor and seeds):
//   answerKnockOnCost()    one counter per item, never at or below the floor, with an HMAC
//                          token and a proof "floor is between L and the counter"
//   awardWithProof()       accept the posted price or a signed counter, and prove the floor
//                          is at or below it; anything else is refused
//
// The floor itself is never sent anywhere. Every number is computed in code on each side.

import {
  canonicalJson,
  commitFloorChains,
  computeReserveCommitment,
  proveFloorAtLeast,
  proveFloorAtMost,
  verifyFloorAtLeast,
  verifyFloorAtMost,
} from "./sealed-bid.js";
import { priceQuote } from "./pricing.js";

const encoder = new TextEncoder();

export const KNOCK_ON_CODES = Object.freeze({
  NO_KITCHEN_HOTBOX: { flag: "venueHasCommercialKitchen", triggersWhen: false, role: "catering", surchargeField: "noKitchenHotboxSurcharge" },
  HIGH_REVERB_ACOUSTIC_PACK: { flag: "venueNeedsAcousticPack", triggersWhen: true, role: "av", surchargeField: "highReverbAcousticKitSurcharge" },
});

const MAX_KNOCK_ON_USD = 500; // per code, after merging duplicates
const PROOF_BUCKET_USD = 100; // a counter proves the floor is within this many dollars, rounded up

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

// Tokens this desk issues are 64 hex characters (HMAC-SHA-256). A hold may carry only their
// first 16 (a 64-bit reference) so the request fits a 140-character consent card. The desk
// recomputes the full token from the hold's own fields and compares the reference to it.
export const TOKEN_REF_CHARS = 16;

export function tokenMatches(expected, given) {
  const ref = String(given || "");
  if (!/^(?:[0-9a-f]{16}|[0-9a-f]{64})$/.test(ref)) return false;
  return constantTimeEqual(String(expected).slice(0, ref.length), ref);
}

export function tokenRef(token) {
  return typeof token === "string" ? token.slice(0, TOKEN_REF_CHARS) : token;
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
// lowers the price the buyer computed itself from the vendor's public quote, and carries a
// proof (checked against the floor chain published with that quote) that the vendor's floor
// lies between floorAtLeast and the counter price.
export async function acceptCounterOffers({ answer, quotes = [], plan, mandate = {} }) {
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
    const atLeast = Number(c.proof?.floorAtLeast);
    if (c.contextVenueItemId !== plan.request.venueItemId) {
      rejected.push({ itemId: c.itemId, reason: "counter is for a different room" });
    } else if (!Number.isInteger(price) || price <= 0 || price > posted) {
      rejected.push({ itemId: c.itemId, reason: `counter $${price} does not lower the posted $${posted}` });
    } else if (typeof c.counterToken !== "string" || c.counterToken.length !== 64) {
      rejected.push({ itemId: c.itemId, reason: "missing vendor token" });
    } else if (!quote.floorChain) {
      rejected.push({ itemId: c.itemId, reason: "the quote carries no floor chain to check a proof against" });
    } else if (!Number.isInteger(atLeast) || atLeast > price
      || !(await verifyFloorAtLeast(quote.floorChain, atLeast, c.proof.atLeastWitness))
      || !(await verifyFloorAtMost(quote.floorChain, price, c.proof.atMostWitness))) {
      rejected.push({ itemId: c.itemId, reason: "floor proof does not match the chain published with the quote" });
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
        floorAtLeastUsd: atLeast,
        counterToken: c.counterToken,
      });
    }
  }
  return { kept, rejected };
}

export async function verifyAwardProof({ quote, award }) {
  if (!quote || !award) return { valid: false, reason: "No award returned." };
  if (!quote.floorChain) return { valid: false, reason: "The quote carries no floor chain." };
  const price = Number(award.agreedPriceUsd);
  const ok = await verifyFloorAtMost(quote.floorChain, price, award.proof?.atMostWitness);
  if (!ok) {
    return { valid: false, reason: "The vendor's proof does not match the floor chain it published with its quote." };
  }
  return { valid: true, agreedPriceUsd: price };
}

// ---------- Vendor side (server only) ----------

function validateCounterRequest(r) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(String(r?.date || ""))) return "Provide a valid YYYY-MM-DD event date.";
  const h = Number(r.headcount);
  if (!Number.isInteger(h) || h < 5 || h > 120) return "Headcount must be an integer between 5 and 120.";
  if (typeof r.venueItemId !== "string" || !r.venueItemId) return "Name the room (venueItemId) the knock-on cost comes from.";
  return null;
}

function itemSecrets(secrets, itemId) {
  const entry = secrets?.items?.[itemId];
  if (!entry || !Number.isFinite(Number(entry.reserveFloor)) || !entry.salt || !entry.chainSeedLow || !entry.chainSeedUp) {
    throw new Error(`No sealed floor configured for ${itemId}.`);
  }
  return { reserveFloor: Number(entry.reserveFloor), salt: String(entry.salt), seedLow: entry.chainSeedLow, seedUp: entry.chainSeedUp };
}

// Refuses to run if the server's floor does not match what the public site ships.
async function checkedFloor(vendorId, quote, secrets) {
  const s = itemSecrets(secrets, quote.itemId);
  const expected = await computeReserveCommitment({ vendorId, itemId: quote.itemId, reserveFloor: s.reserveFloor, salt: s.salt });
  const chain = await commitFloorChains({ vendorId, itemId: quote.itemId, reserveFloor: s.reserveFloor, cap: quote.floorChain?.cap, seedLow: s.seedLow, seedUp: s.seedUp });
  if (expected !== quote.reserveFloorHash || chain.low !== quote.floorChain?.low || chain.up !== quote.floorChain?.up) {
    throw new Error(`Server floor for ${quote.itemId} does not match the published commitment.`);
  }
  return s;
}

// The venue merges duplicate claims, keeps only codes its own room can cause, and caps each.
function venuePressure(room, knockOnCosts) {
  const perCode = new Map();
  for (const k of Array.isArray(knockOnCosts) ? knockOnCosts : []) {
    if (!k || perCode.has(k.code)) continue;
    const amount = Math.max(0, Math.min(MAX_KNOCK_ON_USD, Math.round(Number(k.amountUsd) || 0)));
    if (k.code === "NO_KITCHEN_HOTBOX" && room.coupling?.hasCommercialKitchen === false) perCode.set(k.code, amount);
    if (k.code === "HIGH_REVERB_ACOUSTIC_PACK" && room.coupling?.acousticTreatmentNeeded === true) perCode.set(k.code, amount);
  }
  return [...perCode.values()].reduce((s, v) => s + v, 0);
}

// role: "venue" | "catering" | "av". quotes: this vendor's own committed quotes for the
// request's date and headcount. secrets: { items: {itemId: {reserveFloor, salt, chainSeedLow,
// chainSeedUp}}, policy: {knockOnShare, maxRoomShare}, tokenKey }.
export async function answerKnockOnCost({ role, vendorId, quotes, secrets, request }) {
  const invalid = validateCounterRequest(request);
  if (invalid) return { ok: false, reason: invalid };
  const share = Number(secrets?.policy?.knockOnShare);
  const maxRoomShare = Number(secrets?.policy?.maxRoomShare);
  if (!(share > 0 && share <= 1) || !(maxRoomShare > 0 && maxRoomShare < 1)) throw new Error("Vendor desk policy is missing.");
  const mandate = { date: request.date, headcount: Number(request.headcount) };

  let targets = [];
  let pressureFor = () => 0;
  let basis = "";
  if (role === "venue") {
    const room = quotes.find((q) => q.itemId === request.venueItemId);
    if (!room) return { ok: false, reason: `Unknown room id "${request.venueItemId}".` };
    const pressure = venuePressure(room, request.knockOnCosts);
    targets = [room];
    pressureFor = () => pressure;
    basis = `${room.itemName} adds $${pressure} at the other vendors`;
  } else {
    const rule = Object.values(KNOCK_ON_CODES).find((r) => r.role === role);
    if (!rule) return { ok: false, reason: `Unknown vendor role "${role}".` };
    if (request[rule.flag] !== rule.triggersWhen) {
      return { ok: true, counters: [], note: "That room adds no extra cost on our side, so our posted prices stand." };
    }
    targets = quotes;
    pressureFor = (quote) => Math.round(Number(quote.coupling?.[rule.surchargeField] || 0));
    basis = "our own surcharge for that room";
  }

  const counters = [];
  for (const quote of targets) {
    const s = await checkedFloor(vendorId, quote, secrets);
    const posted = priceQuote(quote, mandate).negotiatedPrice;
    // Room is measured from the lowest posted price this item can have, so it does not move
    // with the date or guest count, and the vendor never gives more than a private share of it.
    const lowestPosted = quote.listPrice - Number(quote.maxConcessionUsd || 0);
    const room = Math.max(0, lowestPosted - s.reserveFloor);
    const concession = Math.min(Math.floor(maxRoomShare * room), Math.round(share * pressureFor(quote)));
    if (concession <= 0) continue;
    const counterPriceUsd = posted - concession;
    // The lower bound is the floor rounded down to a fixed $100 grid line, the same for every
    // answer about this item, so changing the claims between asks cannot narrow it further.
    const floorAtLeast = Math.floor(s.reserveFloor / PROOF_BUCKET_USD) * PROOF_BUCKET_USD;
    counters.push({
      itemId: quote.itemId,
      itemName: quote.itemName,
      contextVenueItemId: request.venueItemId,
      postedPriceUsd: posted,
      counterPriceUsd,
      concessionUsd: concession,
      reason: `One-time counter for this combination, based on ${basis}.`,
      proof: {
        floorAtLeast,
        atLeastWitness: await proveFloorAtLeast({ vendorId, itemId: quote.itemId, reserveFloor: s.reserveFloor, seedLow: s.seedLow, bound: floorAtLeast }),
        atMostWitness: await proveFloorAtMost({ vendorId, itemId: quote.itemId, reserveFloor: s.reserveFloor, cap: quote.floorChain.cap, seedUp: s.seedUp, bound: counterPriceUsd }),
      },
      counterToken: await hmacHex(secrets.tokenKey, counterTokenBody({
        vendorId,
        itemId: quote.itemId,
        date: request.date,
        headcount: Number(request.headcount),
        contextVenueItemId: request.venueItemId,
        counterPriceUsd,
      })),
    });
  }
  return {
    ok: true,
    counters,
    note: counters.length
      ? `One round. Each counter comes with a proof that our floor is at most the counter and at least a fixed $${PROOF_BUCKET_USD} grid line below; the floor itself is never sent.`
      : "No room to move on that combination; our posted prices stand.",
  };
}

// Called from the vendor's own hold window after the visitor confirms. Accepts exactly the
// posted price or a counter this desk signed, and proves the floor is at or below it.
export async function awardWithProof({ vendorId, quotes, secrets, request }) {
  const quote = quotes.find((q) => q.itemId === request?.itemId);
  if (!quote) return { ok: false, reason: `Unknown item id "${request?.itemId}".` };
  if (!/^\d{4}-\d{2}-\d{2}$/.test(String(request.date || ""))) return { ok: false, reason: "Provide a valid YYYY-MM-DD event date." };
  const headcount = Number(request.headcount);
  const agreed = Number(request.agreedPriceUsd);
  if (!Number.isInteger(agreed) || agreed <= 0) return { ok: false, reason: "agreedPriceUsd must be a whole dollar amount." };

  const s = await checkedFloor(vendorId, quote, secrets);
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
    if (!tokenMatches(expected, request.counterToken)) {
      return { ok: false, reason: "That counter-offer token is not one we issued for this price, date and room." };
    }
    basis = "counter";
  } else if (agreed !== posted) {
    return { ok: false, reason: `Our price for this date is $${posted}; a different price needs a counter-offer token.` };
  }
  if (agreed <= s.reserveFloor) {
    return { ok: false, reason: `We cannot accept $${agreed} for ${quote.itemName}.` };
  }
  return {
    ok: true,
    basis,
    agreedPriceUsd: agreed,
    proof: {
      atMostWitness: await proveFloorAtMost({ vendorId, itemId: quote.itemId, reserveFloor: s.reserveFloor, cap: quote.floorChain.cap, seedUp: s.seedUp, bound: agreed }),
    },
  };
}
