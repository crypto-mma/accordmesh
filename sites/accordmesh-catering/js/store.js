// HearthTable Kitchen business rules, menu catalog, SHA-256 committed quotes (floors sealed at build time; same question, same answer), and conditional holds.
import {
  createCommittedQuote,
  fingerprintQuery,
} from "../vendor/pareto-arbiter/index.js";
import { SEALED_TERMS } from "./sealed-terms.js";

export const VENDOR_META = Object.freeze({
  vendorId: "hearthtable",
  vendorName: "HearthTable Kitchen",
  vendorOrigin: "https://accordmesh-catering.vercel.app",
  category: "catering",
  tagline: "Independent Local Farm-to-Table Catering — Direct Booking, 0% Platform Fee",
  address: "88 Cedar Market Ln, Culinary Quarter",
  contactEmail: "orders@hearthtable.example",
  websiteUrl: "https://accordmesh-catering.vercel.app/",
});

export const MENU_CATALOG = Object.freeze([
  {
    itemId: "harvest-bistro",
    itemName: "Harvest Bistro Buffet",
    listPrice: 1380,
    summary: "Locally sourced warm grain bowls, roasted seasonal mains, certified halal proteins, and nut-free allergen stations.",
    concessionTiers: [
      { id: "ht-wk-1", label: "Weekday Prep Efficiency", condition: "weekday", discountUsd: 90 },
      { id: "ht-co-1", label: "Coalition Direct Discount", condition: "bundle_coalition", discountUsd: 60 },
    ],
    coupling: {
      loadInMinutes: 45,
      noKitchenHotboxSurcharge: 180,
      noKitchenSetupPenaltyMinutes: 30,
    },
    attributes: {
      baseHeadcount: 40,
      pricePerPerson: 34,
      dietaryOptions: ["vegan", "halal", "gluten-free", "nut-free"],
      dietaryQualityScore: 0.96,
      freeCancelDays: 10,
      conditionalHoldHours: 48,
      ecoScore: 94,
    },
  },
  {
    itemId: "essential-boxes",
    itemName: "Essential Bento Boxes",
    listPrice: 1060,
    summary: "Compostable individual workshop lunch boxes with dedicated vegan and halal labels for fast service.",
    concessionTiers: [
      { id: "ht-wk-2", label: "Weekday Prep Efficiency", condition: "weekday", discountUsd: 70 },
    ],
    coupling: {
      loadInMinutes: 30,
      noKitchenHotboxSurcharge: 180,
      noKitchenSetupPenaltyMinutes: 30,
    },
    attributes: {
      baseHeadcount: 40,
      pricePerPerson: 26,
      dietaryOptions: ["vegan", "halal"],
      dietaryQualityScore: 0.82,
      freeCancelDays: 5,
      conditionalHoldHours: 24,
      ecoScore: 76,
    },
  },
  {
    itemId: "chef-tasting",
    itemName: "Seasonal Chef Table",
    listPrice: 1890,
    summary: "Zero-waste plated tasting service with 100% regional organic farms, full allergen isolation, and 14-day flexibility.",
    concessionTiers: [
      { id: "ht-co-3", label: "Coalition Direct Discount", condition: "bundle_coalition", discountUsd: 100 },
    ],
    coupling: {
      loadInMinutes: 60,
      noKitchenHotboxSurcharge: 180,
      noKitchenSetupPenaltyMinutes: 30,
    },
    attributes: {
      baseHeadcount: 40,
      pricePerPerson: 47,
      dietaryOptions: ["vegan", "halal", "gluten-free", "nut-free"],
      dietaryQualityScore: 0.99,
      freeCancelDays: 14,
      conditionalHoldHours: 72,
      ecoScore: 98,
    },
  },
]);

export class CateringStore {
  constructor() {
    this.stateVersion = 1;
    this.holds = [];
  }

  static itemIds() {
    return MENU_CATALOG.map((menu) => menu.itemId);
  }

  getCatalogAndRules() {
    return {
      vendor: VENDOR_META,
      stateVersion: this.stateVersion,
      menus: MENU_CATALOG.map((menu) => ({ ...menu })),
      couplingNotes: [
        "If the selected venue lacks a commercial kitchen, HearthTable adds a +$180 insulated hotbox rig and +30m load-in.",
        "Harvest Bistro Buffet and Seasonal Chef Table support vegan, halal, gluten-free, and nut-free stations.",
        "All conditional holds require zero upfront payment.",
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
    if (!Number.isInteger(guests) || guests < 10 || guests > 150) {
      return { ok: false, reason: "Headcount must be an integer between 10 and 150.", field: "headcount" };
    }

    const fp = await fingerprintQuery({ vendorId: VENDOR_META.vendorId, date, headcount: guests, tier: itemId || "all" });

    const targets = itemId ? MENU_CATALOG.filter((m) => m.itemId === itemId) : MENU_CATALOG;
    if (!targets.length) {
      return { ok: false, reason: `Unknown menu id "${itemId}".`, field: "itemId" };
    }

    const quotes = [];
    for (const menu of targets) {
      const sealed = SEALED_TERMS[menu.itemId];
      const scaleDelta = Math.round((guests - menu.attributes.baseHeadcount) * menu.attributes.pricePerPerson);
      const scaledList = Math.max(400, menu.listPrice + scaleDelta);
      const quote = createCommittedQuote({
        vendorId: VENDOR_META.vendorId,
        vendorName: VENDOR_META.vendorName,
        vendorOrigin: VENDOR_META.vendorOrigin,
        itemId: menu.itemId,
        itemName: menu.itemName,
        listPrice: scaledList,
        reserveCommitment: sealed.reserveCommitment,
        maxConcessionUsd: sealed.maxConcessionUsd,
        floorChain: sealed.floorChain,
        concessionTiers: menu.concessionTiers,
        coupling: menu.coupling,
        attributes: { ...menu.attributes, headcountScaled: true },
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
    const menu = MENU_CATALOG.find((m) => m.itemId === args.itemId);
    if (!menu) {
      return { ok: false, reason: `Unknown menu id "${args.itemId}".`, field: "itemId" };
    }
    if (!/^\d{4}-\d{2}-\d{2}$/.test(String(args.date || ""))) {
      return { ok: false, reason: "Provide a valid YYYY-MM-DD event date.", field: "date" };
    }
    const guests = Number(args.headcount);
    if (!Number.isInteger(guests) || guests < 10 || guests > 150) {
      return { ok: false, reason: "Catering headcount must be between 10 and 150.", field: "headcount" };
    }
    if (args.expectedVersion !== undefined && Number(args.expectedVersion) !== this.stateVersion) {
      return { ok: false, reason: `State version changed (expected ${args.expectedVersion}, current ${this.stateVersion}). Read state again.`, field: "expectedVersion" };
    }
    return {
      ok: true,
      menu,
      summaryLines: [
        `Menu: ${menu.itemName} (${VENDOR_META.vendorName})`,
        `Date: ${args.date} · Guests: ${guests}`,
        `Dietary Coverage: ${menu.attributes.dietaryOptions.join(", ")}`,
        `Terms: ${menu.attributes.conditionalHoldHours}-hour free conditional hold · Free-cancellation window: ${menu.attributes.freeCancelDays} days (longer is more flexible) `,
      ],
    };
  }

  detailErrors(request, details) {
    const errors = {};
    const check = this.checkHold(request);
    if (!check.ok) errors.request = check.reason;
    if (!String(details?.name || "").trim()) errors.name = "Enter your full name for the kitchen hold.";
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(String(details?.email || "").trim())) {
      errors.email = "Enter a valid email so HearthTable Kitchen can confirm dietary prep.";
    }
    return errors;
  }

  placeHold(request, details = {}) {
    const check = this.checkHold(request);
    if (!check.ok) return check;
    this.stateVersion += 1;
    const ref = `HT-${String(request.date).replace(/-/g, "").slice(2)}-${String(2000 + this.holds.length * 149).slice(-4)}`;
    const record = {
      ok: true,
      holdReference: ref,
      vendorId: VENDOR_META.vendorId,
      vendorName: VENDOR_META.vendorName,
      itemId: check.menu.itemId,
      itemName: check.menu.itemName,
      date: request.date,
      headcount: Number(request.headcount),
      holdExpiresHours: check.menu.attributes.conditionalHoldHours,
      freeCancelDays: check.menu.attributes.freeCancelDays,
      stateVersion: this.stateVersion,
      createdAt: new Date().toISOString(),
    };
    this.holds.push({ ...record, hasPrivateContact: Boolean(details?.email) });
    return record;
  }
}
