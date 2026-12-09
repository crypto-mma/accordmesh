// HearthTable Kitchen storefront page controller.
import { CateringStore } from "./store.js";

class CateringApp {
  constructor() {
    this.store = new CateringStore();
    this.renderCatalog();
    this.bindForm();
  }

  getState() {
    return this.store.getCatalogAndRules();
  }

  catalogIds() {
    return CateringStore.itemIds();
  }

  async issueSealedQuote(args) {
    return this.store.issueSealedQuotes(args);
  }

  checkHold(args) {
    return this.store.checkHold(args);
  }

  placeHold(args) {
    const result = this.store.placeHold(args, { name: args.contactName || "", email: args.contactEmail || "" });
    if (result.ok) this.renderHolds();
    return result;
  }

  renderCatalog() {
    const grid = document.getElementById("menu-grid");
    const select = document.getElementById("hold-menu");
    if (!grid) return;
    grid.replaceChildren();
    if (select) select.replaceChildren();

    const { menus } = this.store.getCatalogAndRules();
    for (const menu of menus) {
      const card = document.createElement("article");
      card.className = "item-card";
      const h3 = document.createElement("h3");
      h3.textContent = menu.itemName;
      const price = document.createElement("p");
      price.className = "price";
      price.textContent = `$${menu.listPrice.toLocaleString()} list (40 guests)`;
      const desc = document.createElement("p");
      desc.textContent = menu.summary;
      const ul = document.createElement("ul");
      ul.className = "meta-list";
      for (const line of [
        `Dietary: ${menu.attributes.dietaryOptions.join(", ")}`,
        `Coupling Rule: +$${menu.coupling.noKitchenHotboxSurcharge} hotbox & +${menu.coupling.noKitchenSetupPenaltyMinutes}m if venue lacks commercial kitchen`,
        `Free-cancellation window: ${menu.attributes.freeCancelDays} days · Hold: ${menu.attributes.conditionalHoldHours}h · Eco: ${menu.attributes.ecoScore}/100`,
      ]) {
        const li = document.createElement("li");
        li.textContent = line;
        ul.append(li);
      }
      card.append(h3, price, desc, ul);
      grid.append(card);
      if (select && typeof Option !== "undefined") {
        select.append(new Option(`${menu.itemName} ($${menu.listPrice})`, menu.itemId));
      }
    }
  }

  renderHolds() {
    const out = document.getElementById("hold-status");
    if (!out) return;
    const latest = this.store.holds[this.store.holds.length - 1];
    if (latest) {
      out.textContent = `Conditional hold ${latest.holdReference} confirmed for ${latest.itemName} on ${latest.date} (${latest.headcount} guests).`;
    }
  }

  bindForm() {
    const form = document.getElementById("direct-hold-form");
    if (!form) return;
    form.addEventListener("submit", (event) => {
      event.preventDefault();
      const itemId = document.getElementById("hold-menu")?.value || "harvest-bistro";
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

export const App = {
  page: new CateringApp(),
};
