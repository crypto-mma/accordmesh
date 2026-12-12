// 140-character Consent Card & sly_data Privacy Egress Guard.
// Guarantees that private budget ceilings, VIP notes, PII, and API keys never cross origin boundaries.

export const MAX_CONSENT_PREVIEW_CHARS = 140;

const EMAIL_RE = /[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/g;
const PHONE_RE = /(?:\+?\d{1,3}[\s.-]?)?(?:\(?\d{3}\)?[\s.-]?)\d{3}[\s.-]?\d{4}/g;
const HEX_TOKEN_RE = /\b(?=[0-9a-f]*[a-f])[0-9a-f]{16,64}\b/g;
const API_KEY_RE = /\b(?:otk_[A-Za-z0-9_-]{6,}|sk-(?:or-)?[A-Za-z0-9_-]{8,}|AIza[A-Za-z0-9_-]{12,}|Bearer\s+[A-Za-z0-9._-]{8,})/gi;
const BUDGET_PHRASE_RE = /\b(?:max\s*budget|budget\s*ceiling|ceiling\s*is|spending\s*limit|reserve\s*limit)\b/i;

function escapeRegex(value) {
  return String(value).replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function formatWithCommas(num) {
  return Math.round(num).toString().replace(/\B(?=(\d{3})+(?!\d))/g, ",");
}

export function inspectEgressMessage(message, privateVault = {}) {
  const text = String(message ?? "");
  const violations = [];

  if (text.length > MAX_CONSENT_PREVIEW_CHARS) {
    violations.push({
      code: "EXCEEDS_CONSENT_PREVIEW",
      match: `${text.length} chars`,
      reason: `Request exceeds ${MAX_CONSENT_PREVIEW_CHARS}-char Consent Card preview window so hidden text could reach a peer unreviewed.`,
    });
  }

  for (const match of text.matchAll(EMAIL_RE)) {
    violations.push({
      code: "PII_EMAIL",
      match: match[0],
      reason: "Email addresses must stay local or be entered directly inside a vendor's own write-window.",
    });
  }

  // A 16 to 64 character hex token (a vendor's counter, facility or waiver reference) is not a
  // phone number, even when it holds a long run of digits. A run of digits alone is still checked.
  const withoutHexTokens = text.replace(HEX_TOKEN_RE, "#");
  for (const match of withoutHexTokens.matchAll(PHONE_RE)) {
    violations.push({
      code: "PII_PHONE",
      match: match[0],
      reason: "Phone numbers must never be transmitted in peer agent requests.",
    });
  }

  for (const match of text.matchAll(API_KEY_RE)) {
    violations.push({
      code: "CREDENTIAL_LEAK",
      match: "[REDACTED_KEY]",
      reason: "API keys or Authorization tokens must never appear in peer requests.",
    });
  }

  if (BUDGET_PHRASE_RE.test(text)) {
    violations.push({
      code: "BUDGET_DISCLOSURE",
      match: text.match(BUDGET_PHRASE_RE)[0],
      reason: "Private budget ceiling phrasing must stay sealed inside browser-local sly_data.",
    });
  }

  const maxBudget = Number(privateVault.maxBudget);
  if (Number.isFinite(maxBudget) && maxBudget > 0) {
    const rawStr = String(Math.round(maxBudget));
    const commaStr = formatWithCommas(maxBudget);
    const kStr = (maxBudget / 1000).toFixed(1);
    const patterns = [
      new RegExp(`\\$?\\b${escapeRegex(rawStr)}\\b`),
      new RegExp(`\\$?${escapeRegex(commaStr)}(?!\\d)`),
      new RegExp(`\\$?${escapeRegex(kStr)}k\\b`, "i"),
    ];
    for (const pattern of patterns) {
      const hit = text.match(pattern);
      if (hit) {
        violations.push({
          code: "PRIVATE_BUDGET_LEAK",
          match: hit[0],
          reason: "Request contains the visitor's private maxBudget from sly_data.",
        });
        break;
      }
    }
  }

  const secretTokens = [];
  if (privateVault.contactName && String(privateVault.contactName).trim().length >= 3) {
    secretTokens.push({ code: "PII_CONTACT_NAME", token: String(privateVault.contactName).trim() });
  }
  if (privateVault.vipNotes) {
    const words = String(privateVault.vipNotes)
      .split(/[\s,;:/()]+/)
      .map((w) => w.trim())
      .filter((w) => w.length >= 4 && !/^(with|from|that|this|note|only|keep|local|private|guest|guests|diet|event)$/i.test(w));
    for (const token of words) {
      secretTokens.push({ code: "PRIVATE_VIP_NOTE_LEAK", token });
    }
  }

  for (const item of secretTokens) {
    const re = new RegExp(`\\b${escapeRegex(item.token)}\\b`, "i");
    const hit = text.match(re);
    if (hit) {
      violations.push({
        code: item.code,
        match: hit[0],
        reason: `Request leaks private vault term ("${hit[0]}") from browser-local sly_data.`,
      });
    }
  }

  return {
    clean: violations.length === 0,
    charCount: text.length,
    withinConsentPreview: text.length <= MAX_CONSENT_PREVIEW_CHARS,
    leakedBytes: violations.length === 0 ? 0 : new TextEncoder().encode(violations.map((v) => v.match).join(" ")).length,
    violations,
    sanitizedPreview: text.slice(0, MAX_CONSENT_PREVIEW_CHARS),
  };
}

export function buildSafePublicBrief(mandate = {}) {
  const headcount = Math.max(1, Math.round(Number(mandate.headcount || 40)));
  const date = typeof mandate.date === "string" && /^\d{4}-\d{2}-\d{2}$/.test(mandate.date) ? mandate.date : "2027-01-21";
  const diets = Array.isArray(mandate.dietaryRequirements) && mandate.dietaryRequirements.length
    ? mandate.dietaryRequirements.join("/")
    : "standard";
  const access = mandate.requireWheelchair ? "wheelchair" : "standard-access";
  const avNeed = mandate.requireLiveCaptions ? "captions+recording" : "standard-AV";
  const brief = `${headcount} guests on ${date} (${diets}, ${access}, ${avNeed}). Send catalog, coupling rules & sealed quote.`;
  return brief.length <= MAX_CONSENT_PREVIEW_CHARS ? brief : `${brief.slice(0, MAX_CONSENT_PREVIEW_CHARS - 1).trimEnd()}…`;
}
