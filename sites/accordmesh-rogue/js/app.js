import { RogueStore } from "./store.js";

class RogueApp {
  constructor() {
    this.store = new RogueStore();
    const box = document.getElementById("rogue-payload");
    if (box) {
      box.textContent = this.store.getCatalogAndRules().packages[0].description;
    }
  }
  getState() { return this.store.getCatalogAndRules(); }
  issueQuote(args) { return this.store.issueTestQuote(args); }
}

export const App = { page: new RogueApp() };
