// PulseStage AV business rules, rig catalog, SHA-256 sealed quotes, anti-probing ledger, and conditional holds.
import {
  AntiProbingLedger,
  createSealedQuote,
  fingerprintQuery,
} from "../vendor/pareto-arbiter/index.js";

export const VENDOR_META = Object.freeze({
  vendorId: "pulsestage",
  vendorName: "PulseStage AV",
  vendorOrigin: "https://accordmesh-av.vercel.app",
  category: "av",
  tagline: "Independent Live Production & Accessibility AV Crew — Direct Booking, 0% Agency Markup",
  address: "215 Soundstage Row, Media Park",
  contactEmail: "booking@pulsestage.example",
  websiteUrl: "https://accordmesh-av.vercel.app/",
});

const RIG_SECRETS = new Map([
  ["clarity-pro", { reserveFloor: 760, salt: "ps-clarity-2027-sealed-k21" }],
  ["core-pa", { reserveFloor: 520, salt: "ps-core-2027-sealed-m55" }],
  ["broadcast-suite", { reserveFloor: 1080, salt: "ps-broadcast-2027-sealed-p89" }],
]);

export const RIG_CATALOG = Object.freeze([
  {
    itemId: "clarity-pro",
    itemName: "Clarity Pro + Live Captions",
    listPrice: 920,
    summary: "Dual wireless presenter mics, 4K slide switcher, live accessibility captions display, and multi-track recording.",
    concessionTiers: [
      { id: "ps-wk-1", label: "Weekday Crew Slot", condition: "weekday", discountUsd: 70 },
      { id: "ps-ec-1", label: "Early Coalition Lock", condition: "early_commit", discountUsd: 50 },
    ],
    coupling: {
      loadInMinutes: 50,
      highReverbAcousticKitSurcharge: 240,
      highReverbSetupPenaltyMinutes: 20,
    },
    attributes: {
      liveCaptions: true,
      recordingIncluded: true,
      freeCancelDays: 10,
      conditionalHoldHours: 48,
      ecoScore: 88,
    },
  },
  {
    itemId: "core-pa",
    itemName: "Core PA + Wireless Mics",
    listPrice: 640,
    summary: "Compact low-power PA, 2 handheld wireless microphones, projector bridge, and audio recording (no live captions).",
    concessionTiers: [
      { id: "ps-wk-2", label: "Weekday Crew Slot", condition: "weekday", discountUsd: 40 },
    ],
    coupling: {
      loadInMinutes: 35,
      highReverbAcousticKitSurcharge: 240,
      highReverbSetupPenaltyMinutes: 20,
    },
    attributes: {
      liveCaptions: false,
      recordingIncluded: true,
      freeCancelDays: 7,
      conditionalHoldHours: 24,
      ecoScore: 82,
    },
  },
  {
    itemId: "broadcast-suite",
    itemName: "Broadcast Hybrid Suite",
    listPrice: 1280,
    summary: "Two-camera livestream desk, real-time bilingual captions, Q&A audience catchboxes, and 14-day flexible cancel.",
    concessionTiers: [
      { id: "ps-co-3", label: "Coalition Direct Discount", condition: "bundle_coalition", discountUsd: 80 },
    ],
    coupling: {
      loadInMinutes: 70,
      highReverbAcousticKitSurcharge: 240,
      highReverbSetupPenaltyMinutes: 20,
    },
    attributes: {
      liveCaptions: true,
      recordingIncluded: true,
      freeCancelDays: 14,
      conditionalHoldHours: 72,
      ecoScore: 90,
    },
  },
]);

export class AvStore {
  constructor() {
    this.stateVersion = 1;
    this.holds = [];
    this.probingLedger = new AntiProbingLedger({ maxAttemptsPerFingerprint: 2, storageKey: "accordmesh_av_probe_ledger_v1" });
  }

  static itemIds() {
    return RIG_CATALOG.map((rig) => rig.itemId);
  }

  getCatalogAndRules() {
    return {
      vendor: VENDOR_META,
      stateVersion: this.stateVersion,
      packages: RIG_CATALOG.map((rig) => ({ ...rig })),
      couplingNotes: [
        "If the selected venue has high acoustic reverb, PulseStage AV adds a +$240 directional mic & acoustic dampening pack (+20m load-in).",
        "Clarity Pro and Broadcast Hybrid Suite include real-time accessibility captions and full recording.",
        "All conditional crew holds require zero upfront payment.",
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
    if (!Number.isInteger(guests) || guests < 5 || guests > 250) {
      return { ok: false, reason: "Headcount must be an integer between 5 and 250.", field: "headcount" };
    }

    const fp = await fingerprintQuery({ vendorId: VENDOR_META.vendorId, date, headcount: guests, tier: itemId || "all" });
    const probeCheck = this.probingLedger.recordAttempt({ sessionId, queryFingerprint: fp });
    if (!probeCheck.ok) {
      return { ok: false, blocked: true, reason: probeCheck.reason, field: "sessionId" };
    }

    const targets = itemId ? RIG_CATALOG.filter((r) => r.itemId === itemId) : RIG_CATALOG;
    if (!targets.length) {
      return { ok: false, reason: `Unknown AV package id "${itemId}".`, field: "itemId" };
    }

    const quotes = [];
    for (const rig of targets) {
      const secret = RIG_SECRETS.get(rig.itemId);
      const quote = await createSealedQuote({
        vendorId: VENDOR_META.vendorId,
        vendorName: VENDOR_META.vendorName,
        vendorOrigin: VENDOR_META.vendorOrigin,
        itemId: rig.itemId,
        itemName: rig.itemName,
        listPrice: rig.listPrice,
        reserveFloor: secret.reserveFloor,
        salt: secret.salt,
        concessionTiers: rig.concessionTiers,
        coupling: rig.coupling,
        attributes: rig.attributes,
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
      probeAttempt: probeCheck.attempt,
    };
  }

  checkHold(args = {}) {
    const rig = RIG_CATALOG.find((r) => r.itemId === args.itemId);
    if (!rig) return { ok: false, reason: `Unknown AV package id "${args.itemId}".`, field: "itemId" };
    if (!/^\d{4}-\d{2}-\d{2}$/.test(String(args.date || ""))) {
      return { ok: false, reason: "Provide a valid YYYY-MM-DD event date.", field: "date" };
    }
    const guests = Number(args.headcount);
    if (!Number.isInteger(guests) || guests < 5 || guests > 250) {
      return { ok: false, reason: "Headcount must be between 5 and 250.", field: "headcount" };
    }
    if (args.expectedVersion !== undefined && Number(args.expectedVersion) !== this.stateVersion) {
      return { ok: false, reason: `State version changed (expected ${args.expectedVersion}, current ${this.stateVersion}). Read state again.`, field: "expectedVersion" };
    }
    return {
      ok: true,
      rig,
      summaryLines: [
        `Package: ${rig.itemName} (${VENDOR_META.vendorName})`,
        `Date: ${args.date} · Guests: ${guests}`,
        `Accessibility: Live Captions ${rig.attributes.liveCaptions ? "Included" : "Not Included"} · Recording ${rig.attributes.recordingIncluded ? "Included" : "No"}`,
        `Terms: ${rig.attributes.conditionalHoldHours}-hour free crew hold · Free cancel up to ${rig.attributes.freeCancelDays} days prior`,
      ],
    };
  }

  detailErrors(request, details) {
    const errors = {};
    const check = this.checkHold(request);
    if (!check.ok) errors.request = check.reason;
    if (!String(details?.name || "").trim()) errors.name = "Enter your full name for the AV crew hold.";
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(String(details?.email || "").trim())) {
      errors.email = "Enter a valid email so PulseStage AV can send tech-rider notes.";
    }
    return errors;
  }

  placeHold(request, details = {}) {
    const check = this.checkHold(request);
    if (!check.ok) return check;
    this.stateVersion += 1;
    const ref = `PS-${String(request.date).replace(/-/g, "").slice(2)}-${String(3000 + this.holds.length * 163).slice(-4)}`;
    const record = {
      ok: true,
      holdReference: ref,
      vendorId: VENDOR_META.vendorId,
      vendorName: VENDOR_META.vendorName,
      itemId: check.rig.itemId,
      itemName: check.rig.itemName,
      date: request.date,
      headcount: Number(request.headcount),
      holdExpiresHours: check.rig.attributes.conditionalHoldHours,
      freeCancelDays: check.rig.attributes.freeCancelDays,
      stateVersion: this.stateVersion,
      createdAt: new Date().toISOString(),
    };
    this.holds.push({ ...record, hasPrivateContact: Boolean(details?.email) });
    return record;
  }
}
