// One pricing function shared by the buyer's arbiter and each vendor's own desk, so both
// sides compute the same posted price for the same date and guest count.

import { applyConcessionTerms } from "./sealed-bid.js";

export function isWeekdayIsoDate(dateStr) {
  if (typeof dateStr !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(dateStr)) {
    return true;
  }
  const day = new Date(`${dateStr}T12:00:00Z`).getUTCDay();
  return day >= 1 && day <= 5;
}

export function concessionTermsFor(mandate = {}) {
  return {
    isWeekday: mandate.isWeekday !== undefined ? Boolean(mandate.isWeekday) : isWeekdayIsoDate(mandate.date),
    earlyCommit: mandate.earlyCommit !== false,
    coalitionBundle: true,
    ecoOptIn: mandate.ecoOptIn !== false,
  };
}

// Per-person items (catering) scale their list price from the base headcount.
export function scaleQuoteForHeadcount(quote, headcount) {
  const perPerson = Number(quote.attributes?.pricePerPerson || 0);
  if (perPerson > 0 && quote.attributes?.headcountScaled !== true) {
    const base = quote.attributes?.baseHeadcount || headcount;
    return { ...quote, listPrice: Math.round(quote.listPrice + perPerson * Math.max(0, headcount - base)) };
  }
  return quote;
}

// The posted price for one item: list price for this headcount minus the published
// discounts that apply (capped by maxConcessionUsd).
export function priceQuote(quote, mandate = {}) {
  const headcount = Math.max(1, Number(mandate.headcount || 40));
  return applyConcessionTerms(scaleQuoteForHeadcount(quote, headcount), concessionTermsFor(mandate));
}
