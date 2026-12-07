// Public Read-Only Action Bridge for AccordMesh (callerOrigins: ["*"]).
// Any Open Agentic Website on the web can call AccordMesh's deterministic Pareto Arbiter and ECDSA receipt verifier!
import {
  runParetoArbiter,
  verifyCoalitionReceipt,
} from "../vendor/pareto-arbiter/index.js";

class AccordMeshBridgeActions {
  static EVERY_SITE = ["*"];

  static registerActions(actions) {
    actions.register({
      name: "evaluate_pareto_quotes",
      description: "Public read-only Pareto Arbiter service: pass a JSON string containing { venues, caterers, avProviders, mandate } sealed quotes and receive the deterministic 4-objective Pareto frontier and Nash Bargaining winner.",
      effect: "read",
      availability: "bridge",
      callerOrigins: AccordMeshBridgeActions.EVERY_SITE,
      inputSchema: {
        type: "object",
        additionalProperties: false,
        required: ["payloadJson"],
        properties: {
          payloadJson: {
            type: "string",
            minLength: 2,
            maxLength: 60000,
            description: "JSON string with { venues, caterers, avProviders, mandate }.",
          },
        },
      },
      execute: (args) => {
        try {
          const parsed = JSON.parse(args.payloadJson);
          if (!parsed || !Array.isArray(parsed.venues) || !Array.isArray(parsed.caterers) || !Array.isArray(parsed.avProviders)) {
            return { ok: false, reason: "payloadJson must contain venues[], caterers[], and avProviders[] arrays." };
          }
          return { ok: true, result: runParetoArbiter(parsed) };
        } catch (error) {
          return { ok: false, reason: `Invalid payloadJson: ${error.message}` };
        }
      },
    });

    actions.register({
      name: "verify_coalition_receipt",
      description: "Public read-only offline cryptographic verifier for AccordMesh ECDSA P-256 hash-chained coalition receipts.",
      effect: "read",
      availability: "bridge",
      callerOrigins: AccordMeshBridgeActions.EVERY_SITE,
      inputSchema: {
        type: "object",
        additionalProperties: false,
        required: ["receiptJson"],
        properties: {
          receiptJson: {
            type: "string",
            minLength: 2,
            maxLength: 60000,
            description: "Serialized AccordMesh coalition receipt JSON.",
          },
        },
      },
      execute: async (args) => {
        try {
          const parsed = JSON.parse(args.receiptJson);
          return await verifyCoalitionReceipt(parsed);
        } catch (error) {
          return { valid: false, reason: `Invalid receipt JSON: ${error.message}` };
        }
      },
    });
  }
}

export const registerActions = AccordMeshBridgeActions.registerActions;
