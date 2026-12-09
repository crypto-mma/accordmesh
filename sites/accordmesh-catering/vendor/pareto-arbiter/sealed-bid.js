// Zero-dependency SHA-256 sealed-bid commitments, committed quotes and posted-discount pricing.
// Works identically in browsers (WebCrypto) and Node 22+ (globalThis.crypto.subtle).

const encoder = new TextEncoder();

export function canonicalJson(value) {
  if (value === null || typeof value !== "object") {
    return JSON.stringify(value);
  }
  if (Array.isArray(value)) {
    return `[${value.map((item) => canonicalJson(item)).join(",")}]`;
  }
  const keys = Object.keys(value).sort();
  const entries = keys
    .filter((key) => value[key] !== undefined)
    .map((key) => `${JSON.stringify(key)}:${canonicalJson(value[key])}`);
  return `{${entries.join(",")}}`;
}

export async function sha256Hex(input) {
  const text = typeof input === "string" ? input : canonicalJson(input);
  const digest = await globalThis.crypto.subtle.digest("SHA-256", encoder.encode(text));
  return [...new Uint8Array(digest)]
    .map((byte) => byte.toString(16).padStart(2, "0"))
    .join("");
}

export async function computeReserveCommitment({ vendorId, itemId, reserveFloor, salt }) {
  if (!vendorId || !itemId || !Number.isFinite(reserveFloor) || !salt) {
    throw new Error("computeReserveCommitment requires vendorId, itemId, numeric reserveFloor, and salt.");
  }
  return sha256Hex({
    scheme: "accordmesh-sealed-reserve-v1",
    vendorId: String(vendorId),
    itemId: String(itemId),
    reserveFloor: Math.round(reserveFloor * 100) / 100,
    salt: String(salt),
  });
}

export async function verifyReserveCommitment({ vendorId, itemId, reserveFloor, salt, commitment }) {
  if (typeof commitment !== "string" || commitment.length !== 64) {
    return false;
  }
  const expected = await computeReserveCommitment({ vendorId, itemId, reserveFloor, salt });
  return expected === commitment;
}

export async function fingerprintQuery({ vendorId, date, headcount, tier = "standard" }) {
  return sha256Hex({
    vendorId: String(vendorId || ""),
    date: String(date || ""),
    headcount: Number(headcount || 0),
    tier: String(tier || "standard"),
  });
}

export class AntiProbingLedger {
  constructor({ maxAttemptsPerFingerprint = 1, storageKey = null } = {}) {
    this.maxAttemptsPerFingerprint = maxAttemptsPerFingerprint;
    this.storageKey = storageKey;
    this.attempts = new Map();
    this.blockedLog = [];
    this._hydrate();
  }

  _hydrate() {
    if (!this.storageKey || typeof globalThis.localStorage === "undefined") return;
    try {
      const raw = globalThis.localStorage.getItem(this.storageKey);
      if (!raw) return;
      const parsed = JSON.parse(raw);
      if (parsed && typeof parsed === "object") {
        for (const [k, v] of Object.entries(parsed)) {
          if (Number.isInteger(v) && v >= 0) this.attempts.set(k, v);
        }
      }
    } catch {
      // Ignore storage access restrictions in sandboxed environments.
    }
  }

  _persist() {
    if (!this.storageKey || typeof globalThis.localStorage === "undefined") return;
    try {
      globalThis.localStorage.setItem(this.storageKey, JSON.stringify(Object.fromEntries(this.attempts)));
    } catch {
      // Ignore storage access restrictions.
    }
  }

  recordAttempt({ sessionId, queryFingerprint, proposedPrice = null, timestamp = new Date().toISOString() }) {
    this._hydrate();
    const key = `${String(sessionId || "default")}::${String(queryFingerprint || "")}`;
    const count = (this.attempts.get(key) || 0) + 1;
    this.attempts.set(key, count);
    this._persist();
    if (count > this.maxAttemptsPerFingerprint) {
      const event = {
        blocked: true,
        sessionId: String(sessionId || "default"),
        queryFingerprint: String(queryFingerprint || ""),
        attempt: count,
        proposedPrice,
        timestamp,
        reason: `Anti-probing lock triggered on attempt #${count} for the same query fingerprint; vendor reserve floor remains sealed.`,
      };
      this.blockedLog.push(event);
      return { ok: false, ...event };
    }
    return {
      ok: true,
      blocked: false,
      attempt: count,
      remainingAttempts: Math.max(0, this.maxAttemptsPerFingerprint - count),
    };
  }

  hasFingerprint(sessionId, queryFingerprint) {
    this._hydrate();
    const key = `${String(sessionId || "default")}::${String(queryFingerprint || "")}`;
    return (this.attempts.get(key) || 0) >= this.maxAttemptsPerFingerprint;
  }

  resetSession(sessionId) {
    this._hydrate();
    const prefix = `${String(sessionId || "default")}::`;
    for (const key of this.attempts.keys()) {
      if (key.startsWith(prefix)) {
        this.attempts.delete(key);
      }
    }
    this._persist();
  }
}

// Vendor-side helper for code that holds the floor (a build step or a server).
// The floor and salt stay with the caller; only the commitment and the concession cap leave.
export async function commitReserveTerms({ vendorId, itemId, listPrice, reserveFloor, salt, concessionTiers = [], seedLow = null, seedUp = null }) {
  if (!Number.isFinite(listPrice) || !Number.isFinite(reserveFloor) || reserveFloor > listPrice) {
    throw new Error("Invalid sealed quote pricing: reserveFloor must be <= listPrice.");
  }
  const reserveCommitment = await computeReserveCommitment({ vendorId, itemId, reserveFloor, salt });
  const maxPublicDiscount = concessionTiers.reduce((sum, t) => sum + Math.max(0, Math.round(Number(t.discountUsd || 0))), 0);
  const maxConcessionUsd = Math.min(maxPublicDiscount, Math.max(0, Math.round(listPrice - reserveFloor)));
  if (seedLow && seedUp) {
    const floorChain = await commitFloorChains({ vendorId, itemId, reserveFloor, cap: Math.round(listPrice), seedLow, seedUp });
    return { reserveCommitment, maxConcessionUsd, floorChain };
  }
  return { reserveCommitment, maxConcessionUsd };
}

// Builds a quote from terms committed elsewhere. Code that runs in a public page
// (and so cannot keep a secret) uses this: it never sees the floor or the salt.
export function createCommittedQuote({
  vendorId,
  vendorName,
  vendorOrigin,
  itemId,
  itemName,
  listPrice,
  reserveCommitment,
  maxConcessionUsd,
  floorChain = null,
  concessionTiers = [],
  coupling = {},
  attributes = {},
  queryFingerprint = "",
}) {
  if (!Number.isFinite(listPrice) || typeof reserveCommitment !== "string" || reserveCommitment.length !== 64) {
    throw new Error("createCommittedQuote requires a numeric listPrice and a 64-char reserveCommitment.");
  }
  const normalizedTiers = concessionTiers.map((tier) => ({
    id: String(tier.id),
    label: String(tier.label),
    condition: String(tier.condition),
    discountUsd: Math.max(0, Math.round(Number(tier.discountUsd || 0))),
  }));
  return {
    scheme: "accordmesh-sealed-quote-v1",
    vendorId,
    vendorName,
    vendorOrigin,
    itemId,
    itemName,
    listPrice: Math.round(listPrice),
    reserveFloorHash: reserveCommitment,
    maxConcessionUsd: Math.max(0, Math.round(Number(maxConcessionUsd || 0))),
    ...(floorChain ? { floorChain: { ...floorChain } } : {}),
    concessionTiers: normalizedTiers,
    coupling: { ...coupling },
    attributes: { ...attributes },
    queryFingerprint,
    issuedAt: new Date().toISOString(),
  };
}

// Convenience for code that holds the floor itself (tests, servers).
export async function createSealedQuote({ reserveFloor, salt, seedLow = null, seedUp = null, ...quote }) {
  const terms = await commitReserveTerms({
    vendorId: quote.vendorId,
    itemId: quote.itemId,
    listPrice: quote.listPrice,
    reserveFloor,
    salt,
    seedLow,
    seedUp,
    concessionTiers: quote.concessionTiers,
  });
  return createCommittedQuote({ ...quote, ...terms });
}

export function applyConcessionTerms(quote, terms = {}) {
  const matched = [];
  let rawDiscount = 0;
  for (const tier of quote.concessionTiers || []) {
    const applies =
      (tier.condition === "weekday" && terms.isWeekday === true) ||
      (tier.condition === "early_commit" && terms.earlyCommit === true) ||
      (tier.condition === "bundle_coalition" && terms.coalitionBundle === true) ||
      (tier.condition === "eco_opt_in" && terms.ecoOptIn === true);
    if (applies) {
      matched.push(tier);
      rawDiscount += tier.discountUsd;
    }
  }
  const cappedDiscount = Math.min(rawDiscount, Number(quote.maxConcessionUsd || 0));
  const negotiatedPrice = Math.max(0, Math.round(quote.listPrice - cappedDiscount));
  return {
    listPrice: quote.listPrice,
    appliedTiers: matched,
    discountUsd: cappedDiscount,
    negotiatedPrice,
    vendorSurplusRatio: surplusRatioAt(quote, negotiatedPrice),
  };
}

// The buyer cannot see a floor, so it estimates each vendor's share of the deal from the
// public discount cap. A lower price (for example after a counter-offer) gives a lower share.
export function surplusRatioAt(quote, price) {
  const floorEstimate = Math.max(0, Math.round(quote.listPrice - Number(quote.maxConcessionUsd || 0)));
  const marginRange = Math.max(1, quote.listPrice - floorEstimate);
  const ratio = Math.max(0.05, Math.min(1, (price - floorEstimate + marginRange * 0.15) / (marginRange * 1.15)));
  return Math.round(ratio * 10000) / 10000;
}

// ---------- Floor range proofs (hash chains) ----------
// A vendor proves "my floor is at least L" or "at most P" without revealing it.
// low = H^floor(startLow): showing w = H^(floor-L)(startLow) proves floor >= L, because
//   H^L(w) = low and nobody can hash backwards.
// up  = H^(cap-floor)(startUp): showing w = H^((cap-floor)-(cap-P))(startUp) proves floor <= P.
// Only the bound is learned; w looks random.

function hexToBytes(hex) {
  return new Uint8Array(String(hex).match(/../g).map((h) => parseInt(h, 16)));
}

function bytesToHex(bytes) {
  return [...bytes].map((b) => b.toString(16).padStart(2, "0")).join("");
}

export async function hashChain(startHex, steps) {
  if (!Number.isInteger(steps) || steps < 0 || steps > 100000) throw new Error("hashChain steps out of range.");
  let bytes = hexToBytes(startHex);
  for (let i = 0; i < steps; i += 1) {
    bytes = new Uint8Array(await globalThis.crypto.subtle.digest("SHA-256", bytes));
  }
  return bytesToHex(bytes);
}

async function chainStart({ vendorId, itemId, side, seed }) {
  return sha256Hex({ scheme: "accordmesh-floor-chain-v1", vendorId: String(vendorId), itemId: String(itemId), side, seed: String(seed) });
}

// Build-time / server only: needs the floor and both seeds.
export async function commitFloorChains({ vendorId, itemId, reserveFloor, cap, seedLow, seedUp }) {
  const floor = Math.round(reserveFloor);
  if (!Number.isInteger(cap) || floor < 0 || floor > cap || !seedLow || !seedUp) {
    throw new Error("commitFloorChains requires 0 <= floor <= cap and two seeds.");
  }
  return {
    scheme: "accordmesh-floor-chain-v1",
    cap,
    low: await hashChain(await chainStart({ vendorId, itemId, side: "low", seed: seedLow }), floor),
    up: await hashChain(await chainStart({ vendorId, itemId, side: "up", seed: seedUp }), cap - floor),
  };
}

export async function proveFloorAtLeast({ vendorId, itemId, reserveFloor, seedLow, bound }) {
  const floor = Math.round(reserveFloor);
  if (!Number.isInteger(bound) || bound < 0 || bound > floor) throw new Error("Cannot prove a bound above the floor.");
  return hashChain(await chainStart({ vendorId, itemId, side: "low", seed: seedLow }), floor - bound);
}

export async function proveFloorAtMost({ vendorId, itemId, reserveFloor, cap, seedUp, bound }) {
  const floor = Math.round(reserveFloor);
  if (!Number.isInteger(bound) || bound < floor) throw new Error("Cannot prove a bound below the floor.");
  const t = Math.max(0, cap - bound);
  return hashChain(await chainStart({ vendorId, itemId, side: "up", seed: seedUp }), (cap - floor) - t);
}

// Buyer side: chain is the public floorChain that came with the quote.
export async function verifyFloorAtLeast(chain, bound, witness) {
  if (!chain?.low || !Number.isInteger(bound) || bound < 0 || bound > chain.cap || typeof witness !== "string" || witness.length !== 64) return false;
  return (await hashChain(witness, bound)) === chain.low;
}

export async function verifyFloorAtMost(chain, bound, witness) {
  if (!chain?.up || !Number.isInteger(bound) || bound < 0 || typeof witness !== "string" || witness.length !== 64) return false;
  return (await hashChain(witness, Math.max(0, chain.cap - bound))) === chain.up;
}
