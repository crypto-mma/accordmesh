// HarborHall Loft business rules, room catalog, SHA-256 committed quotes (floors sealed at build time; same question, same answer), and conditional holds.
import {
  createCommittedQuote,
  fingerprintQuery,
} from "../vendor/pareto-arbiter/index.js";
import { SEALED_TERMS } from "./sealed-terms.js";

export const VENDOR_META = Object.freeze({
  vendorId: "harborhall",
  vendorName: "HarborHall Loft",
  vendorOrigin: "https://accordmesh-venue.vercel.app",
  category: "venue",
  tagline: "Independent Waterfront Event Spaces (Direct Booking, 0% Aggregator Markup)",
  address: "410 Pier Way, Waterfront District",
  contactEmail: "desk@harborhall.example",
  websiteUrl: "https://accordmesh-venue.vercel.app/",
});

export const ROOM_CATALOG = Object.freeze([
  {
    itemId: "atrium-main",
    itemName: "Atrium Main Hall",
    listPrice: 1420,
    summary: "Bright glass-roofed hall with full commercial catering kitchen and acoustically treated oak baffles.",
    concessionTiers: [
      { id: "hh-wk-1", label: "Weekday Workshop", condition: "weekday", discountUsd: 120 },
      { id: "hh-ec-1", label: "Early Coalition Lock", condition: "early_commit", discountUsd: 80 },
    ],
    coupling: {
      hasCommercialKitchen: true,
      acousticTreatmentNeeded: false,
      maxLoadInWindowMinutes: 120,
    },
    attributes: {
      maxCapacity: 80,
      wheelchairAccessible: true,
      freeCancelDays: 7,
      conditionalHoldHours: 48,
      ecoScore: 86,
      transitMinutes: 4,
    },
  },
  {
    itemId: "timber-loft",
    itemName: "Timber Loft",
    listPrice: 1180,
    summary: "Budget-friendly historic brick & exposed-beam loft. No commercial kitchen and high natural reverb.",
    concessionTiers: [
      { id: "hh-wk-2", label: "Weekday Workshop", condition: "weekday", discountUsd: 100 },
      { id: "hh-ec-2", label: "Early Coalition Lock", condition: "early_commit", discountUsd: 60 },
    ],
    coupling: {
      hasCommercialKitchen: false,
      acousticTreatmentNeeded: true,
      maxLoadInWindowMinutes: 110,
    },
    attributes: {
      maxCapacity: 60,
      wheelchairAccessible: true,
      freeCancelDays: 3,
      conditionalHoldHours: 24,
      ecoScore: 74,
      transitMinutes: 6,
    },
  },
  {
    itemId: "courtyard-studio",
    itemName: "Courtyard Studio",
    listPrice: 1680,
    summary: "Step-free sunlit studio with prep kitchen, solar-backed power, and 14-day flexible cancellation.",
    concessionTiers: [
      { id: "hh-wk-3", label: "Weekday Workshop", condition: "weekday", discountUsd: 110 },
      { id: "hh-eco-3", label: "Zero-Waste Pledge", condition: "eco_opt_in", discountUsd: 50 },
    ],
    coupling: {
      hasCommercialKitchen: true,
      acousticTreatmentNeeded: false,
      maxLoadInWindowMinutes: 120,
    },
    attributes: {
      maxCapacity: 55,
      wheelchairAccessible: true,
      freeCancelDays: 14,
      conditionalHoldHours: 72,
      ecoScore: 95,
      transitMinutes: 3,
    },
  },
]);

export class VenueStore {
  constructor() {
    this.stateVersion = 1;
    this.holds = [];
  }

  static itemIds() {
    return ROOM_CATALOG.map((room) => room.itemId);
  }

  getCatalogAndRules() {
    return {
      vendor: VENDOR_META,
      stateVersion: this.stateVersion,
      rooms: ROOM_CATALOG.map((room) => ({ ...room })),
      couplingNotes: [
        "Timber Loft has no commercial kitchen (external caterers must bring hotbox gear).",
        "Timber Loft has exposed brick/beam reverb (AV crews should add directional/acoustic pack).",
        "All 3 spaces are wheelchair-accessible and support conditional holds with zero upfront card charge.",
      ],
      holdsCount: this.holds.length,
      latestHold: this.holds[this.holds.length - 1] || null,
    };
  }

  async issueSealedQuotes({ date = "2027-01-21", headcount = 40, itemId = null, sessionId = "default" } = {}) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(String(date))) {
      return { ok: false, reason: "Provide a valid YYYY-MM-DD event date.", field: "date" };
    }
    const guests = Number(headcount);
    if (!Number.isInteger(guests) || guests < 5 || guests > 120) {
      return { ok: false, reason: "Headcount must be an integer between 5 and 120.", field: "headcount" };
    }

    const fp = await fingerprintQuery({ vendorId: VENDOR_META.vendorId, date, headcount: guests, tier: itemId || "all" });

    const targets = itemId ? ROOM_CATALOG.filter((r) => r.itemId === itemId) : ROOM_CATALOG;
    if (!targets.length) {
      return { ok: false, reason: `Unknown room id "${itemId}".`, field: "itemId" };
    }

    const quotes = [];
    for (const room of targets) {
      const sealed = SEALED_TERMS[room.itemId];
      const quote = createCommittedQuote({
        vendorId: VENDOR_META.vendorId,
        vendorName: VENDOR_META.vendorName,
        vendorOrigin: VENDOR_META.vendorOrigin,
        itemId: room.itemId,
        itemName: room.itemName,
        listPrice: room.listPrice,
        reserveCommitment: sealed.reserveCommitment,
        maxConcessionUsd: sealed.maxConcessionUsd,
        floorChain: sealed.floorChain,
        concessionTiers: room.concessionTiers,
        coupling: room.coupling,
        attributes: room.attributes,
        queryFingerprint: fp,
      });
      quotes.push(quote);
    }

    return {
      ok: true,
      vendor: VENDOR_META,
      date,
      headcount: guests,
      quotes,
    };
  }

  checkHold(args = {}) {
    const room = ROOM_CATALOG.find((r) => r.itemId === args.itemId);
    if (!room) {
      return { ok: false, reason: `Unknown room id "${args.itemId}".`, field: "itemId" };
    }
    if (!/^\d{4}-\d{2}-\d{2}$/.test(String(args.date || ""))) {
      return { ok: false, reason: "Provide a valid YYYY-MM-DD event date.", field: "date" };
    }
    const guests = Number(args.headcount);
    if (!Number.isInteger(guests) || guests < 5 || guests > room.attributes.maxCapacity) {
      return { ok: false, reason: `${room.itemName} fits 5 to ${room.attributes.maxCapacity} guests.`, field: "headcount" };
    }
    if (args.expectedVersion !== undefined && Number(args.expectedVersion) !== this.stateVersion) {
      return { ok: false, reason: `State version changed (expected ${args.expectedVersion}, current ${this.stateVersion}). Read state again.`, field: "expectedVersion" };
    }
    return {
      ok: true,
      room,
      summaryLines: [
        `Space: ${room.itemName} (${VENDOR_META.vendorName})`,
        `Date: ${args.date} · Guests: ${guests}`,
        `List rate: $${room.listPrice.toLocaleString()} (your agreed price, after date discounts and any counter-offer, is below)`,
        `Terms: ${room.attributes.conditionalHoldHours}-hour free conditional hold · Free-cancellation window: ${room.attributes.freeCancelDays} days (longer is more flexible) `,
      ],
    };
  }

  detailErrors(request, details) {
    const errors = {};
    const check = this.checkHold(request);
    if (!check.ok) {
      errors.request = check.reason;
    }
    if (!String(details?.name || "").trim()) {
      errors.name = "Enter your full name for the venue hold.";
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(String(details?.email || "").trim())) {
      errors.email = "Enter a valid email so HarborHall can send hold confirmation.";
    }
    return errors;
  }

  placeHold(request, details = {}) {
    const check = this.checkHold(request);
    if (!check.ok) {
      return check;
    }
    this.stateVersion += 1;
    const ref = `HH-${String(request.date).replace(/-/g, "").slice(2)}-${String(1000 + this.holds.length * 137).slice(-4)}`;
    const record = {
      ok: true,
      holdReference: ref,
      vendorId: VENDOR_META.vendorId,
      vendorName: VENDOR_META.vendorName,
      itemId: check.room.itemId,
      itemName: check.room.itemName,
      date: request.date,
      headcount: Number(request.headcount),
      holdExpiresHours: check.room.attributes.conditionalHoldHours,
      freeCancelDays: check.room.attributes.freeCancelDays,
      stateVersion: this.stateVersion,
      createdAt: new Date().toISOString(),
    };
    this.holds.push({ ...record, hasPrivateContact: Boolean(details?.email) });
    return record;
  }
}
