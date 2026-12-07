// Local site actions for HarborHall Loft (MVP Profile 0.3).
import { App } from "./js/app.js";

class VenueSiteActions {
  static registerActions(actions) {
    actions.register(VenueSiteActions.getCatalogAction());
    actions.register(VenueSiteActions.issueSealedQuoteAction());
    actions.register(VenueSiteActions.placeHoldAction());
  }

  static getCatalogAction() {
    return {
      name: "get_catalog_and_rules",
      description: "Read HarborHall Loft spaces, prices, commercial kitchen and acoustic coupling rules, cancellation windows, and current stateVersion.",
      effect: "read",
      inputSchema: {
        type: "object",
        properties: {},
        additionalProperties: false,
      },
      execute: () => App.page.getState(),
    };
  }

  static issueSealedQuoteAction() {
    return {
      name: "issue_sealed_quote",
      description: "Generate SHA-256 sealed-bid quotes with concession tiers, coupling metadata, and anti-probing protection for a date and guest count.",
      effect: "read",
      inputSchema: {
        type: "object",
        additionalProperties: false,
        required: ["date", "headcount"],
        properties: {
          date: { type: "string", format: "date", description: "Event date in YYYY-MM-DD format." },
          headcount: { type: "integer", minimum: 5, maximum: 120, description: "Number of guests." },
          itemId: { type: "string", enum: App.page.catalogIds(), description: "Optional specific room ID." },
          sessionId: { type: "string", minLength: 1, maxLength: 80, description: "Negotiation session ID for anti-probing lock." },
        },
      },
      execute: (args) => App.page.issueSealedQuote(args),
    };
  }

  static placeHoldAction() {
    return {
      name: "place_conditional_hold",
      description: "Place a free conditional room hold on HarborHall Loft. Call website_get_catalog_and_rules first to get expectedVersion. Browser asks visitor to confirm.",
      effect: "irreversible",
      inputSchema: {
        type: "object",
        additionalProperties: false,
        required: ["itemId", "date", "headcount", "expectedVersion"],
        properties: {
          itemId: { type: "string", enum: App.page.catalogIds(), description: "Room ID from website_get_catalog_and_rules." },
          date: { type: "string", format: "date", description: "Event date in YYYY-MM-DD format." },
          headcount: { type: "integer", minimum: 5, maximum: 120, description: "Number of guests." },
          expectedVersion: { type: "integer", minimum: 1, description: "Latest stateVersion from website_get_catalog_and_rules." },
        },
      },
      execute: (args) => App.page.placeHold(args),
    };
  }
}

export const registerActions = VenueSiteActions.registerActions;
