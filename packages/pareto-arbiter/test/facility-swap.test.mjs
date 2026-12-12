import assert from "node:assert/strict";
import test from "node:test";
import {
  acceptFacilityDeals,
  checkFacilityToken,
  checkWaiverToken,
  considerFacilityOffer,
  createSealedQuote,
  describeFacilityRequest,
  offerFacilities,
  planCounterRound,
  planFacilityRound,
  runParetoArbiter,
} from "../src/index.js";

const KEY = (c) => c.repeat(64);
const mandate = { date: "2027-01-21", headcount: 40, maxBudget: 5000, weights: { cost: 35, flexibility: 25, fit: 25, eco: 15 } };

async function q(vendorId, itemId, listPrice, coupling, attributes = {}) {
  return createSealedQuote({
    vendorId, vendorName: vendorId, vendorOrigin: `https://${vendorId}.example`, itemId, itemName: itemId, listPrice,
    reserveFloor: Math.round(listPrice * 0.7), salt: `${itemId}-s`, seedLow: `${itemId}-l`, seedUp: `${itemId}-u`,
    concessionTiers: [], coupling,
    attributes: { maxCapacity: 80, wheelchairAccessible: true, freeCancelDays: 5, conditionalHoldHours: 48, ecoScore: 80, ...attributes },
  });
}

async function world() {
  const venues = [
    await q("venue", "hall", 1300, { hasCommercialKitchen: true, acousticTreatmentNeeded: false, maxLoadInWindowMinutes: 120 }),
    await q("venue", "loft", 1000, { hasCommercialKitchen: false, acousticTreatmentNeeded: true, maxLoadInWindowMinutes: 120 }),
  ];
  const caterers = [await q("cater", "menu", 900, { loadInMinutes: 30, noKitchenHotboxSurcharge: 180 }, { dietaryOptions: ["vegan"] })];
  const avs = [await q("av", "rig", 600, { loadInMinutes: 30, highReverbAcousticKitSurcharge: 240 })];
  const venueSecrets = {
    tokenKey: KEY("a"),
    facilities: { loft: {
      NO_KITCHEN_HOTBOX: { facilityId: "prep", name: "prep room", spec: { warmingCabinets: 2, sink: true, accessMinutes: 120 }, feeUsd: 60, closedWeekdays: [0] },
      HIGH_REVERB_ACOUSTIC_PACK: { facilityId: "drapes", name: "drapes", spec: { reverbReductionPct: 30 }, feeUsd: 40 },
    } },
  };
  const caterSecrets = { tokenKey: KEY("b"), facilityNeeds: { NO_KITCHEN_HOTBOX: { minWarmingCabinets: 2, needsSink: true, minAccessMinutes: 90 } } };
  const avSecrets = { tokenKey: KEY("c"), facilityNeeds: { HIGH_REVERB_ACOUSTIC_PACK: { minReverbReductionPct: 45 } } };
  return { venues, caterers, avs, venueSecrets, caterSecrets, avSecrets };
}

async function round(w, overrides = {}) {
  const before = runParetoArbiter({ venues: w.venues, caterers: w.caterers, avProviders: w.avs, mandate });
  const plan = planFacilityRound(before, mandate);
  const venue = await offerFacilities({ vendorId: "venue", quotes: w.venues, secrets: w.venueSecrets, request: plan.request });
  const answers = [];
  for (const offer of venue.offers) {
    const [role, vendorId, quotes, secrets] = offer.code === "NO_KITCHEN_HOTBOX" ? ["catering", "cater", w.caterers, w.caterSecrets] : ["av", "av", w.avs, w.avSecrets];
    answers.push(await considerFacilityOffer({ role, vendorId, quotes, secrets, request: { offer: overrides.offer?.(offer) || offer } }));
  }
  const accepted = await acceptFacilityDeals({ plan, offers: venue.offers, answers: overrides.answers?.(answers) || answers, partnerQuotes: { catering: w.caterers, av: w.avs } });
  return { before, plan, venue, answers, accepted };
}

test("Facility round: venue offers what its private terms allow, caterer accepts, AV declines on its own rule", async () => {
  const w = await world();
  const { plan, venue, answers, accepted } = await round(w);
  assert.equal(plan.request.venueItemId, "loft");
  assert.deepEqual(plan.request.codes.sort(), ["HIGH_REVERB_ACOUSTIC_PACK", "NO_KITCHEN_HOTBOX"]);
  assert.ok(describeFacilityRequest(plan).length <= 140);
  assert.equal(venue.offers.length, 2);
  const cater = answers.find((a) => a.code === "NO_KITCHEN_HOTBOX");
  const av = answers.find((a) => a.code === "HIGH_REVERB_ACOUSTIC_PACK");
  assert.equal(cater.accepted, true);
  assert.equal(cater.waivedUsd, 180);
  assert.equal(av.accepted, false);
  assert.match(av.reason, /echo/);
  assert.equal(accepted.deals.length, 1);
  assert.equal(accepted.deals[0].netSavingUsd, 120);
  assert.equal(accepted.declined.length, 1);
  assert.equal(JSON.stringify(answers).includes("minWarmingCabinets"), false, "private needs are not sent");
});

test("Arbiter: the deal removes the hotbox charge for that room and partner only, and the counter plan no longer asks about it", async () => {
  const w = await world();
  const { before, accepted } = await round(w);
  const after = runParetoArbiter({ venues: w.venues, caterers: w.caterers, avProviders: w.avs, mandate, facilityDeals: accepted.deals });
  const loftBefore = before.allBundles.find((b) => b.components.venue.itemId === "loft");
  const loftAfter = after.allBundles.find((b) => b.components.venue.itemId === "loft");
  assert.equal(loftBefore.totalCost - loftAfter.totalCost, 120);
  assert.ok(loftAfter.couplingAdjustments.some((a) => a.code === "FACILITY_SWAP" && a.replaces === "NO_KITCHEN_HOTBOX"));
  assert.ok(!loftAfter.couplingAdjustments.some((a) => a.code === "NO_KITCHEN_HOTBOX"));
  const hall = after.allBundles.find((b) => b.components.venue.itemId === "hall");
  assert.equal(hall.couplingSurcharge, 0);
  const counterPlan = planCounterRound(after, mandate);
  assert.deepEqual(counterPlan.request.knockOnCosts.map((k) => k.code), ["HIGH_REVERB_ACOUSTIC_PACK"]);
  assert.equal(counterPlan.request.venueHasCommercialKitchen, true, "the caterer is not asked again about a charge it dropped");
});

test("Facility round: a waiver that names another offer, or a fee above the saving, is not a deal", async () => {
  const w = await world();
  const wrongLink = await round(w, { answers: (as) => as.map((a) => (a.accepted ? { ...a, contingentOn: "0".repeat(64) } : a)) });
  assert.equal(wrongLink.accepted.deals.length, 0);
  const tamperedOffer = await round(w, { offer: (o) => ({ ...o, feeUsd: 10 }) });
  assert.ok(tamperedOffer.answers.every((a) => a.ok === false && /hash/.test(a.reason)), "a partner refuses an offer whose hash does not match");
  assert.equal(tamperedOffer.accepted.deals.length, 0);
  const pricey = { ...w, venueSecrets: { ...w.venueSecrets, facilities: { loft: { NO_KITCHEN_HOTBOX: { ...w.venueSecrets.facilities.loft.NO_KITCHEN_HOTBOX, feeUsd: 200 } } } } };
  const r = await round(pricey);
  assert.equal(r.accepted.deals.length, 0);
  assert.match(r.accepted.rejected[0].reason, /not less than/);
});

test("Facility round: with a fetcher, the partner ignores any inline offer and uses the venue's own", async () => {
  const w = await world();
  const before = runParetoArbiter({ venues: w.venues, caterers: w.caterers, avProviders: w.avs, mandate });
  const plan = planFacilityRound(before, mandate);
  const fetchVenueOffer = (req) => offerFacilities({ vendorId: "venue", quotes: w.venues, secrets: w.venueSecrets, request: req });
  const real = (await fetchVenueOffer(plan.request)).offers.find((o) => o.code === "HIGH_REVERB_ACOUSTIC_PACK");
  const ref = { venueItemId: "loft", date: mandate.date, headcount: 40, code: real.code, offerHash: real.offerHash.slice(0, 16) };
  // A forged inline offer with better drapes would pass the AV crew's needs; it must be ignored.
  const forged = { ...real, spec: { reverbReductionPct: 99 }, feeUsd: 0 };
  const r = await considerFacilityOffer({ role: "av", vendorId: "av", quotes: w.avs, secrets: w.avSecrets, request: { ...ref, offer: forged }, fetchVenueOffer });
  assert.equal(r.accepted, false, "the real drapes still fall short");
  const fake = await considerFacilityOffer({ role: "av", vendorId: "av", quotes: w.avs, secrets: w.avSecrets, request: { ...ref, offerHash: "0".repeat(16) }, fetchVenueOffer });
  assert.equal(fake.ok, false, "a reference to no real offer is refused");
});

test("Facility round: a closed day means no offer; tokens bind fee, room and offer at hold time", async () => {
  const w = await world();
  const sunday = await offerFacilities({ vendorId: "venue", quotes: w.venues, secrets: w.venueSecrets, request: { date: "2027-01-24", headcount: 40, venueItemId: "loft", codes: ["NO_KITCHEN_HOTBOX"] } });
  assert.equal(sunday.offers.length, 0);
  const { accepted } = await round(w);
  const d = accepted.deals[0];
  const hold = { itemId: "loft", date: mandate.date, headcount: 40, facilityId: d.facilityId, facilityFeeUsd: d.facilityFeeUsd, facilityToken: d.facilityToken };
  assert.equal(await checkFacilityToken({ vendorId: "venue", secrets: w.venueSecrets, request: hold }), true);
  assert.equal(await checkFacilityToken({ vendorId: "venue", secrets: w.venueSecrets, request: { ...hold, facilityFeeUsd: 1 } }), false);
  const waiver = { date: mandate.date, headcount: 40, contextVenueItemId: "loft", waivedCode: d.code, offerHash: d.offerHash, waiverToken: d.waiverToken };
  assert.equal(await checkWaiverToken({ vendorId: "cater", secrets: w.caterSecrets, request: waiver }), true);
  assert.equal(await checkWaiverToken({ vendorId: "cater", secrets: w.caterSecrets, request: { ...waiver, contextVenueItemId: "hall" } }), false);
  // A hold may carry 16-character references so it fits the consent card; each desk checks
  // them against the full token it recomputes. Anything else is refused.
  const short = (t) => t.slice(0, 16);
  assert.equal(await checkFacilityToken({ vendorId: "venue", secrets: w.venueSecrets, request: { ...hold, facilityToken: short(d.facilityToken) } }), true);
  assert.equal(await checkWaiverToken({ vendorId: "cater", secrets: w.caterSecrets, request: { ...waiver, offerHash: short(d.offerHash), waiverToken: short(d.waiverToken) } }), true);
  assert.equal(await checkWaiverToken({ vendorId: "cater", secrets: w.caterSecrets, request: { ...waiver, waiverToken: "0123456789abcdef" } }), false);
  assert.equal(await checkWaiverToken({ vendorId: "cater", secrets: w.caterSecrets, request: { ...waiver, waiverToken: d.waiverToken.slice(0, 15) } }), false);
  assert.equal(await checkFacilityToken({ vendorId: "venue", secrets: w.venueSecrets, request: { ...hold, facilityToken: d.facilityToken.slice(0, 32) } }), false);
  assert.equal(await checkWaiverToken({ vendorId: "cater", secrets: w.caterSecrets, request: { ...waiver, offerHash: d.offerHash.slice(0, 8) } }), false);
});

test("egress check: hex token references are not phone numbers, real phone numbers still are", async () => {
  const { inspectEgressMessage } = await import("../src/index.js");
  const hold = "Hold essential-boxes 2027-01-21 40 guests $990 room timber-loft. waiver offerHash 086b6b821af7d80c waiverToken 8415e09216615814.";
  assert.equal(inspectEgressMessage(hold).clean, true);
  assert.equal(inspectEgressMessage("Call 415-555-0134 about the hold.").violations[0].code, "PII_PHONE");
  assert.equal(inspectEgressMessage("Hold ref 4155550134 please").violations[0].code, "PII_PHONE");
});
