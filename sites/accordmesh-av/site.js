// Boots the official Open Agentic Web runtime on PulseStage AV.
import { App } from "./js/app.js";

export class AssistantMount {
  static GREETING = "Welcome to PulseStage AV. I can compare live-captioning and recording packages, explain our high-reverb acoustic pack rule, or place a free conditional crew hold.";

  static DIALOGS = {
    place_conditional_hold: {
      title: "Place this conditional AV crew hold?",
      sentence: "PulseStage AV will reserve the production rig below with zero upfront payment.",
      confirm: "Place AV hold",
      decline: "Keep browsing rigs",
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
      const needsKey = !booted.engine.mockLLM && (!booted.engine.byokKey || booted.engine.byokKey === "demo");
      if (status) {
        status.textContent = needsKey
          ? "Assistant ready — connect Mozilla Otari or add your own API key below."
          : "PulseStage AV assistant connected.";
      }
      if (!needsKey) AssistantMount.greet();
      return booted.engine;
    } catch (error) {
      if (status) status.textContent = "Assistant could not load. You can still browse packages and place holds directly above.";
      console.error("Assistant startup failed", error);
      return null;
    }
  }

  static greet() {
    const first = document.querySelector("#ns-msgs .ns-msg.bot");
    if (first) first.textContent = AssistantMount.GREETING;
  }

  static async review(items) {
    const pageOrigin = new URL(document.URL).origin;
    const own = items.length === 1 && items[0].origin === pageOrigin;
    if (own && Object.hasOwn(AssistantMount.DIALOGS, items[0].action)) {
      const content = AssistantMount.dialogContent(items[0]);
      if (content.refusal) throw new Error(content.refusal);
      return new Promise((resolve) => AssistantMount.openDialog(content, resolve));
    }
    return AssistantMount.defaultReview(items);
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
    if (action === "place_conditional_hold") {
      const check = App.page.checkHold(args);
      if (!check.ok) return { refusal: check.reason };
      return {
        Package: check.rig.itemName,
        Date: args.date,
        Guests: String(args.headcount),
        "Hold Duration": `${check.rig.attributes.conditionalHoldHours} hours (free)`,
      };
    }
    return {};
  }

  static openDialog(content, resolve) {
    const dialog = document.createElement("dialog");
    dialog.className = "assistant-review";
    const heading = document.createElement("h2");
    heading.textContent = content.title;
    heading.tabIndex = -1;
    heading.autofocus = true;
    const sentence = document.createElement("p");
    sentence.textContent = content.sentence;
    const dl = document.createElement("dl");
    for (const [k, v] of Object.entries(content.details)) {
      const dt = document.createElement("dt");
      dt.textContent = k;
      const dd = document.createElement("dd");
      dd.textContent = String(v);
      dl.append(dt, dd);
    }
    const confirmBtn = document.createElement("button");
    confirmBtn.textContent = content.confirm;
    confirmBtn.addEventListener("click", () => dialog.close("confirm"));
    const declineBtn = document.createElement("button");
    declineBtn.textContent = content.decline;
    declineBtn.addEventListener("click", () => dialog.close("decline"));
    dialog.addEventListener("close", () => {
      dialog.remove();
      resolve(dialog.returnValue === "confirm");
    });
    dialog.append(heading, sentence, dl, confirmBtn, declineBtn);
    document.body.append(dialog);
    dialog.showModal();
  }
}

if (typeof window !== "undefined") {
  await AssistantMount.start();
}
