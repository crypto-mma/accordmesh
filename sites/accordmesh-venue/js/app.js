// HarborHall Loft storefront page controller (usable directly with or without the AI assistant).
import { VenueStore } from "./store.js";

class VenueApp {
  constructor() {
    this.store = new VenueStore();
    this.renderCatalog();
    this.bindForm();
  }

  getState() {
    return this.store.getCatalogAndRules();
  }

  catalogIds() {
    return VenueStore.itemIds();
  }

  async issueSealedQuote(args) {
    return this.store.issueSealedQuotes(args);
  }

  checkHold(args) {
    return this.store.checkHold(args);
  }

  placeHold(args) {
    const result = this.store.placeHold(args, { name: args.contactName || "", email: args.contactEmail || "" });
    if (result.ok) {
      this.renderHolds();
    }
    return result;
  }

  renderCatalog() {
    const grid = document.getElementById("room-grid");
    const select = document.getElementById("hold-room");
    if (!grid) return;
    grid.replaceChildren();
    if (select) select.replaceChildren();

    const { rooms } = this.store.getCatalogAndRules();
    for (const room of rooms) {
      const card = document.createElement("article");
      card.className = "item-card";

      const title = document.createElement("h3");
      title.textContent = room.itemName;
      const price = document.createElement("p");
      price.className = "price";
      price.textContent = `$${room.listPrice.toLocaleString()} list`;
      const desc = document.createElement("p");
      desc.textContent = room.summary;

      const flags = document.createElement("ul");
      flags.className = "meta-list";
      const rows = [
        `Capacity: up to ${room.attributes.maxCapacity} guests`,
        `Commercial Kitchen: ${room.coupling.hasCommercialKitchen ? "Yes (no hotbox fee)" : "No (external caterer needs hotbox)"}`,
        `Acoustics: ${room.coupling.acousticTreatmentNeeded ? "High reverb (needs AV acoustic pack)" : "Treated (standard AV works)"}`,
        `Free-cancellation window: ${room.attributes.freeCancelDays} days · Hold: ${room.attributes.conditionalHoldHours}h · Eco: ${room.attributes.ecoScore}/100`,
      ];
      for (const line of rows) {
        const li = document.createElement("li");
        li.textContent = line;
        flags.append(li);
      }

      card.append(title, price, desc, flags);
      grid.append(card);

      if (select && typeof Option !== "undefined") {
        select.append(new Option(`${room.itemName} ($${room.listPrice})`, room.itemId));
      }
    }
  }

  renderHolds() {
    const out = document.getElementById("hold-status");
    if (!out) return;
    const latest = this.store.holds[this.store.holds.length - 1];
    if (latest) {
      out.textContent = `Conditional hold ${latest.holdReference} confirmed for ${latest.itemName} on ${latest.date} (${latest.headcount} guests, ${latest.holdExpiresHours}h hold).`;
    }
  }

  bindForm() {
    const form = document.getElementById("direct-hold-form");
    if (!form) return;
    form.addEventListener("submit", (event) => {
      event.preventDefault();
      const itemId = document.getElementById("hold-room")?.value || "courtyard-studio";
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
      if (!res.ok && out) {
        out.textContent = res.reason;
      }
    });
  }
}

export const App = {
  page: new VenueApp(),
};
