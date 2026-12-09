// Local site actions for HearthTable Kitchen (MVP Profile 0.3).
import { App } from "./js/app.js";

class CateringSiteActions {
  static registerActions(actions) {
    actions.register({
      name: "get_catalog_and_rules",
      description: "Read HearthTable Kitchen menus, dietary options, no-kitchen hotbox coupling rules, eco scores, and current stateVersion.",
      effect: "read",
      inputSchema: { type: "object", properties: {}, additionalProperties: false },
      execute: () => App.page.getState(),
    });

    actions.register({
      name: "issue_sealed_quote",
      description: "Generate SHA-256 sealed-bid catering quotes with dietary metadata, hotbox rules,. The floor is sealed at build time and never ships.",
      effect: "read",
      inputSchema: {
        type: "object",
        additionalProperties: false,
        required: ["date", "headcount"],
        properties: {
          date: { type: "string", format: "date", description: "Event date in YYYY-MM-DD format." },
          headcount: { type: "integer", minimum: 10, maximum: 150, description: "Guest count." },
          itemId: { type: "string", enum: App.page.catalogIds(), description: "Optional menu ID." },
          sessionId: { type: "string", minLength: 1, maxLength: 80, description: "Optional caller session ID (not used for pricing)." },
        },
      },
      execute: (args) => App.page.issueSealedQuote(args),
    });

    actions.register({
      name: "place_conditional_hold",
      description: "Place a free conditional catering hold on HearthTable Kitchen. Call website_get_catalog_and_rules first to get expectedVersion.",
      effect: "irreversible",
      inputSchema: {
        type: "object",
        additionalProperties: false,
        required: ["itemId", "date", "headcount", "expectedVersion"],
        properties: {
          itemId: { type: "string", enum: App.page.catalogIds(), description: "Menu ID." },
          date: { type: "string", format: "date", description: "Event date in YYYY-MM-DD format." },
          headcount: { type: "integer", minimum: 10, maximum: 150, description: "Guest count." },
          expectedVersion: { type: "integer", minimum: 1, description: "Latest stateVersion." },
        },
      },
      execute: (args) => App.page.placeHold(args),
    });
  }
}

export const registerActions = CateringSiteActions.registerActions;
