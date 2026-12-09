// Cross-origin shared actions for PulseStage AV.
import { AvStore } from "../js/store.js";
import { WriteWindow } from "./write-window.js";

const bridgeStore = new AvStore();

class AvBridgeActions {
  static EVERY_SITE = ["*"];

  static registerActions(actions) {
    actions.register({
      name: "get_catalog_and_rules",
      description: "Read PulseStage AV public rigs, live captioning specs, and high-reverb acoustic pack coupling rules.",
      effect: "read",
      availability: "bridge",
      callerOrigins: AvBridgeActions.EVERY_SITE,
      inputSchema: { type: "object", properties: {}, additionalProperties: false },
      execute: () => bridgeStore.getCatalogAndRules(),
    });

    actions.register({
      name: "issue_sealed_quote",
      description: "Issue SHA-256 sealed-bid AV quotes with acoustic coupling metadata. Same question, same answer.",
      effect: "read",
      availability: "bridge",
      callerOrigins: AvBridgeActions.EVERY_SITE,
      inputSchema: {
        type: "object",
        additionalProperties: false,
        required: ["date", "headcount"],
        properties: {
          date: { type: "string", format: "date", description: "Event date in YYYY-MM-DD format." },
          headcount: { type: "integer", minimum: 5, maximum: 250, description: "Guest count." },
          itemId: { type: "string", enum: AvStore.itemIds(), description: "Optional package ID." },
          sessionId: { type: "string", minLength: 1, maxLength: 80, description: "Session ID." },
        },
      },
      execute: (args) => bridgeStore.issueSealedQuotes(args),
    });

    actions.register(WriteWindow.definition());
  }
}

export const registerActions = AvBridgeActions.registerActions;
