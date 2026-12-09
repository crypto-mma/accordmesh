// Cross-origin shared actions for HearthTable Kitchen.
import { CateringStore } from "../js/store.js";
import { WriteWindow } from "./write-window.js";

const bridgeStore = new CateringStore();

class CateringBridgeActions {
  static EVERY_SITE = ["*"];

  static registerActions(actions) {
    actions.register({
      name: "get_catalog_and_rules",
      description: "Read HearthTable Kitchen public menus, dietary coverage, and no-kitchen hotbox surcharge rules.",
      effect: "read",
      availability: "bridge",
      callerOrigins: CateringBridgeActions.EVERY_SITE,
      inputSchema: { type: "object", properties: {}, additionalProperties: false },
      execute: () => bridgeStore.getCatalogAndRules(),
    });

    actions.register({
      name: "issue_sealed_quote",
      description: "Issue SHA-256 sealed-bid catering quotes with dietary tags, hotbox coupling rules. Same question, same answer: there is no price to haggle over.",
      effect: "read",
      availability: "bridge",
      callerOrigins: CateringBridgeActions.EVERY_SITE,
      inputSchema: {
        type: "object",
        additionalProperties: false,
        required: ["date", "headcount"],
        properties: {
          date: { type: "string", format: "date", description: "Event date in YYYY-MM-DD format." },
          headcount: { type: "integer", minimum: 10, maximum: 150, description: "Guest count." },
          itemId: { type: "string", enum: CateringStore.itemIds(), description: "Optional menu ID." },
          sessionId: { type: "string", minLength: 1, maxLength: 80, description: "Session ID." },
        },
      },
      execute: (args) => bridgeStore.issueSealedQuotes(args),
    });

    actions.register(WriteWindow.definition());
  }
}

export const registerActions = CateringBridgeActions.registerActions;
