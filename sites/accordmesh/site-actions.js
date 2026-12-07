// Local site actions for AccordMesh Caller (MVP Profile 0.3).
import { App } from "./js/workspace.js";

class AccordMeshSiteActions {
  static registerActions(actions) {
    actions.register({
      name: "get_workspace_state",
      description: "Read AccordMesh event parameters, partner network links, collected vendor quotes count, Pareto frontier summary, and current stateVersion. Call first before answering or locking.",
      effect: "read",
      inputSchema: { type: "object", properties: {}, additionalProperties: false },
      execute: () => App.page.getWorkspaceState(),
    });

    actions.register({
      name: "get_private_vault_summary",
      description: "Read the visitor's browser-local sly_data private budget ceiling and 4-objective weights for LOCAL reasoning only. NEVER copy maxBudgetUsd into any external vendor request.",
      effect: "read",
      inputSchema: { type: "object", properties: {}, additionalProperties: false },
      execute: () => App.page.getPrivateVaultSummary(),
    });

    actions.register({
      name: "update_mandate_preferences",
      description: "Update event headcount, ISO date, dietary requirements, wheelchair/caption needs, private budget ceiling, or 4-objective priority weights (cost, flexibility, fit, eco) locally.",
      effect: "write",
      inputSchema: {
        type: "object",
        additionalProperties: false,
        properties: {
          headcount: { type: "integer", minimum: 10, maximum: 80, description: "Number of event guests." },
          date: { type: "string", format: "date", description: "Event date in YYYY-MM-DD format." },
          dietaryRequirements: {
            type: "array",
            items: { type: "string", enum: ["vegan", "halal", "gluten-free", "nut-free"] },
            description: "Required dietary options.",
          },
          requireWheelchair: { type: "boolean", description: "Require step-free wheelchair accessibility." },
          requireLiveCaptions: { type: "boolean", description: "Require live accessibility captions." },
          maxBudget: { type: "integer", minimum: 1500, maximum: 25000, description: "Private max budget ceiling in USD (stays local)." },
          weightCost: { type: "number", minimum: 0, maximum: 100, description: "Cost priority weight." },
          weightFlexibility: { type: "number", minimum: 0, maximum: 100, description: "Cancellation flexibility priority weight." },
          weightFit: { type: "number", minimum: 0, maximum: 100, description: "Dietary and accessibility fit priority weight." },
          weightEco: { type: "number", minimum: 0, maximum: 100, description: "Sustainability and local-sourcing weight." },
        },
      },
      execute: (args) => App.page.updateMandatePreferences(args),
    });

    actions.register({
      name: "verify_egress_clean",
      description: "Deterministically inspect a draft outgoing vendor message to ensure it is <= 140 chars and leaks zero private budget numbers, VIP notes, PII, or API keys.",
      effect: "read",
      inputSchema: {
        type: "object",
        additionalProperties: false,
        required: ["message"],
        properties: {
          message: { type: "string", minLength: 1, maxLength: 500, description: "Draft outgoing peer request text." },
        },
      },
      execute: (args) => App.page.verifyEgressClean(args),
    });

    actions.register({
      name: "run_pareto_arbiter",
      description: "Run the deterministic @accordmesh/pareto-arbiter across all collected vendor quotes, applying cross-vendor coupled constraints (+$180 hotbox, +$240 acoustic pack) and computing the 4-objective Pareto frontier and Nash Bargaining winner.",
      effect: "write",
      inputSchema: { type: "object", properties: {}, additionalProperties: false },
      execute: () => App.page.recomputeParetoLocal("agent_tool_call"),
    });

    actions.register({
      name: "lock_coalition_bundle",
      description: "Irreversibly seal an ECDSA P-256 hash-chained coalition agreement receipt for the chosen Pareto bundle. Call website_get_workspace_state first to obtain the latest expectedVersion. Browser asks the visitor to confirm.",
      effect: "irreversible",
      inputSchema: {
        type: "object",
        additionalProperties: false,
        required: ["bundleId", "expectedVersion"],
        properties: {
          bundleId: { type: "string", minLength: 3, maxLength: 120, description: "Exact Pareto frontier bundleId from website_run_pareto_arbiter or website_get_workspace_state." },
          expectedVersion: { type: "integer", minimum: 1, description: "Latest stateVersion from website_get_workspace_state." },
        },
      },
      execute: (args) => App.page.lockCoalitionBundle(args),
    });
  }
}

export const registerActions = AccordMeshSiteActions.registerActions;
