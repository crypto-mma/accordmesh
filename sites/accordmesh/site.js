// Boots the unmodified official Open Agentic Web runtime on AccordMesh and links confirmation + Consent Card telemetry.
import { App } from "./js/workspace.js";
import { inspectEgressMessage } from "./vendor/pareto-arbiter/index.js";

export class AssistantMount {
  static GREETING = "Hi! Tell me about your event: date, number of guests, diet or access needs, and what matters most. I'll ask HarborHall Loft, HearthTable Kitchen and PulseStage AV (you approve each one first) and show you which combination really costs least once their terms interact. Your spending limit stays on this page.";

  static DIALOGS = {
    lock_coalition_bundle: {
      title: "Seal this coalition agreement receipt?",
      sentence: "AccordMesh will record and sign a receipt for this combination. No card is charged; each vendor confirms its own hold on its own site.",
      confirm: "Seal coalition receipt",
      decline: "Keep comparing bundles",
    },
  };

  static async start() {
    const status = document.querySelector("#assistant-status");
    const siteBase = new URL("./", import.meta.url).href;
    try {
      const { boot } = await import("./runtime/index.js");
      const booted = await boot("#agent-app", {
        originUrl: siteBase,
        sandboxWorkerUrl: new URL("runtime/sandbox-worker.js", siteBase).href,
      });
      AssistantMount.engine = booted.engine;
      AssistantMount.defaultReview = booted.engine.onActionConfirm;
      booted.engine.onActionConfirm = AssistantMount.review;
      AssistantMount.defaultConsent = booted.engine.onConsent;
      booted.engine.onConsent = AssistantMount.consent;
      AssistantMount.attachActionReceiptObserver(booted.engine.actions, App.page);
      // The assistant's lock asks the visitor here without holding up the agents' turn.
      App.page.askVisitorToSeal = (bundleId) => new Promise((resolve) => {
        const content = AssistantMount.dialogContent({ action: "lock_coalition_bundle", origin: new URL(document.URL).origin, effect: "irreversible", arguments: { bundleId } });
        if (content.refusal) return resolve(false);
        AssistantMount.openDialog(content, (confirmed) => {
          AssistantMount.keepFocusInChat();
          resolve(confirmed);
        });
      });

      const syncRuntimeStatus = () => {
        const hasKey = !booted.engine.mockLLM
          && Boolean(booted.engine.byokKey)
          && booted.engine.byokKey !== "demo";
        const topScope = booted.engine.top
          ? { base: booted.engine.top.base, network: booted.engine.top.network.name }
          : null;
        const localCount = topScope ? booted.engine.actions.catalog(topScope).length : 0;
        App.page.setRuntimeStatus({
          byokConfigured: hasKey,
          localActionsCount: localCount,
        });
        const badge = document.querySelector("#agent-app .ns-llmbadge");
        if (badge) {
          if (!hasKey && (badge.textContent.trim() === "API key required" || badge.classList.contains("no-key"))) {
            badge.className = "ns-llmbadge no-key";
            badge.textContent = "No key connected";
          } else if (hasKey && badge.classList.contains("no-key")) {
            badge.className = "ns-llmbadge pending";
            badge.textContent = "LLM configured (awaiting verification)";
          }
        }
        return hasKey;
      };

      const hasKey = syncRuntimeStatus();
      // Keep §6.2 honest if the visitor connects Otari or saves/deletes a BYOK key later in the session.
      const prevOnChange = booted.engine.actions.onChange;
      booted.engine.actions.onChange = (...args) => {
        syncRuntimeStatus();
        return prevOnChange?.(...args);
      };
      const settingsSlot = document.querySelector('[data-ns-slot="settings"]');
      if (settingsSlot && typeof MutationObserver !== "undefined") {
        new MutationObserver(() => syncRuntimeStatus()).observe(settingsSlot, {
          childList: true,
          subtree: true,
          characterData: true,
        });
      }

      if (status) {
        status.textContent = !hasKey
          ? "To plan in your own words, connect a model below: OpenRouter (free models available), Mozilla Otari, or any OpenAI-compatible key. No key? Use \"Run Autonomous Round\" in the left sidebar."
          : "Assistant ready on your own model. Your key is sent only to the provider you chose.";
      }
      if (hasKey) {
        AssistantMount.greet();
      }
      return booted.engine;
    } catch (error) {
      if (status) {
        status.textContent = "The assistant could not load. You can still ask the three vendors and compare combinations on the left.";
      }
      console.error("AccordMesh runtime boot failed", error);
      return null;
    }
  }

  static attachActionReceiptObserver(actions, page) {
    if (!actions || typeof actions.execute !== "function" || actions.__accordMeshWrapped) {
      return;
    }
    const originalExecute = actions.execute.bind(actions);
    actions.execute = async function wrappedExecute(plan, confirm, invocationId) {
      const receipts = await originalExecute(plan, confirm, invocationId);
      if (Array.isArray(receipts)) {
        for (const receipt of receipts) {
          if (
            receipt?.status === "succeeded" &&
            typeof receipt.action === "string" &&
            receipt.action.endsWith("#issue_sealed_quote") &&
            receipt.result?.ok === true &&
            Array.isArray(receipt.result.quotes) &&
            receipt.result.quotes.length > 0
          ) {
            const vendorHint = receipt.result.vendor?.category || receipt.result.vendor?.vendorId || receipt.action;
            page.ingestPeerQuotesFromRuntime(vendorHint, receipt.result.quotes);
          }
          if (receipt?.status === "succeeded" && typeof receipt.action === "string" && receipt.result) {
            const hint = receipt.result.vendor?.vendorId || receipt.result.vendorId || receipt.action;
            if (receipt.action.endsWith("#offer_facility")) {
              page.ingestFacilityFromRuntime(hint, "offer_facility", receipt.result);
            } else if (receipt.action.endsWith("#consider_facility_offer")) {
              page.ingestFacilityFromRuntime(hint, "consider_facility_offer", receipt.result);
            } else if (receipt.action.endsWith("#answer_knock_on_cost")) {
              page.ingestCounterAnswerFromRuntime(hint, receipt.result);
            } else if (receipt.action.endsWith("#place_conditional_hold") && receipt.result.ok === true) {
              page.ingestHoldResultFromRuntime(hint, receipt.result);
            }
          }
        }
      }
      return receipts;
    };
    actions.__accordMeshWrapped = true;
  }

  static greet() {
    const first = document.querySelector("#ns-msgs .ns-msg.bot");
    if (first) first.textContent = AssistantMount.GREETING;
  }

  static async review(items) {
    let confirmed = false;
    const pageOrigin = new URL(document.URL).origin;
    if (items.length > 1) {
      for (const item of items) {
        if (item.origin === pageOrigin && Object.hasOwn(AssistantMount.DIALOGS, item.action)) {
          throw new Error(`Nothing ran. "${AssistantMount.DIALOGS[item.action].confirm}" requires its own confirmation.`);
        }
      }
    }
    const own = items.length === 1 && items[0].origin === pageOrigin;
    if (own && Object.hasOwn(AssistantMount.DIALOGS, items[0].action)) {
      const content = AssistantMount.dialogContent(items[0]);
      if (content.refusal) throw new Error(content.refusal);
      confirmed = await new Promise((resolve) => AssistantMount.openDialog(content, resolve));
    } else {
      confirmed = await AssistantMount.defaultReview(items);
    }
    AssistantMount.keepFocusInChat();
    return confirmed;
  }

  static async consent(info) {
    // Deterministic privacy gate on the AI path: whatever the model wrote, a request that
    // contains the budget, the private note, an email, a phone number or a key never leaves.
    const audit = inspectEgressMessage(String(info?.requestText || ""), App.page.privateVault);
    if (!audit.clean) {
      const codes = [...new Set(audit.violations.map((v) => v.code))].join(", ");
      App.page.logXray("EGRESS_BLOCK", info?.peerOrigin || "peer", `Blocked before the consent card: the assistant's request to ${info?.peerLabel || info?.peerOrigin} contained private data (${codes}). Nothing was sent.`);
      // Thrown, not "decline": the runtime then tells the model why (as a tool error) and
      // frees the call, so it can rewrite the request instead of reporting a refusal the
      // visitor never made. The message names only the rule, never the private value.
      throw new Error(AssistantMount.egressRetryMessage(info, audit, codes));
    }
    const answer = AssistantMount.defaultConsent(info);
    AssistantMount.focusConsentCard();
    const decision = await answer;
    App.page.logXray(
      decision === "decline" ? "CONSENT_DECLINED" : "CONSENT_ALLOW",
      info?.peerOrigin || "peer",
      `Runtime Consent Card decision: ${decision} for ${info?.label || info?.peerOrigin}.`,
    );
    AssistantMount.keepFocusInChat();
    return decision;
  }

  static egressRetryMessage(info, audit, codes) {
    const peer = info?.peerLabel || info?.peerOrigin || "the partner";
    const tooLong = audit.violations.some((v) => v.code === "EXCEEDS_CONSENT_PREVIEW");
    const onlyLength = audit.violations.every((v) => v.code === "EXCEEDS_CONSENT_PREVIEW");
    const length = String(info?.requestText || "").length;
    const fixes = [];
    if (tooLong) fixes.push(`it is ${length} characters and the consent card shows at most 140`);
    if (!onlyLength) fixes.push(`it contains data that must stay on this page (${codes})`);
    return `Nothing was sent to ${peer}: ${fixes.join(", and ")}. ` +
      "Rewrite the request in 140 characters or fewer with only public event facts " +
      "(guests, date, diet and access needs, what you need quoted) and call this partner again.";
  }

  static focusConsentCard() {
    const cards = document.querySelectorAll("#ns-msgs .ns-consent");
    const card = cards[cards.length - 1];
    const title = card ? card.querySelector(".ns-consent-title") : null;
    if (!title) return;
    card.setAttribute("role", "group");
    card.setAttribute("aria-label", title.textContent);
    const active = document.activeElement;
    if (active && active !== document.body && !active.closest("#agent-app")) return;
    title.tabIndex = -1;
    title.focus();
  }

  static dialogContent(item) {
    const details = AssistantMount.reviewDetails(item.action, item.arguments) || {};
    return {
      ...AssistantMount.DIALOGS[item.action],
      details,
      refusal: details.refusal,
      exact: `${item.action} on ${item.origin} (${item.effect})\n${JSON.stringify(item.arguments, null, 2)}`,
    };
  }

  static reviewDetails(action, args) {
    if (action === "lock_coalition_bundle") {
      const check = App.page.checkLockBundle(args);
      if (!check.ok) return { refusal: check.reason };
      const b = check.bundle;
      return {
        Coalition: b.label,
        "Total Negotiated Cost": `$${b.totalCost.toLocaleString()}`,
        "Coupling Surcharges": b.couplingSurcharge > 0 ? `+$${b.couplingSurcharge}` : "$0",
        "Free-cancellation window": `${b.minFreeCancelDays} days (shortest of the three)`,
        "Private data sent": "None (your limit and notes stay on this page)",
      };
    }
    return {};
  }

  static openDialog(content, resolve) {
    const dialog = document.createElement("dialog");
    dialog.className = "confirm-dialog";
    const heading = document.createElement("h2");
    heading.textContent = content.title;
    heading.tabIndex = -1;
    heading.autofocus = true;
    const sentence = document.createElement("p");
    sentence.textContent = content.sentence;
    const dl = document.createElement("dl");
    for (const [label, value] of Object.entries(content.details)) {
      const dt = document.createElement("dt");
      dt.textContent = label;
      const dd = document.createElement("dd");
      dd.textContent = String(value);
      dl.append(dt, dd);
    }
    const row = document.createElement("div");
    row.className = "btn-row";
    const confirmButton = document.createElement("button");
    confirmButton.className = "btn btn-primary";
    confirmButton.textContent = content.confirm;
    confirmButton.addEventListener("click", () => dialog.close("confirm"));
    const declineButton = document.createElement("button");
    declineButton.className = "btn btn-secondary";
    declineButton.textContent = content.decline;
    declineButton.addEventListener("click", () => dialog.close("decline"));
    dialog.addEventListener("close", () => {
      dialog.remove();
      resolve(dialog.returnValue === "confirm");
    });
    row.append(confirmButton, declineButton);
    dialog.append(heading, sentence, dl, row);
    document.body.append(dialog);
    dialog.showModal();
  }

  static keepFocusInChat() {
    if (document.activeElement === document.body || document.activeElement === null) {
      document.querySelector("#ns-input")?.focus();
    }
  }
}

if (typeof window !== "undefined") {
  await AssistantMount.start();
}
