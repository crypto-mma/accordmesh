// A three-party, non-price deal that removes a knock-on cost instead of discounting around it.
//
// Example: the Timber Loft has no kitchen, so the caterer charges +$180 for a hotbox rig.
// The venue's own server may offer its prep room (warming cabinets, sink, access time) for a
// fee. The caterer's own server checks that room against its private equipment needs and, if
// it is enough, waives the hotbox charge. The waiver names the exact offer it depends on (by
// hash), so neither promise counts without the other. The planner only checks the link and
// the arithmetic; it decides nothing for the vendors.
//
// Buyer side (browser):  planFacilityRound, describeFacilityRequest, acceptFacilityDeals
// Vendor side (server):  offerFacilities (venue), considerFacilityOffer (caterer / AV),
//                        checkFacilityToken / checkWaiverToken (at hold time)

import { canonicalJson, sha256Hex } from "./sealed-bid.js";
import { KNOCK_ON_CODES, TOKEN_REF_CHARS, tokenMatches } from "./counter-offer.js";

const encoder = new TextEncoder();

async function hmacHex(keyHex, text) {
  if (typeof keyHex !== "string" || keyHex.length < 32) throw new Error("Vendor desk token key is missing or too short.");
  const keyBytes = new Uint8Array(keyHex.match(/../g).map((h) => parseInt(h, 16)));
  const key = await globalThis.crypto.subtle.importKey("raw", keyBytes, { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const sig = await globalThis.crypto.subtle.sign("HMAC", key, encoder.encode(text));
  return [...new Uint8Array(sig)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

const ROLE_LABEL = { catering: "caterer", av: "AV crew" };

// The hash both sides use to name an offer. Covers every field of the offer, token included.
export async function facilityOfferHash(offer) {
  const { offerHash, ...body } = offer || {};
  return sha256Hex(canonicalJson(body));
}

function facilityTokenBody({ vendorId, itemId, date, headcount, facilityId, feeUsd, code }) {
  return canonicalJson({ scheme: "accordmesh-facility-v1", vendorId, itemId, date, headcount: Number(headcount), facilityId, feeUsd: Number(feeUsd), code });
}

// The waiver names the offer by the first 16 hex characters of its hash, so a hold can carry
// that reference instead of the full hash. The offer itself is still checked in full when the
// waiver is given (considerFacilityOffer fetches it from the venue and hashes it).
function waiverTokenBody({ vendorId, date, headcount, contextVenueItemId, code, offerHash }) {
  return canonicalJson({ scheme: "accordmesh-waiver-v2", vendorId, date, headcount: Number(headcount), contextVenueItemId, code, offerRef: String(offerHash || "").slice(0, TOKEN_REF_CHARS) });
}

function validDateHeadcount(r) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(String(r?.date || ""))) return "Provide a valid YYYY-MM-DD event date.";
  const h = Number(r.headcount);
  if (!Number.isInteger(h) || h < 5 || h > 120) return "Headcount must be an integer between 5 and 120.";
  return null;
}

// ---------- Buyer side ----------

// The room to work on is the cheapest one whose combinations carry a knock-on cost.
export function planFacilityRound(paretoResult, mandate = {}) {
  const coupled = (paretoResult?.allBundles || []).filter((b) => b.feasible && b.couplingAdjustments.some((a) => KNOCK_ON_CODES[a.code]));
  if (!coupled.length) return null;
  const anchor = coupled.sort((a, b) => a.components.venue.negotiatedPrice - b.components.venue.negotiatedPrice || a.totalCost - b.totalCost)[0];
  const codes = [...new Set(anchor.couplingAdjustments.filter((a) => KNOCK_ON_CODES[a.code]).map((a) => a.code))];
  return {
    request: { date: String(mandate.date || ""), headcount: Number(mandate.headcount || 0), venueItemId: anchor.components.venue.itemId, codes },
    venueVendorId: anchor.components.venue.vendorId,
    venueItemName: anchor.components.venue.itemName,
  };
}

export function describeFacilityRequest(plan) {
  const r = plan.request;
  const what = r.codes.map((c) => (c === "NO_KITCHEN_HOTBOX" ? "caterer's hotbox" : "AV mic pack")).join(" and ");
  return `Can ${r.venueItemId} offer something on ${r.date} (${r.headcount} guests) so the ${what} is not needed?`;
}

// Keeps a deal only if the partner's waiver names this exact offer, the venue's offer is for
// the planned room and code, and the waiver saves more than the facility costs.
export async function acceptFacilityDeals({ plan, offers = [], answers = [], partnerQuotes = {} }) {
  const deals = [];
  const declined = [];
  const rejected = [];
  for (const offer of offers) {
    const rule = KNOCK_ON_CODES[offer?.code];
    const answer = answers.find((a) => a?.offerHash === offer?.offerHash);
    if (!rule || offer.venueItemId !== plan.request.venueItemId || !plan.request.codes.includes(offer.code)) {
      rejected.push({ code: offer?.code, reason: "offer is for a different room or problem" });
      continue;
    }
    if (offer.offerHash !== (await facilityOfferHash(offer))) {
      rejected.push({ code: offer.code, reason: "offer hash does not match its contents" });
      continue;
    }
    if (!answer) {
      rejected.push({ code: offer.code, reason: `no answer from the ${ROLE_LABEL[rule.role]}` });
      continue;
    }
    if (!answer.accepted) {
      declined.push({ code: offer.code, facilityName: offer.facilityName, partnerVendorId: answer.vendorId, reason: String(answer.reason || "declined") });
      continue;
    }
    const quotes = partnerQuotes[rule.role] || [];
    const surcharge = Math.max(0, ...quotes.filter((q) => q.vendorId === answer.vendorId).map((q) => Number(q.coupling?.[rule.surchargeField] || 0)));
    const waived = Number(answer.waivedUsd);
    if (answer.contingentOn !== offer.offerHash || typeof answer.waiverToken !== "string" || answer.waiverToken.length !== 64) {
      rejected.push({ code: offer.code, reason: "waiver does not name this offer" });
    } else if (!Number.isInteger(waived) || waived <= 0 || waived > surcharge) {
      rejected.push({ code: offer.code, reason: `waiver of $${waived} does not match the $${surcharge} charge` });
    } else if (waived - Number(offer.feeUsd) <= 0) {
      rejected.push({ code: offer.code, reason: `the room fee ($${offer.feeUsd}) is not less than the waived charge ($${waived})` });
    } else {
      deals.push({
        code: offer.code,
        venueVendorId: offer.vendorId,
        venueItemId: offer.venueItemId,
        facilityId: offer.facilityId,
        facilityName: offer.facilityName,
        facilityFeeUsd: Number(offer.feeUsd),
        facilityToken: offer.facilityToken,
        partnerRole: rule.role,
        partnerVendorId: answer.vendorId,
        waivedUsd: waived,
        waiverToken: answer.waiverToken,
        offerHash: offer.offerHash,
        netSavingUsd: waived - Number(offer.feeUsd),
      });
    }
  }
  return { deals, declined, rejected };
}

// ---------- Vendor side: the venue ----------

// secrets.facilities: { [itemId]: { [code]: { facilityId, name, spec, feeUsd, closedWeekdays? } } }
export async function offerFacilities({ vendorId, quotes, secrets, request }) {
  const invalid = validDateHeadcount(request);
  if (invalid) return { ok: false, reason: invalid };
  const room = quotes.find((q) => q.itemId === request.venueItemId);
  if (!room) return { ok: false, reason: `Unknown room id "${request.venueItemId}".` };
  const own = secrets?.facilities?.[room.itemId] || {};
  const weekday = new Date(`${request.date}T12:00:00Z`).getUTCDay();
  const offers = [];
  const notes = [];
  for (const code of new Set(Array.isArray(request.codes) ? request.codes : [])) {
    const f = own[code];
    if (!KNOCK_ON_CODES[code] || !f) continue;
    if ((f.closedWeekdays || []).includes(weekday)) {
      notes.push(`${f.name} is not available on that day.`);
      continue;
    }
    const offer = {
      scheme: "accordmesh-facility-offer-v1",
      vendorId,
      venueItemId: room.itemId,
      date: request.date,
      headcount: Number(request.headcount),
      code,
      facilityId: f.facilityId,
      facilityName: f.name,
      spec: f.spec,
      feeUsd: Number(f.feeUsd),
      contingentOn: { role: KNOCK_ON_CODES[code].role, waive: code },
      facilityToken: await hmacHex(secrets.tokenKey, facilityTokenBody({ vendorId, itemId: room.itemId, date: request.date, headcount: request.headcount, facilityId: f.facilityId, feeUsd: f.feeUsd, code })),
    };
    offer.offerHash = await facilityOfferHash(offer);
    offers.push(offer);
  }
  return { ok: true, offers, note: offers.length ? `Offered only if the other vendor drops its charge.` : notes.join(" ") || "Nothing we can offer for that room and date." };
}

// ---------- Vendor side: the caterer or AV crew ----------

// The request is a short reference ({venueItemId, date, headcount, code, offerHash prefix}),
// so it fits a 140-character consent preview. This vendor's server fetches the full offer
// from the venue's own desk (fetchVenueOffer) and checks that its hash starts with the
// reference, so neither the planner nor its model can alter the offer in transit.
// secrets.facilityNeeds: { [code]: { minWarmingCabinets?, needsSink?, minAccessMinutes?, minReverbReductionPct? } }
// With fetchVenueOffer (always, on a vendor's server) the offer is fetched from the venue and
// any offer in the request is ignored. An inline request.offer is accepted only without a
// fetcher, for library use and unit tests.
export async function considerFacilityOffer({ role, vendorId, quotes, secrets, request, fetchVenueOffer = null }) {
  let offer = fetchVenueOffer ? null : request?.offer || null;
  if (!offer) {
    const ref = request || {};
    const invalidRef = validDateHeadcount(ref);
    if (invalidRef) return { ok: false, reason: invalidRef };
    if (typeof ref.offerHash !== "string" || !/^[0-9a-f]{16,64}$/.test(ref.offerHash)) return { ok: false, reason: "Give the offer's hash (at least 16 hex characters)." };
    if (!fetchVenueOffer) return { ok: false, reason: "This desk cannot reach the venue to check the offer." };
    const fetched = await fetchVenueOffer({ date: ref.date, headcount: Number(ref.headcount), venueItemId: ref.venueItemId, codes: [ref.code] });
    offer = (fetched?.offers || []).find((o) => o.code === ref.code && String(o.offerHash).startsWith(ref.offerHash)) || null;
    if (!offer) return { ok: false, reason: "The venue's desk has no offer matching that reference." };
  }
  const rule = KNOCK_ON_CODES[offer?.code];
  if (!rule || rule.role !== role) return { ok: false, reason: "That offer is not about a charge we make." };
  const invalid = validDateHeadcount(offer);
  if (invalid) return { ok: false, reason: invalid };
  const offerHash = await facilityOfferHash(offer);
  if (offer.offerHash && offer.offerHash !== offerHash) return { ok: false, reason: "The offer's hash does not match its contents." };
  const needs = secrets?.facilityNeeds?.[offer.code];
  const spec = offer.spec || {};
  const shortfalls = [];
  if (!needs) shortfalls.push("we have no way to replace that charge with a facility");
  else {
    if (needs.minWarmingCabinets && Number(spec.warmingCabinets || 0) < needs.minWarmingCabinets) shortfalls.push("not enough warming capacity for this menu");
    if (needs.needsSink && spec.sink !== true) shortfalls.push("no sink");
    if (needs.minAccessMinutes && Number(spec.accessMinutes || 0) < needs.minAccessMinutes) shortfalls.push("too little access time before service");
    if (needs.minReverbReductionPct && Number(spec.reverbReductionPct || 0) < needs.minReverbReductionPct) shortfalls.push("does not cut the echo enough for clear speech without our mic pack");
  }
  const base = { ok: true, vendorId, code: offer.code, offerHash, facilityName: offer.facilityName };
  if (shortfalls.length) {
    return { ...base, accepted: false, reason: `${offer.facilityName}: ${shortfalls.join("; ")}. Our charge stands.` };
  }
  const waivedUsd = Math.max(0, ...quotes.map((q) => Math.round(Number(q.coupling?.[rule.surchargeField] || 0))));
  return {
    ...base,
    accepted: true,
    waivedUsd,
    contingentOn: offerHash,
    reason: `${offer.facilityName} meets our needs, so we drop the $${waivedUsd} charge, only together with that offer.`,
    waiverToken: await hmacHex(secrets.tokenKey, waiverTokenBody({ vendorId, date: offer.date, headcount: offer.headcount, contextVenueItemId: offer.venueItemId, code: offer.code, offerHash })),
  };
}

// ---------- Hold time: each vendor checks only its own token ----------

export async function checkFacilityToken({ vendorId, secrets, request }) {
  const f = Object.values(secrets?.facilities?.[request.itemId] || {}).find((x) => x.facilityId === request.facilityId);
  if (!f || Number(request.facilityFeeUsd) !== Number(f.feeUsd)) return false;
  const code = Object.entries(secrets.facilities[request.itemId]).find(([, x]) => x.facilityId === request.facilityId)[0];
  const expected = await hmacHex(secrets.tokenKey, facilityTokenBody({ vendorId, itemId: request.itemId, date: request.date, headcount: request.headcount, facilityId: f.facilityId, feeUsd: f.feeUsd, code }));
  return tokenMatches(expected, request.facilityToken);
}

export async function checkWaiverToken({ vendorId, secrets, request }) {
  if (!/^[0-9a-f]{16,64}$/.test(String(request.offerHash || ""))) return false;
  const expected = await hmacHex(secrets.tokenKey, waiverTokenBody({
    vendorId,
    date: request.date,
    headcount: request.headcount,
    contextVenueItemId: request.contextVenueItemId || "",
    code: request.waivedCode,
    offerHash: request.offerHash,
  }));
  return tokenMatches(expected, request.waiverToken);
}
