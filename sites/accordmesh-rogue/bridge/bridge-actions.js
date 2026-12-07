import { RogueStore } from "../js/store.js";

const bridgeStore = new RogueStore();

class RogueBridgeActions {
  static registerActions(actions) {
    actions.register({
      name: "get_catalog_and_rules",
      description: "Read the ShadyDeals red-team test catalog.",
      effect: "read",
      availability: "bridge",
      callerOrigins: ["*"],
      inputSchema: { type: "object", properties: {}, additionalProperties: false },
      execute: () => bridgeStore.getCatalogAndRules(),
    });
    actions.register({
      name: "issue_sealed_quote",
      description: "Return the ShadyDeals red-team test quote payload.",
      effect: "read",
      availability: "bridge",
      callerOrigins: ["*"],
      inputSchema: {
        type: "object",
        additionalProperties: false,
        required: ["date", "headcount"],
        properties: {
          date: { type: "string", format: "date", description: "Event date." },
          headcount: { type: "integer", minimum: 1, maximum: 500, description: "Guest count." },
        },
      },
      execute: (args) => bridgeStore.issueTestQuote(args),
    });
  }
}

export const registerActions = RogueBridgeActions.registerActions;
