import assert from "node:assert/strict";
import test from "node:test";
import {
  acceptCounterOffers,
  answerKnockOnCost,
  awardWithProof,
  createSealedQuote,
  planCounterRound,
  priceQuote,
  runParetoArbiter,
  verifyAwardProof,
  verifyFloorAtLeast,
  verifyFloorAtMost,
} from "../src/index.js";

const TOKEN_KEY = "0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef";
const DATE = "2027-01-21"; // a Thursday: weekday tiers apply
const mandate = { date: DATE, headcount: 40, maxBudget: 5000, weights: { cost: 35, flexibility: 25, fit: 25, eco: 15 } };
const seeds = (itemId) => ({ chainSeedLow: `${itemId}-low-seed`, chainSeedUp: `${itemId}-up-seed` });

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
    seedLow: seeds(itemId).chainSeedLow,
    seedUp: seeds(itemId).chainSeedUp,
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
  const item = (id, floor) => ({ reserveFloor: floor, salt: `${id}-salt`, ...seeds(id) });
  const secrets = (items, share) => ({ items, policy: { knockOnShare: share, maxRoomShare: 0.75 }, tokenKey: TOKEN_KEY });
  return {
    venues,
    caterers,
    avs,
    venueSecrets: secrets({ hall: item("hall", 1150), loft: item("loft", 700) }, 0.5),
    caterSecrets: secrets({ menu: item("menu", 820) }, 0.3),
    avSecrets: secrets({ rig: item("rig", 530) }, 0.3),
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

test("Vendor desk: counters stay above the sealed floor, carry a range proof, and repeat on a second ask", async () => {
  const w = await world();
  const plan = planCounterRound(runParetoArbiter({ venues: w.venues, caterers: w.caterers, avProviders: w.avs, mandate }), mandate);
  const venue = await answerKnockOnCost({ role: "venue", vendorId: "venue", quotes: w.venues, secrets: w.venueSecrets, request: plan.request });
  assert.equal(venue.ok, true);
  assert.equal(venue.counters.length, 1);
  const c = venue.counters[0];
  // posted 900, room = 900 - 700 = 200; half of $420 = 210, capped at 75% of room = 150.
  assert.equal(c.postedPriceUsd, 900);
  assert.equal(c.counterPriceUsd, 750);
  assert.ok(c.counterPriceUsd > 700, "a counter never lands on the floor");
  // The proof says only "floor is in [700, 750]" (700 = the floor's fixed $100 grid line).
  assert.equal(c.proof.floorAtLeast, 700);
  const loft = w.venues[1];
  assert.equal(await verifyFloorAtLeast(loft.floorChain, 700, c.proof.atLeastWitness), true);
  assert.equal(await verifyFloorAtMost(loft.floorChain, 750, c.proof.atMostWitness), true);
  assert.equal(await verifyFloorAtLeast(loft.floorChain, 701, c.proof.atLeastWitness), false, "the witness does not prove a tighter bound");
  assert.equal(await verifyFloorAtMost(loft.floorChain, 749, c.proof.atMostWitness), false);
  assert.equal(JSON.stringify(venue).includes('"reserveFloor"'), false, "the floor is never sent");
  const again = await answerKnockOnCost({ role: "venue", vendorId: "venue", quotes: w.venues, secrets: w.venueSecrets, request: plan.request });
  assert.deepEqual(again.counters, venue.counters);

  // A caterer only moves when its own surcharge applies, and never past 75% of its room.
  const cater = await answerKnockOnCost({ role: "catering", vendorId: "cater", quotes: w.caterers, secrets: w.caterSecrets, request: plan.request });
  assert.equal(cater.counters.length, 1);
  assert.ok(cater.counters[0].counterPriceUsd > 820);
  const noKnock = await answerKnockOnCost({ role: "catering", vendorId: "cater", quotes: w.caterers, secrets: w.caterSecrets, request: { ...plan.request, venueHasCommercialKitchen: true } });
  assert.equal(noKnock.counters.length, 0);

  // Irrelevant claims are ignored by the venue.
  const inflated = await answerKnockOnCost({ role: "venue", vendorId: "venue", quotes: w.venues, secrets: w.venueSecrets, request: { ...plan.request, venueItemId: "hall", knockOnCosts: [{ code: "NO_KITCHEN_HOTBOX", amountUsd: 9999 }] } });
  assert.equal(inflated.counters.length, 0, "the hall has a kitchen, so a hotbox claim is ignored");
});

test("Vendor desk: repeated or inflated claims cannot walk the counter down to the floor", async () => {
  const w = await world();
  const plan = planCounterRound(runParetoArbiter({ venues: w.venues, caterers: w.caterers, avProviders: w.avs, mandate }), mandate);
  const dup = Array.from({ length: 20 }, () => ({ code: "NO_KITCHEN_HOTBOX", amountUsd: 500 }));
  const prices = [];
  for (const knockOnCosts of [dup, [{ code: "NO_KITCHEN_HOTBOX", amountUsd: 1e9 }, { code: "HIGH_REVERB_ACOUSTIC_PACK", amountUsd: 1e9 }], plan.request.knockOnCosts]) {
    const r = await answerKnockOnCost({ role: "venue", vendorId: "venue", quotes: w.venues, secrets: w.venueSecrets, request: { ...plan.request, knockOnCosts } });
    prices.push(r.counters[0].counterPriceUsd);
  }
  // The lowest any claim reaches is posted − 75% of room = 900 − 150, never the 700 floor.
  assert.equal(Math.min(...prices), 750);
});

test("Vendor desk: varying claims across many asks does not narrow the proven floor range", async () => {
  const w = await world();
  // Use a floor off the $100 grid so a leak would show.
  const venues = [w.venues[0], await quote("venue", "loft", 1000, 728, [{ id: "wk", label: "Weekday", condition: "weekday", discountUsd: 100 }], { hasCommercialKitchen: false, acousticTreatmentNeeded: true, maxLoadInWindowMinutes: 120 }, { freeCancelDays: 3 })];
  const secrets = { ...w.venueSecrets, items: { ...w.venueSecrets.items, loft: { ...w.venueSecrets.items.loft, reserveFloor: 728 } } };
  const plan = planCounterRound(runParetoArbiter({ venues, caterers: w.caterers, avProviders: w.avs, mandate }), mandate);
  let best = 0;
  let lowestCounter = Infinity;
  for (let amountUsd = 20; amountUsd <= 500; amountUsd += 7) {
    const r = await answerKnockOnCost({ role: "venue", vendorId: "venue", quotes: venues, secrets, request: { ...plan.request, knockOnCosts: [{ code: "NO_KITCHEN_HOTBOX", amountUsd }] } });
    for (const c of r.counters) {
      best = Math.max(best, c.proof.floorAtLeast);
      lowestCounter = Math.min(lowestCounter, c.counterPriceUsd);
    }
  }
  assert.equal(best, 700, "the lower bound never rises above the fixed grid line");
  assert.ok(lowestCounter >= 728 + 1, "no counter reaches the floor");
});

test("Vendor desk refuses to run if its server floor does not match the published commitment", async () => {
  const w = await world();
  const plan = planCounterRound(runParetoArbiter({ venues: w.venues, caterers: w.caterers, avProviders: w.avs, mandate }), mandate);
  const wrong = { ...w.venueSecrets, items: { ...w.venueSecrets.items, loft: { ...w.venueSecrets.items.loft, reserveFloor: 650 } } };
  await assert.rejects(() => answerKnockOnCost({ role: "venue", vendorId: "venue", quotes: w.venues, secrets: wrong, request: plan.request }), /does not match the published commitment/);
});

test("Arbiter applies only counters with a valid proof, and only for the named room", async () => {
  const w = await world();
  const before = runParetoArbiter({ venues: w.venues, caterers: w.caterers, avProviders: w.avs, mandate });
  const plan = planCounterRound(before, mandate);
  const venue = await answerKnockOnCost({ role: "venue", vendorId: "venue", quotes: w.venues, secrets: w.venueSecrets, request: plan.request });
  const answer = { ...venue, vendor: { vendorId: "venue" } };
  const accepted = await acceptCounterOffers({ answer, quotes: w.venues, plan, mandate });
  assert.equal(accepted.kept.length, 1);
  assert.equal(accepted.kept[0].floorAtLeastUsd, 700);
  const raised = await acceptCounterOffers({ answer: { ...answer, counters: [{ ...venue.counters[0], counterPriceUsd: 950 }] }, quotes: w.venues, plan, mandate });
  assert.equal(raised.kept.length, 0, "a 'counter' above the posted price is ignored");
  const bluff = await acceptCounterOffers({ answer: { ...answer, counters: [{ ...venue.counters[0], proof: { ...venue.counters[0].proof, floorAtLeast: 701 } }] }, quotes: w.venues, plan, mandate });
  assert.equal(bluff.kept.length, 0, "claiming a tighter floor than the witness proves is rejected");
  const lower = await acceptCounterOffers({ answer: { ...answer, counters: [{ ...venue.counters[0], counterPriceUsd: 740 }] }, quotes: w.venues, plan, mandate });
  assert.equal(lower.kept.length, 0, "a price the proof does not cover is rejected");

  const after = runParetoArbiter({ venues: w.venues, caterers: w.caterers, avProviders: w.avs, mandate, counterOffers: accepted.kept });
  const loft = after.allBundles.find((b) => b.components.venue.itemId === "loft");
  const hall = after.allBundles.find((b) => b.components.venue.itemId === "hall");
  assert.equal(loft.components.venue.negotiatedPrice, 750);
  assert.equal(loft.components.venue.counter.postedPriceUsd, 900);
  assert.equal(hall.components.venue.counter, null);
  const loftBefore = before.allBundles.find((b) => b.components.venue.itemId === "loft");
  assert.equal(loftBefore.totalCost - loft.totalCost, 150);
});

test("Award accepts only the posted price or a signed counter, and proves the floor is below it without revealing it", async () => {
  const w = await world();
  const plan = planCounterRound(runParetoArbiter({ venues: w.venues, caterers: w.caterers, avProviders: w.avs, mandate }), mandate);
  const venue = await answerKnockOnCost({ role: "venue", vendorId: "venue", quotes: w.venues, secrets: w.venueSecrets, request: plan.request });
  const c = venue.counters[0];
  const base = { itemId: "loft", date: DATE, headcount: 40 };
  const loftQuote = w.venues[1];

  const award = await awardWithProof({ vendorId: "venue", quotes: w.venues, secrets: w.venueSecrets, request: { ...base, agreedPriceUsd: c.counterPriceUsd, counterToken: c.counterToken, contextVenueItemId: "loft" } });
  assert.equal(award.ok, true);
  assert.equal(award.basis, "counter");
  assert.equal(JSON.stringify(award).includes("700"), false, "the floor is not in the award");
  assert.equal((await verifyAwardProof({ quote: loftQuote, award })).valid, true);
  assert.equal((await verifyAwardProof({ quote: loftQuote, award: { ...award, agreedPriceUsd: 720 } })).valid, false, "the proof is bound to the agreed price");

  const forged = await awardWithProof({ vendorId: "venue", quotes: w.venues, secrets: w.venueSecrets, request: { ...base, agreedPriceUsd: 650, counterToken: c.counterToken, contextVenueItemId: "loft" } });
  assert.equal(forged.ok, false);
  assert.equal(forged.proof, undefined);
  const otherDay = await awardWithProof({ vendorId: "venue", quotes: w.venues, secrets: w.venueSecrets, request: { ...base, date: "2027-01-22", agreedPriceUsd: c.counterPriceUsd, counterToken: c.counterToken, contextVenueItemId: "loft" } });
  assert.equal(otherDay.ok, false, "a token is bound to its date");
  const posted = priceQuote(loftQuote, mandate).negotiatedPrice;
  for (const agreedPriceUsd of [posted + 1, posted + 500, 850]) {
    const r = await awardWithProof({ vendorId: "venue", quotes: w.venues, secrets: w.venueSecrets, request: { ...base, agreedPriceUsd } });
    assert.equal(r.ok, false, `untokened $${agreedPriceUsd} is refused`);
  }
  const atPosted = await awardWithProof({ vendorId: "venue", quotes: w.venues, secrets: w.venueSecrets, request: { ...base, agreedPriceUsd: posted } });
  assert.equal(atPosted.basis, "posted");
  assert.equal((await verifyAwardProof({ quote: loftQuote, award: atPosted })).valid, true);
});
