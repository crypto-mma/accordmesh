// WebCrypto ECDSA P-256 + SHA-256 hash-chained negotiation receipt & 1-byte tamper verifier.

import { canonicalJson, sha256Hex } from "./sealed-bid.js";

const encoder = new TextEncoder();

function bytesToBase64(bytes) {
  if (typeof Buffer !== "undefined") {
    return Buffer.from(bytes).toString("base64");
  }
  let binary = "";
  for (let i = 0; i < bytes.length; i += 1) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary);
}

function base64ToBytes(base64) {
  if (typeof Buffer !== "undefined") {
    return new Uint8Array(Buffer.from(base64, "base64"));
  }
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

export async function generateSigningKeyPair() {
  const keyPair = await globalThis.crypto.subtle.generateKey(
    { name: "ECDSA", namedCurve: "P-256" },
    true,
    ["sign", "verify"],
  );
  const publicKeyJwk = await globalThis.crypto.subtle.exportKey("jwk", keyPair.publicKey);
  return {
    privateKey: keyPair.privateKey,
    publicKey: keyPair.publicKey,
    publicKeyJwk,
  };
}

export function createReceiptChain({ sessionId, protocolVersion = "accordmesh-receipt/v1" } = {}) {
  return {
    protocolVersion,
    sessionId: sessionId || `am_${Date.now().toString(36)}`,
    genesisHash: "0".repeat(64),
    chainHead: "0".repeat(64),
    events: [],
  };
}

export async function appendReceiptEvent(chain, { type, origin, summary, payload = {}, timestamp = new Date().toISOString() }) {
  const prevHash = chain.chainHead;
  const payloadHash = await sha256Hex(payload);
  const index = chain.events.length;
  const eventBody = {
    index,
    type: String(type),
    origin: String(origin || "local"),
    summary: String(summary || ""),
    payloadHash,
    timestamp,
    prevHash,
  };
  const eventHash = await sha256Hex(eventBody);
  const record = { ...eventBody, eventHash };
  chain.events.push(record);
  chain.chainHead = eventHash;
  return record;
}

export async function signCoalitionReceipt(chain, keyPair, {
  bundleSummary,
  holdReferences = [],
  nandaFactsDigests = {},
  egressLeakedBytes = 0,
  signedAt = new Date().toISOString(),
}) {
  const unsigned = {
    protocolVersion: chain.protocolVersion,
    sessionId: chain.sessionId,
    signedAt,
    chainHead: chain.chainHead,
    eventCount: chain.events.length,
    egressLeakedBytes,
    bundleSummary,
    holdReferences,
    nandaFactsDigests,
    events: chain.events,
  };
  const rootDigest = await sha256Hex(unsigned);
  const signatureBuffer = await globalThis.crypto.subtle.sign(
    { name: "ECDSA", hash: "SHA-256" },
    keyPair.privateKey,
    encoder.encode(canonicalJson({ rootDigest, chainHead: chain.chainHead })),
  );
  const publicKeyJwk = keyPair.publicKeyJwk || await globalThis.crypto.subtle.exportKey("jwk", keyPair.publicKey);

  return {
    ...unsigned,
    rootDigest,
    signatureAlgorithm: "ECDSA-P256-SHA256",
    publicKeyJwk,
    signatureBase64: bytesToBase64(new Uint8Array(signatureBuffer)),
  };
}

export async function verifyCoalitionReceipt(receipt) {
  if (!receipt || typeof receipt !== "object" || !Array.isArray(receipt.events)) {
    return { valid: false, failedAt: "structure", reason: "Malformed receipt object." };
  }

  let expectedPrev = "0".repeat(64);
  for (let i = 0; i < receipt.events.length; i += 1) {
    const ev = receipt.events[i];
    if (ev.index !== i || ev.prevHash !== expectedPrev) {
      return { valid: false, failedAt: `event[${i}].prevHash`, reason: `Hash chain broken at event #${i}.` };
    }
    const recomputed = await sha256Hex({
      index: ev.index,
      type: ev.type,
      origin: ev.origin,
      summary: ev.summary,
      payloadHash: ev.payloadHash,
      timestamp: ev.timestamp,
      prevHash: ev.prevHash,
    });
    if (recomputed !== ev.eventHash) {
      return { valid: false, failedAt: `event[${i}].eventHash`, reason: `Event #${i} digest mismatch (tampered).` };
    }
    expectedPrev = ev.eventHash;
  }

  if (expectedPrev !== receipt.chainHead) {
    return { valid: false, failedAt: "chainHead", reason: "Final chainHead does not match last event hash." };
  }

  const unsigned = {
    protocolVersion: receipt.protocolVersion,
    sessionId: receipt.sessionId,
    signedAt: receipt.signedAt,
    chainHead: receipt.chainHead,
    eventCount: receipt.eventCount,
    egressLeakedBytes: receipt.egressLeakedBytes,
    bundleSummary: receipt.bundleSummary,
    holdReferences: receipt.holdReferences,
    nandaFactsDigests: receipt.nandaFactsDigests,
    events: receipt.events,
  };
  const recomputedRoot = await sha256Hex(unsigned);
  if (recomputedRoot !== receipt.rootDigest) {
    return { valid: false, failedAt: "rootDigest", reason: "Receipt payload modified after signing (rootDigest mismatch)." };
  }

  try {
    const publicKey = await globalThis.crypto.subtle.importKey(
      "jwk",
      receipt.publicKeyJwk,
      { name: "ECDSA", namedCurve: "P-256" },
      false,
      ["verify"],
    );
    const sigBytes = base64ToBytes(receipt.signatureBase64);
    const ok = await globalThis.crypto.subtle.verify(
      { name: "ECDSA", hash: "SHA-256" },
      publicKey,
      sigBytes,
      encoder.encode(canonicalJson({ rootDigest: receipt.rootDigest, chainHead: receipt.chainHead })),
    );
    if (!ok) {
      return { valid: false, failedAt: "signature", reason: "ECDSA P-256 signature verification failed." };
    }
  } catch (error) {
    return { valid: false, failedAt: "signature", reason: `Signature verification error: ${error.message}` };
  }

  return {
    valid: true,
    verifiedEvents: receipt.events.length,
    chainHead: receipt.chainHead,
    rootDigest: receipt.rootDigest,
    algorithm: receipt.signatureAlgorithm,
  };
}
