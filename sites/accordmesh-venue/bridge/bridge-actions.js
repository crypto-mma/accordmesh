// Cross-origin shared actions for HarborHall Loft (hidden iframe reads + vendor-window hold).
import { VenueStore } from "../js/store.js";
import { WriteWindow } from "./write-window.js";
import { callVendorDesk } from "../vendor/pareto-arbiter/vendor-desk.js";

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
      description: "Issue SHA-256 sealed-bid room quotes with coupling rules for a given date and guest count.",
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
          sessionId: { type: "string", minLength: 1, maxLength: 80, description: "Optional caller session ID (not used for pricing)." },
        },
      },
      execute: (args) => bridgeStore.issueSealedQuotes(args),
    });

    actions.register({
      name: "answer_knock_on_cost",
      description: "Ask HarborHall Loft for one counter-offer when a room adds costs at other vendors (no kitchen means a caterer's hotbox; an echoey room means an AV mic pack). HarborHall Loft's own server prices it against its sealed floor, never below it, and returns a token to use when holding. One round: asking again gives the same answer.",
      effect: "read",
      availability: "bridge",
      callerOrigins: VenueBridgeActions.EVERY_SITE,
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
      name: "offer_facility",
      description: "Ask HarborHall Loft whether it can lend a facility (for example its prep room) so another vendor's knock-on charge is no longer needed. HarborHall Loft's own server decides from its private terms (availability, fee). Each offer only counts if the named partner drops its charge; pass it to that partner unchanged.",
      effect: "read",
      availability: "bridge",
      callerOrigins: VenueBridgeActions.EVERY_SITE,
      inputSchema: {
        type: "object",
        additionalProperties: false,
        required: ["date", "headcount", "venueItemId", "codes"],
        properties: {
          date: { type: "string", format: "date", description: "Event date in YYYY-MM-DD format." },
          headcount: { type: "integer", minimum: 5, maximum: 120, description: "Guest count." },
          venueItemId: { type: "string", minLength: 1, maxLength: 80, description: "Room the knock-on charges come from, e.g. timber-loft." },
          codes: { type: "array", minItems: 1, maxItems: 2, items: { type: "string", enum: ["NO_KITCHEN_HOTBOX", "HIGH_REVERB_ACOUSTIC_PACK"] }, description: "Which knock-on charges to try to remove." },
        },
      },
      execute: (args) => callVendorDesk("facility", args),
    });

    actions.register(WriteWindow.definition());
  }
}

export const registerActions = VenueBridgeActions.registerActions;
