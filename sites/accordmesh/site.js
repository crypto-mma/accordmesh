// Boots the unmodified official Open Agentic Web runtime on AccordMesh and links confirmation + Consent Card telemetry.
import { App } from "./js/workspace.js";

export class AssistantMount {
  static GREETING = "Welcome to AccordMesh. Your budget ceiling stays sealed in browser-local sly_data while I coordinate HarborHall Loft, HearthTable Kitchen, and PulseStage AV and compute the deterministic 4-objective Pareto frontier.";

  static DIALOGS = {
    lock_coalition_bundle: {
      title: "Seal this coalition agreement receipt?",
      sentence: "AccordMesh will sign an ECDSA P-256 hash-chained receipt for the bundle below with zero upfront credit-card charge.",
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

      const needsKey = !booted.engine.mockLLM
        && (!booted.engine.byokKey || booted.engine.byokKey === "demo");
      if (status) {
        status.textContent = needsKey
          ? "BYOK AI chat ready: click Connect with Otari or add a key below — or use Guided Protocol Mode on the left with zero API key."
          : "AccordMesh 3-Agent Neuro SAN runtime connected with your active BYOK model.";
      }
      if (!needsKey) {
        AssistantMount.greet();
      }
      return booted.engine;
    } catch (error) {
      if (status) {
        status.textContent = "AI chat could not load; Guided Protocol Mode and the Pareto Workspace remain fully usable.";
      }
      console.error("AccordMesh runtime boot failed", error);
      return null;
    }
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
        "Free Cancellation": `${b.minFreeCancelDays} days before event`,
        "Private Data Leaked": "0 bytes (sly_data stays local)",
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
