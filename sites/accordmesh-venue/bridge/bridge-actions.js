// Cross-origin shared actions for HarborHall Loft (hidden iframe reads + vendor-window hold).
import { VenueStore } from "../js/store.js";
import { WriteWindow } from "./write-window.js";

const bridgeStore = new VenueStore();

class VenueBridgeActions {
  static EVERY_SITE = ["*"];

  static registerActions(actions) {
    actions.register({
      name: "get_catalog_and_rules",
      description: "Read HarborHall Loft public room catalog, kitchen/acoustic coupling rules, and cancellation terms.",
      effect: "read",
      availability: "bridge",
      callerOrigins: VenueBridgeActions.EVERY_SITE,
      inputSchema: {
        type: "object",
        properties: {},
        additionalProperties: false,
      },
      execute: () => bridgeStore.getCatalogAndRules(),
    });

    actions.register({
      name: "issue_sealed_quote",
      description: "Issue SHA-256 sealed-bid room quotes with anti-probing lock and coupling rules for a given date and guest count.",
      effect: "read",
      availability: "bridge",
      callerOrigins: VenueBridgeActions.EVERY_SITE,
      inputSchema: {
        type: "object",
        additionalProperties: false,
        required: ["date", "headcount"],
        properties: {
          date: { type: "string", format: "date", description: "Event date in YYYY-MM-DD format." },
          headcount: { type: "integer", minimum: 5, maximum: 120, description: "Guest count." },
          itemId: { type: "string", enum: VenueStore.itemIds(), description: "Optional room ID." },
          sessionId: { type: "string", minLength: 1, maxLength: 80, description: "Session ID for anti-probing ledger." },
        },
      },
      execute: (args) => bridgeStore.issueSealedQuotes(args),
    });

    actions.register(WriteWindow.definition());
  }
}

export const registerActions = VenueBridgeActions.registerActions;
