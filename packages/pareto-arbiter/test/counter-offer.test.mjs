import assert from "node:assert/strict";
import test from "node:test";
import {
  acceptCounterOffers,
  answerKnockOnCost,
  awardAndReveal,
  createSealedQuote,
  planCounterRound,
  priceQuote,
  runParetoArbiter,
  verifyRevealedFloor,
} from "../src/index.js";

const TOKEN_KEY = "0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef";
const DATE = "2027-01-21"; // a Thursday: weekday tiers apply
const mandate = { date: DATE, headcount: 40, maxBudget: 5000, weights: { cost: 35, flexibility: 25, fit: 25, eco: 15 } };

async function quote(vendorId, itemId, listPrice, reserveFloor, tiers, coupling, attributes = {}) {
  return createSealedQuote({
    vendorId,
    vendorName: vendorId,
    vendorOrigin: `https://${vendorId}.example`,
    itemId,
    itemName: itemId,
    listPrice,
    reserveFloor,
    salt: `${itemId}-salt`,
    concessionTiers: tiers,
    coupling,
    attributes: { maxCapacity: 80, wheelchairAccessible: true, freeCancelDays: 5, conditionalHoldHours: 48, ecoScore: 80, ...attributes },
  });
}

async function world() {
  const wk = (d) => [{ id: "wk", label: "Weekday", condition: "weekday", discountUsd: d }];
  const venues = [
    await quote("venue", "hall", 1300, 1150, wk(100), { hasCommercialKitchen: true, acousticTreatmentNeeded: false, maxLoadInWindowMinutes: 120 }),
    await quote("venue", "loft", 1000, 700, wk(100), { hasCommercialKitchen: false, acousticTreatmentNeeded: true, maxLoadInWindowMinutes: 120 }, { freeCancelDays: 3 }),
  ];
  const caterers = [await quote("cater", "menu", 900, 820, wk(40), { loadInMinutes: 30, noKitchenHotboxSurcharge: 180 }, { dietaryOptions: ["vegan"] })];
  const avs = [await quote("av", "rig", 600, 530, wk(30), { loadInMinutes: 30, highReverbAcousticKitSurcharge: 240 }, { liveCaptions: true, recordingIncluded: true })];
  const secrets = (floors, share) => ({ items: floors, policy: { knockOnShare: share }, tokenKey: TOKEN_KEY });
  return {
    venues,
    caterers,
    avs,
    venueSecrets: secrets({ hall: { reserveFloor: 1150, salt: "hall-salt" }, loft: { reserveFloor: 700, salt: "loft-salt" } }, 0.5),
    caterSecrets: secrets({ menu: { reserveFloor: 820, salt: "menu-salt" } }, 0.3),
    avSecrets: secrets({ rig: { reserveFloor: 530, salt: "rig-salt" } }, 0.3),
  };
}

test("Counter round: the buyer asks about the room that causes knock-on costs", async () => {
  const w = await world();
  const before = runParetoArbiter({ venues: w.venues, caterers: w.caterers, avProviders: w.avs, mandate });
  const plan = planCounterRound(before, mandate);
  assert.equal(plan.request.venueItemId, "loft");
  assert.equal(plan.request.venueHasCommercialKitchen, false);
  assert.equal(plan.request.venueNeedsAcousticPack, true);
  assert.equal(plan.knockOnTotalUsd, 420);
  assert.deepEqual(Object.keys(plan.request).sort(), ["date", "headcount", "knockOnCosts", "venueHasCommercialKitchen", "venueItemId", "venueNeedsAcousticPack"]);
});

test("Vendor desk: counters never cross the sealed floor, and a second ask gives the same answer", async () => {
  const w = await world();
  const plan = planCounterRound(runParetoArbiter({ venues: w.venues, caterers: w.caterers, avProviders: w.avs, mandate }), mandate);
  const venue = await answerKnockOnCost({ role: "venue", vendorId: "venue", quotes: w.venues, secrets: w.venueSecrets, request: plan.request });
  assert.equal(venue.ok, true);
  assert.equal(venue.counters.length, 1);
  // posted 900, room 200, half of $420 = 210 -> capped at the floor (700)
  assert.equal(venue.counters[0].postedPriceUsd, 900);
  assert.equal(venue.counters[0].counterPriceUsd, 700);
  const again = await answerKnockOnCost({ role: "venue", vendorId: "venue", quotes: w.venues, secrets: w.venueSecrets, request: plan.request });
  assert.deepEqual(again.counters, venue.counters);

  // A caterer only moves when its own surcharge applies; 30% of $180 = 54, room = 40 -> floor.
  const cater = await answerKnockOnCost({ role: "catering", vendorId: "cater", quotes: w.caterers, secrets: w.caterSecrets, request: plan.request });
  assert.equal(cater.counters[0].counterPriceUsd, 820);
  const noKnock = await answerKnockOnCost({ role: "catering", vendorId: "cater", quotes: w.caterers, secrets: w.caterSecrets, request: { ...plan.request, venueHasCommercialKitchen: true } });
  assert.equal(noKnock.counters.length, 0);

  // Inflated or irrelevant claims are capped/ignored by the venue.
  const inflated = await answerKnockOnCost({ role: "venue", vendorId: "venue", quotes: w.venues, secrets: w.venueSecrets, request: { ...plan.request, venueItemId: "hall", knockOnCosts: [{ code: "NO_KITCHEN_HOTBOX", amountUsd: 9999 }] } });
  assert.equal(inflated.counters.length, 0, "the hall has a kitchen, so a hotbox claim is ignored");
});

test("Vendor desk refuses to run if its server floor does not match the published commitment", async () => {
  const w = await world();
  const plan = planCounterRound(runParetoArbiter({ venues: w.venues, caterers: w.caterers, avProviders: w.avs, mandate }), mandate);
  const wrong = { ...w.venueSecrets, items: { ...w.venueSecrets.items, loft: { reserveFloor: 650, salt: "loft-salt" } } };
  await assert.rejects(() => answerKnockOnCost({ role: "venue", vendorId: "venue", quotes: w.venues, secrets: wrong, request: plan.request }), /does not match the published commitment/);
});

test("Arbiter applies only counters the buyer can check, and only for the named room", async () => {
  const w = await world();
  const before = runParetoArbiter({ venues: w.venues, caterers: w.caterers, avProviders: w.avs, mandate });
  const plan = planCounterRound(before, mandate);
  const venue = await answerKnockOnCost({ role: "venue", vendorId: "venue", quotes: w.venues, secrets: w.venueSecrets, request: plan.request });
  const accepted = acceptCounterOffers({ answer: { ...venue, vendor: { vendorId: "venue" } }, quotes: w.venues, plan, mandate });
  assert.equal(accepted.kept.length, 1);
  const raised = acceptCounterOffers({ answer: { ok: true, vendor: { vendorId: "venue" }, counters: [{ ...venue.counters[0], counterPriceUsd: 950 }] }, quotes: w.venues, plan, mandate });
  assert.equal(raised.kept.length, 0, "a 'counter' above the posted price is ignored");

  const after = runParetoArbiter({ venues: w.venues, caterers: w.caterers, avProviders: w.avs, mandate, counterOffers: accepted.kept });
  const loft = after.allBundles.find((b) => b.components.venue.itemId === "loft");
  const hall = after.allBundles.find((b) => b.components.venue.itemId === "hall");
  assert.equal(loft.components.venue.negotiatedPrice, 700);
  assert.equal(loft.components.venue.counter.postedPriceUsd, 900);
  assert.equal(hall.components.venue.counter, null);
  const loftBefore = before.allBundles.find((b) => b.components.venue.itemId === "loft");
  assert.equal(loftBefore.totalCost - loft.totalCost, 200);
});

test("Award reveals the floor only for a price the vendor accepts, and the buyer checks it", async () => {
  const w = await world();
  const plan = planCounterRound(runParetoArbiter({ venues: w.venues, caterers: w.caterers, avProviders: w.avs, mandate }), mandate);
  const venue = await answerKnockOnCost({ role: "venue", vendorId: "venue", quotes: w.venues, secrets: w.venueSecrets, request: plan.request });
  const c = venue.counters[0];
  const base = { itemId: "loft", date: DATE, headcount: 40 };

  const award = await awardAndReveal({ vendorId: "venue", quotes: w.venues, secrets: w.venueSecrets, request: { ...base, agreedPriceUsd: c.counterPriceUsd, counterToken: c.counterToken, contextVenueItemId: "loft" } });
  assert.equal(award.ok, true);
  assert.equal(award.basis, "counter");
  const loftQuote = w.venues[1];
  const check = await verifyRevealedFloor({ quote: loftQuote, reveal: award.reveal, agreedPriceUsd: award.agreedPriceUsd });
  assert.equal(check.valid, true);
  assert.equal(check.floor, 700);

  const forged = await awardAndReveal({ vendorId: "venue", quotes: w.venues, secrets: w.venueSecrets, request: { ...base, agreedPriceUsd: 650, counterToken: c.counterToken, contextVenueItemId: "loft" } });
  assert.equal(forged.ok, false);
  assert.equal(forged.reveal, undefined, "no floor leaks on a refused award");
  const lowball = await awardAndReveal({ vendorId: "venue", quotes: w.venues, secrets: w.venueSecrets, request: { ...base, agreedPriceUsd: 850 } });
  assert.equal(lowball.ok, false);
  assert.equal(lowball.reveal, undefined);
  const posted = priceQuote(loftQuote, mandate).negotiatedPrice;
  const atPosted = await awardAndReveal({ vendorId: "venue", quotes: w.venues, secrets: w.venueSecrets, request: { ...base, agreedPriceUsd: posted } });
  assert.equal(atPosted.basis, "posted");

  // A vendor that lies about its floor at reveal is caught by the earlier commitment.
  const lie = await verifyRevealedFloor({ quote: loftQuote, reveal: { ...award.reveal, reserveFloor: 760 }, agreedPriceUsd: 800 });
  assert.equal(lie.valid, false);
});
