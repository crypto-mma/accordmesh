// Deterministic 4-objective Pareto Frontier + Nash Bargaining + Multi-Vendor Coupled Constraints Engine.
// Zero LLM arithmetic: all pricing, constraints, dominance filtering, and bargaining run in pure JS.

import { surplusRatioAt } from "./sealed-bid.js";
import { priceQuote, scaleQuoteForHeadcount } from "./pricing.js";

export const DEFAULT_COUPLING_RULES = Object.freeze({
  noKitchenHotboxSurcharge: 180,
  noKitchenSetupPenaltyMinutes: 30,
  highReverbAcousticKitSurcharge: 240,
  highReverbSetupPenaltyMinutes: 20,
  outdoorWeatherCoverSurcharge: 150,
});

export const DEFAULT_WEIGHTS = Object.freeze({
  cost: 0.35,
  flexibility: 0.25,
  fit: 0.25,
  eco: 0.15,
});

export function normalizeWeights(weights = {}) {
  const raw = {
    cost: Math.max(0, Number(weights.cost ?? DEFAULT_WEIGHTS.cost)),
    flexibility: Math.max(0, Number(weights.flexibility ?? DEFAULT_WEIGHTS.flexibility)),
    fit: Math.max(0, Number(weights.fit ?? DEFAULT_WEIGHTS.fit)),
    eco: Math.max(0, Number(weights.eco ?? DEFAULT_WEIGHTS.eco)),
  };
  const sum = raw.cost + raw.flexibility + raw.fit + raw.eco;
  if (sum <= 0) {
    return { ...DEFAULT_WEIGHTS };
  }
  return {
    cost: round4(raw.cost / sum),
    flexibility: round4(raw.flexibility / sum),
    fit: round4(raw.fit / sum),
    eco: round4(raw.eco / sum),
  };
}

function round4(value) {
  return Math.round(value * 10000) / 10000;
}

function clamp01(value) {
  return Math.max(0, Math.min(1, value));
}

function computeDietaryScore(cateringAttrs, venueAttrs, avAttrs, mandate) {
  const requiredDiets = Array.isArray(mandate.dietaryRequirements) ? mandate.dietaryRequirements : [];
  const supportedDiets = new Set(Array.isArray(cateringAttrs.dietaryOptions) ? cateringAttrs.dietaryOptions : []);
  let dietRatio = 1;
  if (requiredDiets.length > 0) {
    const matched = requiredDiets.filter((d) => supportedDiets.has(d)).length;
    dietRatio = matched / requiredDiets.length;
  }

  let accessScore = 1;
  if (mandate.requireWheelchair) {
    accessScore = venueAttrs.wheelchairAccessible ? 1 : 0.15;
  } else if (venueAttrs.wheelchairAccessible) {
    accessScore = 1;
  } else {
    accessScore = 0.7;
  }

  let avFitScore = 1;
  const wantsCaptions = mandate.requireLiveCaptions === true;
  const wantsRecording = mandate.requireRecording === true;
  if (wantsCaptions || wantsRecording) {
    let needed = 0;
    let met = 0;
    if (wantsCaptions) {
      needed += 1;
      if (avAttrs.liveCaptions) met += 1;
    }
    if (wantsRecording) {
      needed += 1;
      if (avAttrs.recordingIncluded) met += 1;
    }
    avFitScore = needed > 0 ? met / needed : 1;
  } else {
    avFitScore = (avAttrs.liveCaptions ? 0.5 : 0.35) + (avAttrs.recordingIncluded ? 0.5 : 0.35);
  }

  const baseFit = Number(cateringAttrs.dietaryQualityScore ?? 0.85);
  return round4(clamp01(dietRatio * 0.45 + accessScore * 0.25 + avFitScore * 0.2 + clamp01(baseFit) * 0.1));
}

export function evaluateCoupledBundle({
  venue,
  catering,
  av,
  mandate = {},
  rules = DEFAULT_COUPLING_RULES,
  counterOffers = [],
  facilityDeals = [],
}) {
  const headcount = Math.max(1, Number(mandate.headcount || 40));
  const maxBudget = Number.isFinite(Number(mandate.maxBudget)) ? Number(mandate.maxBudget) : Infinity;

  // Posted price first; then a vendor's accepted counter for this exact room replaces it.
  const priceWithCounter = (quote) => {
    const posted = priceQuote(quote, mandate);
    const counter = counterOffers.find((c) => c.vendorId === quote.vendorId && c.itemId === quote.itemId && c.contextVenueItemId === venue.itemId);
    if (!counter || !(counter.counterPriceUsd < posted.negotiatedPrice)) return { ...posted, counter: null };
    const scaled = scaleQuoteForHeadcount(quote, headcount);
    return {
      ...posted,
      discountUsd: posted.discountUsd + (posted.negotiatedPrice - counter.counterPriceUsd),
      negotiatedPrice: counter.counterPriceUsd,
      vendorSurplusRatio: surplusRatioAt(scaled, counter.counterPriceUsd),
      counter: { postedPriceUsd: posted.negotiatedPrice, counterPriceUsd: counter.counterPriceUsd, counterToken: counter.counterToken },
    };
  };
  const venuePricing = priceWithCounter(venue);
  const cateringPricing = priceWithCounter(catering);
  const avPricing = priceWithCounter(av);

  const couplingAdjustments = [];
  let couplingSurcharge = 0;
  let cateringLoadIn = Number(catering.coupling?.loadInMinutes ?? 45);
  let avLoadIn = Number(av.coupling?.loadInMinutes ?? 45);

  // A facility deal replaces a knock-on charge: the partner drops (part of) its charge and the
  // venue's facility fee is paid instead. Only for the exact venue room and partner vendor.
  const dealFor = (code, partner) => facilityDeals.find((d) => d.code === code && d.venueVendorId === venue.vendorId && d.venueItemId === venue.itemId && d.partnerVendorId === partner.vendorId);
  const applyDeal = (deal, fullFee, partner) => {
    const left = Math.max(0, fullFee - deal.waivedUsd);
    couplingSurcharge += deal.facilityFeeUsd + left;
    couplingAdjustments.push({
      code: "FACILITY_SWAP",
      replaces: deal.code,
      between: [venue.vendorId, partner.vendorId],
      amountUsd: deal.facilityFeeUsd + left,
      extraLoadInMinutes: 0,
      reason: `${venue.vendorName || venue.vendorId} provides ${deal.facilityName} (+$${deal.facilityFeeUsd}), so ${partner.vendorName} drops its $${deal.waivedUsd} charge.`,
    });
  };

  const hotboxDeal = venue.coupling?.hasCommercialKitchen === false ? dealFor("NO_KITCHEN_HOTBOX", catering) : null;
  if (hotboxDeal) applyDeal(hotboxDeal, Number(catering.coupling?.noKitchenHotboxSurcharge ?? rules.noKitchenHotboxSurcharge), catering);
  if (venue.coupling?.hasCommercialKitchen === false && !hotboxDeal) {
    const fee = Number(catering.coupling?.noKitchenHotboxSurcharge ?? rules.noKitchenHotboxSurcharge);
    const extraMinutes = Number(catering.coupling?.noKitchenSetupPenaltyMinutes ?? rules.noKitchenSetupPenaltyMinutes);
    couplingSurcharge += fee;
    cateringLoadIn += extraMinutes;
    couplingAdjustments.push({
      code: "NO_KITCHEN_HOTBOX",
      between: [venue.vendorId, catering.vendorId],
      amountUsd: fee,
      extraLoadInMinutes: extraMinutes,
      reason: `${venue.itemName} lacks a commercial kitchen → ${catering.vendorName} requires insulated hotbox rig (+$${fee}, +${extraMinutes}m load-in).`,
    });
  }

  const reverbDeal = venue.coupling?.acousticTreatmentNeeded === true ? dealFor("HIGH_REVERB_ACOUSTIC_PACK", av) : null;
  if (reverbDeal) applyDeal(reverbDeal, Number(av.coupling?.highReverbAcousticKitSurcharge ?? rules.highReverbAcousticKitSurcharge), av);
  if (venue.coupling?.acousticTreatmentNeeded === true && !reverbDeal) {
    const fee = Number(av.coupling?.highReverbAcousticKitSurcharge ?? rules.highReverbAcousticKitSurcharge);
    const extraMinutes = Number(av.coupling?.highReverbSetupPenaltyMinutes ?? rules.highReverbSetupPenaltyMinutes);
    couplingSurcharge += fee;
    avLoadIn += extraMinutes;
    couplingAdjustments.push({
      code: "HIGH_REVERB_ACOUSTIC_PACK",
      between: [venue.vendorId, av.vendorId],
      amountUsd: fee,
      extraLoadInMinutes: extraMinutes,
      reason: `${venue.itemName} has high acoustic reverberation → ${av.vendorName} adds directional mic & acoustic dampening pack (+$${fee}, +${extraMinutes}m load-in).`,
    });
  }

  if (venue.coupling?.isOutdoor === true && av.coupling?.outdoorWeatherCoverSurcharge) {
    const fee = Number(av.coupling.outdoorWeatherCoverSurcharge ?? rules.outdoorWeatherCoverSurcharge);
    couplingSurcharge += fee;
    couplingAdjustments.push({
      code: "OUTDOOR_WEATHER_COVER",
      between: [venue.vendorId, av.vendorId],
      amountUsd: fee,
      extraLoadInMinutes: 15,
      reason: `${venue.itemName} has outdoor stage exposure → ${av.vendorName} adds weather-sealed cover (+$${fee}).`,
    });
  }

  const infeasibleReasons = [];
  const venueCapacity = Number(venue.attributes?.maxCapacity ?? 100);
  if (venueCapacity < headcount) {
    infeasibleReasons.push(`Venue capacity (${venueCapacity}) is below requested headcount (${headcount}).`);
  }

  const venueLoadInWindow = Number(venue.coupling?.maxLoadInWindowMinutes ?? 120);
  const peakLoadIn = Math.max(cateringLoadIn, avLoadIn);
  if (peakLoadIn > venueLoadInWindow) {
    infeasibleReasons.push(`Required vendor load-in (${peakLoadIn}m) exceeds venue load-in window (${venueLoadInWindow}m).`);
  }

  if (mandate.strictAccessibility && venue.attributes?.wheelchairAccessible === false) {
    infeasibleReasons.push(`Venue ${venue.itemName} does not meet mandatory wheelchair accessibility.`);
  }

  const listTotal = Math.round(venuePricing.listPrice + cateringPricing.listPrice + avPricing.listPrice);
  const negotiatedBaseTotal = Math.round(venuePricing.negotiatedPrice + cateringPricing.negotiatedPrice + avPricing.negotiatedPrice);
  const negotiatedDiscount = Math.max(0, listTotal - negotiatedBaseTotal);
  const totalCost = Math.round(negotiatedBaseTotal + couplingSurcharge);
  const withinBudget = totalCost <= maxBudget;
  if (!withinBudget) {
    infeasibleReasons.push("Exceeds private browser-local budget ceiling (amount kept sealed in sly_data).");
  }

  const minFreeCancelDays = Math.min(
    Number(venue.attributes?.freeCancelDays ?? 0),
    Number(catering.attributes?.freeCancelDays ?? 0),
    Number(av.attributes?.freeCancelDays ?? 0),
  );
  const holdHours = Math.min(
    Number(venue.attributes?.conditionalHoldHours ?? 24),
    Number(catering.attributes?.conditionalHoldHours ?? 24),
    Number(av.attributes?.conditionalHoldHours ?? 24),
  );

  const budgetRef = Number.isFinite(maxBudget) ? maxBudget : Math.max(totalCost, listTotal) * 1.15;
  const costScore = round4(clamp01((budgetRef - totalCost) / Math.max(1, budgetRef * 0.45) + 0.15));
  const flexibilityScore = round4(clamp01((minFreeCancelDays / 14) * 0.8 + (Math.min(holdHours, 72) / 72) * 0.2));
  const fitScore = computeDietaryScore(catering.attributes || {}, venue.attributes || {}, av.attributes || {}, mandate);
  const ecoScore = round4(clamp01(
    (Number(venue.attributes?.ecoScore ?? 70) * 0.35 +
      Number(catering.attributes?.ecoScore ?? 70) * 0.45 +
      Number(av.attributes?.ecoScore ?? 70) * 0.2) / 100
  ));

  const bundleId = `${venue.itemId}__${catering.itemId}__${av.itemId}`;
  const label = `${venue.itemName} + ${catering.itemName} + ${av.itemName}`;

  return {
    bundleId,
    label,
    feasible: infeasibleReasons.length === 0,
    withinBudget,
    infeasibleReasons,
    listTotal,
    negotiatedBaseTotal,
    negotiatedDiscount,
    couplingSurcharge,
    totalCost,
    savingsVsList: Math.max(0, listTotal - totalCost),
    peakLoadInMinutes: peakLoadIn,
    minFreeCancelDays,
    conditionalHoldHours: holdHours,
    couplingAdjustments,
    objectives: {
      cost: costScore,
      flexibility: flexibilityScore,
      fit: fitScore,
      eco: ecoScore,
    },
    vendorSurpluses: {
      venue: venuePricing.vendorSurplusRatio,
      catering: cateringPricing.vendorSurplusRatio,
      av: avPricing.vendorSurplusRatio,
    },
    components: {
      venue: {
        vendorId: venue.vendorId,
        vendorName: venue.vendorName,
        vendorOrigin: venue.vendorOrigin,
        itemId: venue.itemId,
        itemName: venue.itemName,
        listPrice: venuePricing.listPrice,
        negotiatedPrice: venuePricing.negotiatedPrice,
        discountUsd: venuePricing.discountUsd,
        reserveFloorHash: venue.reserveFloorHash,
        counter: venuePricing.counter,
        freeCancelDays: venue.attributes?.freeCancelDays ?? 0,
      },
      catering: {
        vendorId: catering.vendorId,
        vendorName: catering.vendorName,
        vendorOrigin: catering.vendorOrigin,
        itemId: catering.itemId,
        itemName: catering.itemName,
        listPrice: cateringPricing.listPrice,
        negotiatedPrice: cateringPricing.negotiatedPrice,
        discountUsd: cateringPricing.discountUsd,
        reserveFloorHash: catering.reserveFloorHash,
        counter: cateringPricing.counter,
        freeCancelDays: catering.attributes?.freeCancelDays ?? 0,
      },
      av: {
        vendorId: av.vendorId,
        vendorName: av.vendorName,
        vendorOrigin: av.vendorOrigin,
        itemId: av.itemId,
        itemName: av.itemName,
        listPrice: avPricing.listPrice,
        negotiatedPrice: avPricing.negotiatedPrice,
        discountUsd: avPricing.discountUsd,
        reserveFloorHash: av.reserveFloorHash,
        counter: avPricing.counter,
        freeCancelDays: av.attributes?.freeCancelDays ?? 0,
      },
    },
  };
}

export function dominates(candidateA, candidateB) {
  const keys = ["cost", "flexibility", "fit", "eco"];
  let strictlyBetter = false;
  for (const key of keys) {
    const a = Number(candidateA.objectives[key]);
    const b = Number(candidateB.objectives[key]);
    if (a < b) {
      return false;
    }
    if (a > b) {
      strictlyBetter = true;
    }
  }
  return strictlyBetter;
}

export function computeParetoFrontier(bundles) {
  const feasibleBundles = [];
  const infeasible = [];
  for (const bundle of bundles) {
    if (bundle.feasible && bundle.withinBudget) {
      feasibleBundles.push(bundle);
    } else {
      infeasible.push({ ...bundle, paretoStatus: "infeasible" });
    }
  }

  const frontier = [];
  const dominated = [];
  for (let i = 0; i < feasibleBundles.length; i += 1) {
    const current = feasibleBundles[i];
    let dominatedBy = null;
    for (let j = 0; j < feasibleBundles.length; j += 1) {
      if (i !== j && dominates(feasibleBundles[j], current)) {
        dominatedBy = feasibleBundles[j].bundleId;
        break;
      }
    }
    if (dominatedBy) {
      dominated.push({ ...current, paretoStatus: "dominated", dominatedBy });
    } else {
      frontier.push({ ...current, paretoStatus: "frontier", tags: [] });
    }
  }

  if (frontier.length > 0) {
    const pickMax = (fn) => frontier.reduce((best, item) => (fn(item) > fn(best) ? item : best), frontier[0]);
    const pickMin = (fn) => frontier.reduce((best, item) => (fn(item) < fn(best) ? item : best), frontier[0]);
    pickMin((b) => b.totalCost).tags.push("Lowest Cost");
    pickMax((b) => b.objectives.flexibility).tags.push("Latest free cancel");
    pickMax((b) => b.objectives.fit).tags.push("Best diet & access");
    pickMax((b) => b.objectives.eco).tags.push("Most local");
  }

  return { frontier, dominated, infeasible };
}

export function solveNashBargaining(frontier, weights = DEFAULT_WEIGHTS, { disagreementBuyer = 0.05 } = {}) {
  const w = normalizeWeights(weights);
  if (!Array.isArray(frontier) || frontier.length === 0) {
    return { winner: null, ranked: [], weightsUsed: w };
  }

  const ranked = frontier.map((bundle) => {
    const buyerUtility = round4(
      w.cost * bundle.objectives.cost +
      w.flexibility * bundle.objectives.flexibility +
      w.fit * bundle.objectives.fit +
      w.eco * bundle.objectives.eco
    );
    const buyerGain = Math.max(0.01, buyerUtility - disagreementBuyer);
    const v1 = Math.max(0.05, Number(bundle.vendorSurpluses?.venue ?? 0.5));
    const v2 = Math.max(0.05, Number(bundle.vendorSurpluses?.catering ?? 0.5));
    const v3 = Math.max(0.05, Number(bundle.vendorSurpluses?.av ?? 0.5));
    // Weighted Nash Bargaining product: buyer weight 0.55, 3 independent vendors 0.15 each.
    const nashProduct = round4(
      Math.pow(buyerGain, 0.55) *
      Math.pow(v1, 0.15) *
      Math.pow(v2, 0.15) *
      Math.pow(v3, 0.15)
    );
    return {
      ...bundle,
      buyerUtility,
      nashProduct,
    };
  });

  ranked.sort((a, b) => {
    if (b.nashProduct !== a.nashProduct) return b.nashProduct - a.nashProduct;
    if (b.buyerUtility !== a.buyerUtility) return b.buyerUtility - a.buyerUtility;
    return a.totalCost - b.totalCost;
  });

  const winner = ranked[0];
  if (!winner.tags.includes("Recommended")) {
    winner.tags = ["Recommended", ...winner.tags];
  }

  return {
    winner,
    ranked,
    weightsUsed: w,
  };
}

export function runParetoArbiter({ venues = [], caterers = [], avProviders = [], mandate = {}, rules = DEFAULT_COUPLING_RULES, counterOffers = [], facilityDeals = [] }) {
  const allBundles = [];
  for (const venue of venues) {
    for (const catering of caterers) {
      for (const av of avProviders) {
        allBundles.push(evaluateCoupledBundle({ venue, catering, av, mandate, rules, counterOffers, facilityDeals }));
      }
    }
  }

  const { frontier, dominated, infeasible } = computeParetoFrontier(allBundles);
  const nash = solveNashBargaining(frontier, mandate.weights);

  return {
    summary: {
      totalEvaluated: allBundles.length,
      feasibleCount: frontier.length + dominated.length,
      frontierCount: frontier.length,
      dominatedCount: dominated.length,
      infeasibleCount: infeasible.length,
      couplingPenaltiesTriggered: allBundles.filter((b) => b.couplingSurcharge > 0).length,
      counterOffersApplied: counterOffers.length,
      facilityDealsApplied: facilityDeals.length,
      recommendedBundleId: nash.winner ? nash.winner.bundleId : null,
      recommendedTotalCost: nash.winner ? nash.winner.totalCost : null,
    },
    weights: nash.weightsUsed,
    recommended: nash.winner,
    frontier: nash.ranked,
    dominated,
    infeasible,
    allBundles,
    computedAt: new Date().toISOString(),
  };
}
