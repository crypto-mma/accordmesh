// Local site actions for PulseStage AV (MVP Profile 0.3).
import { App } from "./js/app.js";

class AvSiteActions {
  static registerActions(actions) {
    actions.register({
      name: "get_catalog_and_rules",
      description: "Read PulseStage AV packages, live captioning specs, high-reverb acoustic coupling rules, and current stateVersion.",
      effect: "read",
      inputSchema: { type: "object", properties: {}, additionalProperties: false },
      execute: () => App.page.getState(),
    });

    actions.register({
      name: "issue_sealed_quote",
      description: "Generate SHA-256 sealed-bid AV quotes with acoustic coupling metadata. The floor is sealed at build time and never ships.",
      effect: "read",
      inputSchema: {
        type: "object",
        additionalProperties: false,
        required: ["date", "headcount"],
        properties: {
          date: { type: "string", format: "date", description: "Event date in YYYY-MM-DD format." },
          headcount: { type: "integer", minimum: 5, maximum: 250, description: "Guest count." },
          itemId: { type: "string", enum: App.page.catalogIds(), description: "Optional AV package ID." },
          sessionId: { type: "string", minLength: 1, maxLength: 80, description: "Session ID." },
        },
      },
      execute: (args) => App.page.issueSealedQuote(args),
    });

    actions.register({
      name: "place_conditional_hold",
      description: "Place a free conditional crew hold on PulseStage AV. Call website_get_catalog_and_rules first to get expectedVersion.",
      effect: "irreversible",
      inputSchema: {
        type: "object",
        additionalProperties: false,
        required: ["itemId", "date", "headcount", "expectedVersion"],
        properties: {
          itemId: { type: "string", enum: App.page.catalogIds(), description: "AV package ID." },
          date: { type: "string", format: "date", description: "Event date in YYYY-MM-DD format." },
          headcount: { type: "integer", minimum: 5, maximum: 250, description: "Guest count." },
          expectedVersion: { type: "integer", minimum: 1, description: "Latest stateVersion." },
        },
      },
      execute: (args) => App.page.placeHold(args),
    });
  }
}

export const registerActions = AvSiteActions.registerActions;
