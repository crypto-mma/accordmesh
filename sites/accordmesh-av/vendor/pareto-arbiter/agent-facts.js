// MIT NANDA AgentFacts signer & offline verifier using WebCrypto ECDSA P-256 + SHA-256.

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

export async function signAgentFacts({
  agentId,
  brand,
  origin,
  networkName,
  networkUrl,
  mvpProfile = "0.3",
  capabilities = [],
  privacyBoundary = {
    sly_data_egress: "deny-by-default",
    byok_key_isolation: true,
    consent_before_contact: true,
  },
  artifacts = {},
  issuedAt = new Date().toISOString(),
}, keyPair) {
  const artifactsSha256 = {};
  for (const [fileName, content] of Object.entries(artifacts)) {
    artifactsSha256[fileName] = await sha256Hex(String(content));
  }

  const claims = {
    schema: "nanda-agent-facts/v1",
    agent_id: agentId,
    brand,
    origin,
    network_name: networkName,
    network_url: networkUrl,
    mvp_profile: mvpProfile,
    capabilities,
    privacy_boundary: privacyBoundary,
    artifacts_sha256: artifactsSha256,
    issued_at: issuedAt,
  };

  const claimsDigest = await sha256Hex(claims);
  const sigBuffer = await globalThis.crypto.subtle.sign(
    { name: "ECDSA", hash: "SHA-256" },
    keyPair.privateKey,
    encoder.encode(canonicalJson(claims)),
  );
  const publicKeyJwk = keyPair.publicKeyJwk || await globalThis.crypto.subtle.exportKey("jwk", keyPair.publicKey);

  return {
    ...claims,
    proof: {
      type: "WebCryptoECDSAP256",
      claims_sha256: claimsDigest,
      public_key_jwk: publicKeyJwk,
      signature_base64: bytesToBase64(new Uint8Array(sigBuffer)),
    },
  };
}

// RFC 7638-style thumbprint of an EC public key: SHA-256 over its required members.
export async function jwkThumbprint(jwk) {
  if (!jwk || typeof jwk !== "object") return "";
  return sha256Hex({ crv: jwk.crv, kty: jwk.kty, x: jwk.x, y: jwk.y });
}

// pinnedThumbprint: the signing-key thumbprint the caller already trusts for this origin
// (for AccordMesh, published by the caller's own build). Without a pin, a valid signature
// only proves the document is self-consistent, not who signed it.
export async function verifyAgentFacts(factsDoc, actualArtifacts = null, { pinnedThumbprint = null } = {}) {
  if (!factsDoc || typeof factsDoc !== "object" || !factsDoc.proof) {
    return { valid: false, reason: "Missing proof block in agent-facts.json." };
  }

  const { proof, ...claims } = factsDoc;
  const recomputedDigest = await sha256Hex(claims);
  if (recomputedDigest !== proof.claims_sha256) {
    return { valid: false, reason: "AgentFacts claims_sha256 mismatch (claims tampered)." };
  }

  const keyThumbprint = await jwkThumbprint(proof.public_key_jwk);
  if (pinnedThumbprint && keyThumbprint !== pinnedThumbprint) {
    return { valid: false, reason: "AgentFacts signing key does not match the key pinned by the caller.", keyThumbprint };
  }

  try {
    const publicKey = await globalThis.crypto.subtle.importKey(
      "jwk",
      proof.public_key_jwk,
      { name: "ECDSA", namedCurve: "P-256" },
      false,
      ["verify"],
    );
    const sigOk = await globalThis.crypto.subtle.verify(
      { name: "ECDSA", hash: "SHA-256" },
      publicKey,
      base64ToBytes(proof.signature_base64),
      encoder.encode(canonicalJson(claims)),
    );
    if (!sigOk) {
      return { valid: false, reason: "AgentFacts ECDSA P-256 signature invalid." };
    }
  } catch (error) {
    return { valid: false, reason: `AgentFacts crypto verification error: ${error.message}` };
  }

  const artifactChecks = {};
  if (actualArtifacts && typeof actualArtifacts === "object") {
    for (const [fileName, expectedHash] of Object.entries(claims.artifacts_sha256 || {})) {
      if (!Object.hasOwn(actualArtifacts, fileName)) {
        return { valid: false, reason: `Missing artifact "${fileName}" for digest verification.` };
      }
      const actualHash = await sha256Hex(String(actualArtifacts[fileName]));
      artifactChecks[fileName] = actualHash === expectedHash;
      if (!artifactChecks[fileName]) {
        return { valid: false, reason: `Artifact "${fileName}" SHA-256 mismatch (tampered).`, artifactChecks };
      }
    }
  }

  return {
    valid: true,
    agentId: claims.agent_id,
    origin: claims.origin,
    claimsDigest: recomputedDigest,
    keyThumbprint,
    keyPinned: Boolean(pinnedThumbprint),
    artifactChecks,
  };
}
