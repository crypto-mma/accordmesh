// PulseStage AV storefront page controller.
import { AvStore } from "./store.js";

class AvApp {
  constructor() {
    this.store = new AvStore();
    this.renderCatalog();
    this.bindForm();
  }

  getState() { return this.store.getCatalogAndRules(); }
  catalogIds() { return AvStore.itemIds(); }
  async issueSealedQuote(args) { return this.store.issueSealedQuotes(args); }
  checkHold(args) { return this.store.checkHold(args); }

  placeHold(args) {
    const result = this.store.placeHold(args, { name: args.contactName || "", email: args.contactEmail || "" });
    if (result.ok) this.renderHolds();
    return result;
  }

  renderCatalog() {
    const grid = document.getElementById("rig-grid");
    const select = document.getElementById("hold-rig");
    if (!grid) return;
    grid.replaceChildren();
    if (select) select.replaceChildren();

    const { packages } = this.store.getCatalogAndRules();
    for (const rig of packages) {
      const card = document.createElement("article");
      card.className = "item-card";
      const h3 = document.createElement("h3");
      h3.textContent = rig.itemName;
      const price = document.createElement("p");
      price.className = "price";
      price.textContent = `$${rig.listPrice.toLocaleString()} list`;
      const desc = document.createElement("p");
      desc.textContent = rig.summary;
      const ul = document.createElement("ul");
      ul.className = "meta-list";
      for (const line of [
        `Live Captions: ${rig.attributes.liveCaptions ? "Included" : "Not Included"} · Recording: ${rig.attributes.recordingIncluded ? "Included" : "No"}`,
        `Coupling Rule: +$${rig.coupling.highReverbAcousticKitSurcharge} acoustic pack & +${rig.coupling.highReverbSetupPenaltyMinutes}m in high-reverb rooms`,
        `Free-cancellation window: ${rig.attributes.freeCancelDays} days · Hold: ${rig.attributes.conditionalHoldHours}h · Eco: ${rig.attributes.ecoScore}/100`,
      ]) {
        const li = document.createElement("li");
        li.textContent = line;
        ul.append(li);
      }
      card.append(h3, price, desc, ul);
      grid.append(card);
      if (select && typeof Option !== "undefined") {
        select.append(new Option(`${rig.itemName} ($${rig.listPrice})`, rig.itemId));
      }
    }
  }

  renderHolds() {
    const out = document.getElementById("hold-status");
    if (!out) return;
    const latest = this.store.holds[this.store.holds.length - 1];
    if (latest) {
      out.textContent = `Conditional crew hold ${latest.holdReference} confirmed for ${latest.itemName} on ${latest.date}.`;
    }
  }

  bindForm() {
    const form = document.getElementById("direct-hold-form");
    if (!form) return;
    form.addEventListener("submit", (event) => {
      event.preventDefault();
      const itemId = document.getElementById("hold-rig")?.value || "clarity-pro";
      const date = document.getElementById("hold-date")?.value || "2027-01-21";
      const headcount = Number(document.getElementById("hold-guests")?.value || 40);
      const contactName = document.getElementById("hold-name")?.value || "";
      const contactEmail = document.getElementById("hold-email")?.value || "";
      const out = document.getElementById("hold-status");
      const errs = this.store.detailErrors({ itemId, date, headcount }, { name: contactName, email: contactEmail });
      if (Object.keys(errs).length) {
        if (out) out.textContent = Object.values(errs).join(" ");
        return;
      }
      const res = this.placeHold({ itemId, date, headcount, contactName, contactEmail });
      if (!res.ok && out) out.textContent = res.reason;
    });
  }
}

export const App = { page: new AvApp() };
