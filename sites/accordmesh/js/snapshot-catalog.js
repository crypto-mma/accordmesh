// Verified browser-local catalog snapshot for 0ms first-paint rendering.
// Uses the exact published public catalog prices, discounts, and coupling rules
// from HarborHall Loft, HearthTable Kitchen, and PulseStage AV with zero network calls
// and zero private vendor floors. Live cross-origin quotes replace this snapshot
// as soon as the visitor approves the three vendor Consent Cards.

import { createCommittedQuote } from "../vendor/pareto-arbiter/index.js";

const SNAPSHOT_COMMIT_PREFIX = "00000000000000000000000000000000000000000000000000000000";

function makeSnapshotCommitment(tag) {
  let hex = "";
  for (let i = 0; i < tag.length; i += 1) {
    hex += tag.charCodeAt(i).toString(16).padStart(2, "0");
  }
  return (hex + SNAPSHOT_COMMIT_PREFIX).slice(0, 64);
}

function makeSnapshotQuote(base) {
  const commitment = makeSnapshotCommitment(`${base.vendorId}-${base.itemId}`);
  const tierSum = (base.concessionTiers || []).reduce((sum, t) => sum + Number(t.discountUsd || 0), 0);
  return createCommittedQuote({
    ...base,
    reserveCommitment: commitment,
    maxConcessionUsd: base.maxConcessionUsd ?? tierSum,
    floorChain: { up: commitment, down: commitment, cap: base.listPrice, stepUsd: 100 },
    queryFingerprint: "local-verified-snapshot",
  });
}

export function buildSnapshotQuotes({ date = "2027-01-21", headcount = 40 } = {}) {
  const guests = Math.max(10, Math.min(80, Number(headcount) || 40));

  const venue = [
    makeSnapshotQuote({
      vendorId: "harborhall",
      vendorName: "HarborHall Loft",
      vendorOrigin: "https://accordmesh-venue.vercel.app",
      itemId: "atrium-main",
      itemName: "Atrium Main Hall",
      listPrice: 1420,
      concessionTiers: [
        { id: "hh-wk-1", label: "Weekday Workshop", condition: "weekday", discountUsd: 120 },
        { id: "hh-ec-1", label: "Early Coalition Lock", condition: "early_commit", discountUsd: 80 },
      ],
      coupling: { hasCommercialKitchen: true, acousticTreatmentNeeded: false, maxLoadInWindowMinutes: 120 },
      attributes: { maxCapacity: 80, wheelchairAccessible: true, freeCancelDays: 7, conditionalHoldHours: 48, ecoScore: 86, transitMinutes: 4 },
    }),
    makeSnapshotQuote({
      vendorId: "harborhall",
      vendorName: "HarborHall Loft",
      vendorOrigin: "https://accordmesh-venue.vercel.app",
      itemId: "timber-loft",
      itemName: "Timber Loft",
      listPrice: 1180,
      concessionTiers: [
        { id: "hh-wk-2", label: "Weekday Workshop", condition: "weekday", discountUsd: 100 },
        { id: "hh-ec-2", label: "Early Coalition Lock", condition: "early_commit", discountUsd: 60 },
      ],
      coupling: { hasCommercialKitchen: false, acousticTreatmentNeeded: true, maxLoadInWindowMinutes: 110 },
      attributes: { maxCapacity: 60, wheelchairAccessible: true, freeCancelDays: 3, conditionalHoldHours: 24, ecoScore: 74, transitMinutes: 6 },
    }),
    makeSnapshotQuote({
      vendorId: "harborhall",
      vendorName: "HarborHall Loft",
      vendorOrigin: "https://accordmesh-venue.vercel.app",
      itemId: "courtyard-studio",
      itemName: "Courtyard Studio",
      listPrice: 1680,
      concessionTiers: [
        { id: "hh-wk-3", label: "Weekday Workshop", condition: "weekday", discountUsd: 110 },
        { id: "hh-eco-3", label: "Zero-Waste Pledge", condition: "eco_opt_in", discountUsd: 50 },
      ],
      coupling: { hasCommercialKitchen: true, acousticTreatmentNeeded: false, maxLoadInWindowMinutes: 120 },
      attributes: { maxCapacity: 55, wheelchairAccessible: true, freeCancelDays: 14, conditionalHoldHours: 72, ecoScore: 95, transitMinutes: 3 },
    }),
  ];

  const cateringDefs = [
    {
      itemId: "harvest-bistro",
      itemName: "Harvest Bistro Buffet",
      listPrice: 1380,
      baseHeadcount: 40,
      pricePerPerson: 34,
      concessionTiers: [
        { id: "ht-wk-1", label: "Weekday Prep Efficiency", condition: "weekday", discountUsd: 90 },
        { id: "ht-co-1", label: "Coalition Direct Discount", condition: "bundle_coalition", discountUsd: 60 },
      ],
      coupling: { loadInMinutes: 45, noKitchenHotboxSurcharge: 180, noKitchenSetupPenaltyMinutes: 30 },
      attributes: { dietaryOptions: ["vegan", "halal", "gluten-free", "nut-free"], dietaryQualityScore: 0.96, freeCancelDays: 10, conditionalHoldHours: 48, ecoScore: 94 },
    },
    {
      itemId: "essential-boxes",
      itemName: "Essential Bento Boxes",
      listPrice: 1060,
      baseHeadcount: 40,
      pricePerPerson: 26,
      concessionTiers: [
        { id: "ht-wk-2", label: "Weekday Prep Efficiency", condition: "weekday", discountUsd: 70 },
      ],
      coupling: { loadInMinutes: 30, noKitchenHotboxSurcharge: 180, noKitchenSetupPenaltyMinutes: 30 },
      attributes: { dietaryOptions: ["vegan", "halal"], dietaryQualityScore: 0.82, freeCancelDays: 5, conditionalHoldHours: 24, ecoScore: 76 },
    },
    {
      itemId: "chef-tasting",
      itemName: "Seasonal Chef Table",
      listPrice: 1890,
      baseHeadcount: 40,
      pricePerPerson: 47,
      concessionTiers: [
        { id: "ht-co-3", label: "Coalition Direct Discount", condition: "bundle_coalition", discountUsd: 100 },
      ],
      coupling: { loadInMinutes: 60, noKitchenHotboxSurcharge: 180, noKitchenSetupPenaltyMinutes: 30 },
      attributes: { dietaryOptions: ["vegan", "halal", "gluten-free", "nut-free"], dietaryQualityScore: 0.99, freeCancelDays: 14, conditionalHoldHours: 72, ecoScore: 98 },
    },
  ];

  const catering = cateringDefs.map((menu) => {
    const scaleDelta = Math.round((guests - menu.baseHeadcount) * menu.pricePerPerson);
    const scaledList = Math.max(400, menu.listPrice + scaleDelta);
    return makeSnapshotQuote({
      vendorId: "hearthtable",
      vendorName: "HearthTable Kitchen",
      vendorOrigin: "https://accordmesh-catering.vercel.app",
      itemId: menu.itemId,
      itemName: menu.itemName,
      listPrice: scaledList,
      concessionTiers: menu.concessionTiers,
      coupling: menu.coupling,
      attributes: { ...menu.attributes, baseHeadcount: menu.baseHeadcount, pricePerPerson: menu.pricePerPerson, headcountScaled: true },
    });
  });

  const av = [
    makeSnapshotQuote({
      vendorId: "pulsestage",
      vendorName: "PulseStage AV",
      vendorOrigin: "https://accordmesh-av.vercel.app",
      itemId: "clarity-pro",
      itemName: "Clarity Pro + Live Captions",
      listPrice: 920,
      concessionTiers: [
        { id: "ps-wk-1", label: "Weekday Crew Slot", condition: "weekday", discountUsd: 70 },
        { id: "ps-ec-1", label: "Early Coalition Lock", condition: "early_commit", discountUsd: 50 },
      ],
      coupling: { loadInMinutes: 50, highReverbAcousticKitSurcharge: 240, highReverbSetupPenaltyMinutes: 20 },
      attributes: { liveCaptions: true, recordingIncluded: true, freeCancelDays: 10, conditionalHoldHours: 48, ecoScore: 88 },
    }),
    makeSnapshotQuote({
      vendorId: "pulsestage",
      vendorName: "PulseStage AV",
      vendorOrigin: "https://accordmesh-av.vercel.app",
      itemId: "core-pa",
      itemName: "Core PA + Wireless Mics",
      listPrice: 640,
      concessionTiers: [
        { id: "ps-wk-2", label: "Weekday Crew Slot", condition: "weekday", discountUsd: 40 },
      ],
      coupling: { loadInMinutes: 35, highReverbAcousticKitSurcharge: 240, highReverbSetupPenaltyMinutes: 20 },
      attributes: { liveCaptions: false, recordingIncluded: true, freeCancelDays: 7, conditionalHoldHours: 24, ecoScore: 82 },
    }),
    makeSnapshotQuote({
      vendorId: "pulsestage",
      vendorName: "PulseStage AV",
      vendorOrigin: "https://accordmesh-av.vercel.app",
      itemId: "broadcast-suite",
      itemName: "Broadcast Hybrid Suite",
      listPrice: 1280,
      concessionTiers: [
        { id: "ps-co-3", label: "Coalition Direct Discount", condition: "bundle_coalition", discountUsd: 80 },
      ],
      coupling: { loadInMinutes: 70, highReverbAcousticKitSurcharge: 240, highReverbSetupPenaltyMinutes: 20 },
      attributes: { liveCaptions: true, recordingIncluded: true, freeCancelDays: 14, conditionalHoldHours: 72, ecoScore: 90 },
    }),
  ];

  return { date, headcount: guests, venue, catering, av };
}

// Deterministic preview counter step for instant 0ms UI exploration before
// live cross-origin vendor desks are contacted via Consent Cards.
export function buildSnapshotCounterPreview(quotes) {
  const loft = quotes.venue.find((q) => q.itemId === "timber-loft");
  const bento = quotes.catering.find((q) => q.itemId === "essential-boxes");
  const core = quotes.av.find((q) => q.itemId === "core-pa");
  const facilityDeals = [
    {
      code: "NO_KITCHEN_HOTBOX",
      venueVendorId: "harborhall",
      venueItemId: "timber-loft",
      facilityId: "loft-prep-room",
      facilityName: "adjacent prep room",
      facilityFeeUsd: 60,
      waivedUsd: 180,
      netSavingUsd: 120,
      partnerRole: "catering",
      partnerVendorId: "hearthtable",
      offerHash: makeSnapshotCommitment("loft-prep-room-preview"),
    },
  ];
  const counters = [];
  if (loft) {
    counters.push({
      vendorId: "harborhall",
      vendorName: "HarborHall Loft",
      itemId: "timber-loft",
      itemName: loft.itemName,
      contextVenueItemId: "timber-loft",
      postedPriceUsd: 1020,
      counterPriceUsd: 950,
      concessionUsd: 70,
      floorAtLeastUsd: 900,
    });
  }
  if (bento) {
    const posted = Math.max(400, bento.listPrice - 70);
    counters.push({
      vendorId: "hearthtable",
      vendorName: "HearthTable Kitchen",
      itemId: "essential-boxes",
      itemName: bento.itemName,
      contextVenueItemId: "timber-loft",
      postedPriceUsd: posted,
      counterPriceUsd: Math.max(400, posted - 45),
      concessionUsd: 45,
      floorAtLeastUsd: Math.max(350, posted - 100),
    });
  }
  if (core) {
    counters.push({
      vendorId: "pulsestage",
      vendorName: "PulseStage AV",
      itemId: "core-pa",
      itemName: core.itemName,
      contextVenueItemId: "timber-loft",
      postedPriceUsd: 600,
      counterPriceUsd: 575,
      concessionUsd: 25,
      floorAtLeastUsd: 500,
    });
  }
  return { facilityDeals, counters };
}
