// Cross-origin shared actions for HearthTable Kitchen.
import { CateringStore } from "../js/store.js";
import { WriteWindow } from "./write-window.js";
import { callVendorDesk } from "../vendor/pareto-arbiter/vendor-desk.js";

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

    actions.register({
      name: "answer_knock_on_cost",
      description: "Ask HearthTable Kitchen for one counter-offer when a room adds costs at other vendors (no kitchen means a caterer's hotbox; an echoey room means an AV mic pack). HearthTable Kitchen's own server prices it against its sealed floor, never below it, and returns a token to use when holding. One round: asking again gives the same answer.",
      effect: "read",
      availability: "bridge",
      callerOrigins: CateringBridgeActions.EVERY_SITE,
      inputSchema: {
        type: "object",
        additionalProperties: false,
        required: ["date", "headcount", "venueItemId", "venueHasCommercialKitchen", "venueNeedsAcousticPack"],
        properties: {
          date: { type: "string", format: "date", description: "Event date in YYYY-MM-DD format." },
          headcount: { type: "integer", minimum: 5, maximum: 120, description: "Guest count." },
          venueItemId: { type: "string", minLength: 1, maxLength: 80, description: "Room the knock-on cost comes from, e.g. timber-loft." },
          venueHasCommercialKitchen: { type: "boolean", description: "From the venue's public quote." },
          venueNeedsAcousticPack: { type: "boolean", description: "From the venue's public quote (high reverb)." },
          knockOnCosts: {
            type: "array",
            maxItems: 4,
            description: "What the other vendors add for this room, from their public quotes.",
            items: {
              type: "object",
              additionalProperties: false,
              required: ["code", "amountUsd"],
              properties: {
                code: { type: "string", enum: ["NO_KITCHEN_HOTBOX", "HIGH_REVERB_ACOUSTIC_PACK"] },
                amountUsd: { type: "integer", minimum: 0, maximum: 1000 },
              },
            },
          },
        },
      },
      execute: (args) => callVendorDesk("counter", args),
    });

    actions.register({
      name: "consider_facility_offer",
      description: "Ask HearthTable Kitchen whether a venue's facility offer lets it drop its hotbox charge. Give the room, date, guests, the charge code and the offer's hash (at least 16 hex characters). HearthTable Kitchen's own server fetches the full offer from the venue's own server, checks the hash, and decides from its private needs: it drops the charge bound to that exact offer, or declines with a reason.",
      effect: "read",
      availability: "bridge",
      callerOrigins: CateringBridgeActions.EVERY_SITE,
      inputSchema: {
        type: "object",
        additionalProperties: false,
        required: ["venueItemId", "date", "headcount", "code", "offerHash"],
        properties: {
          venueItemId: { type: "string", minLength: 1, maxLength: 80, description: "The venue room the offer is for, e.g. timber-loft." },
          date: { type: "string", format: "date", description: "Event date in YYYY-MM-DD format." },
          headcount: { type: "integer", minimum: 5, maximum: 120, description: "Guest count." },
          code: { type: "string", enum: ["NO_KITCHEN_HOTBOX", "HIGH_REVERB_ACOUSTIC_PACK"], description: "The charge the offer would remove." },
          offerHash: { type: "string", minLength: 16, maxLength: 64, description: "The venue offer's hash, or its first 16+ characters." },
        },
      },
      execute: (args) => callVendorDesk("consider", args),
    });

    actions.register(WriteWindow.definition());
  }
}

export const registerActions = CateringBridgeActions.registerActions;
