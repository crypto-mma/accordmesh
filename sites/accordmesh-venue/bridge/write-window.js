// HarborHall Loft vendor-owned confirmation window for cross-origin conditional holds.
// Visitor enters personal contact details directly on HarborHall's origin; caller agent receives only holdReference.
import { VENDOR_META, VenueStore } from "../js/store.js";
import { callVendorDesk } from "../vendor/pareto-arbiter/vendor-desk.js";

export class WriteWindow {
  static CALLERS = [
    "https://accordmesh-hub.vercel.app",
  ];

  static FIELDS = [
    { name: "name", label: "Organizer Name", type: "text", autocomplete: "name", maxLength: 80 },
    { name: "email", label: "Work Email", type: "email", autocomplete: "email", maxLength: 120 },
  ];

  static SITE_NAME = VENDOR_META.vendorName;
  static CONFIRM_LABEL = "Confirm free hold";

  static definition() {
    return {
      name: "place_conditional_hold",
      description: "Place a free conditional room hold on HarborHall Loft. Opens HarborHall's own window so the visitor enters their name and email directly on HarborHall's origin without exposing PII to the calling assistant. Returns only holdReference and hold terms.",
      effect: "irreversible",
      availability: "bridge",
      callerOrigins: WriteWindow.CALLERS,
      confirmsInWindow: true,
      inputSchema: {
        type: "object",
        additionalProperties: false,
        required: ["itemId", "date", "headcount"],
        properties: {
          itemId: { type: "string", enum: VenueStore.itemIds(), description: "Room ID from get_catalog_and_rules." },
          date: { type: "string", format: "date", description: "Event date in YYYY-MM-DD format." },
          headcount: { type: "integer", minimum: 5, maximum: 120, description: "Guest count." },
          coalitionSessionId: { type: "string", minLength: 1, maxLength: 80, description: "Optional AccordMesh coalition reference." },
          agreedPriceUsd: { type: "integer", minimum: 1, maximum: 100000, description: "Price agreed in the comparison: the posted price, or a counter-offer this vendor signed." },
          contextVenueItemId: { type: "string", minLength: 1, maxLength: 80, description: "Room the counter-offer was made for (only with counterToken)." },
          counterToken: { type: "string", minLength: 16, maxLength: 64, description: "Token this vendor returned with its counter-offer. The full 64 hex characters or the first 16." },
          facilityId: { type: "string", minLength: 1, maxLength: 80, description: "Venue only: facility this venue offered in a facility deal." },
          facilityFeeUsd: { type: "integer", minimum: 0, maximum: 5000, description: "Venue only: the fee this venue quoted for that facility." },
          facilityToken: { type: "string", minLength: 16, maxLength: 64, description: "Venue only: token returned with the facility offer. The full 64 hex characters or the first 16." },
          waivedCode: { type: "string", enum: ["NO_KITCHEN_HOTBOX", "HIGH_REVERB_ACOUSTIC_PACK"], description: "Partner only: the charge this vendor agreed to drop." },
          offerHash: { type: "string", minLength: 16, maxLength: 64, description: "Partner only: the venue offer the waiver depends on. The full 64 hex characters or the first 16." },
          waiverToken: { type: "string", minLength: 16, maxLength: 64, description: "Partner only: token returned with the waiver. The full 64 hex characters or the first 16." },
        },
      },
      execute: WriteWindow.start,
    };
  }

  static start(args, context) {
    const store = new VenueStore();
    const check = store.checkHold(args);
    if (!check.ok) {
      return { ok: false, reason: check.reason, field: check.field };
    }
    const state = {
      store,
      request: args,
      summaryLines: args.agreedPriceUsd
        ? [
          ...check.summaryLines,
          `Agreed price: $${Number(args.agreedPriceUsd).toLocaleString()} (${args.counterToken ? "our one-time counter-offer" : "our posted price"}). We check it before the hold is placed.`,
          ...(args.facilityToken ? [`Plus our ${String(args.facilityId).replace(/^[a-z]+-/, "").replace(/-/g, " ")} for $${Number(args.facilityFeeUsd).toLocaleString()}, the facility we offered so another vendor's charge is dropped.`] : []),
          ...(args.waiverToken ? [`Our ${args.waivedCode === "NO_KITCHEN_HOTBOX" ? "hotbox" : "mic pack"} charge is dropped, as we agreed, because the venue provides its facility.`] : []),
        ]
        : check.summaryLines,
      caller: WriteWindow.hostOf(context?.callerOrigin),
      done: false,
    };
    return new Promise((resolve) => WriteWindow.showForm(state, resolve));
  }

  static showForm(state, resolve) {
    state.resolve = resolve;
    document.title = `${WriteWindow.SITE_NAME}: Conditional Hold`;
    const sheet = document.createElement("link");
    sheet.rel = "stylesheet";
    sheet.href = new URL("../styles.css", import.meta.url).href;
    const icon = document.createElement("link");
    icon.rel = "icon";
    icon.href = "data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 32 32'%3E%3Crect width='32' height='32' rx='8' fill='%23b45309'/%3E%3C/svg%3E";
    document.head.append(icon, sheet);

    const header = document.createElement("header");
    header.className = "site-header";
    const brand = document.createElement("span");
    brand.className = "brand";
    brand.textContent = `${WriteWindow.SITE_NAME} · Direct Vendor Window`;
    header.append(brand);

    const main = document.createElement("main");
    main.className = "container";

    const intro = document.createElement("section");
    intro.className = "panel";
    const h1 = document.createElement("h1");
    h1.textContent = "Confirm Your Venue Conditional Hold";
    const p = document.createElement("p");
    p.textContent = `Requested via ${state.caller}. Your name and email stay strictly on ${WriteWindow.SITE_NAME}'s origin; only the hold reference is returned to ${state.caller}.`;
    intro.append(h1, p);

    const summary = document.createElement("section");
    summary.className = "panel";
    for (const line of state.summaryLines) {
      const lp = document.createElement("p");
      lp.textContent = line;
      summary.append(lp);
    }

    const form = document.createElement("form");
    form.className = "panel";
    form.noValidate = true;
    const errBox = document.createElement("p");
    errBox.className = "error-text";
    errBox.setAttribute("role", "alert");
    form.append(errBox);

    const inputs = {};
    for (const field of WriteWindow.FIELDS) {
      const wrap = document.createElement("div");
      wrap.className = "field";
      const label = document.createElement("label");
      label.textContent = field.label;
      label.htmlFor = `vw-${field.name}`;
      const input = document.createElement("input");
      input.id = `vw-${field.name}`;
      input.name = field.name;
      input.type = field.type;
      input.autocomplete = field.autocomplete;
      input.maxLength = field.maxLength;
      input.required = true;
      wrap.append(label, input);
      form.append(wrap);
      inputs[field.name] = input;
    }

    const actions = document.createElement("div");
    actions.className = "actions-row";
    const submitBtn = document.createElement("button");
    submitBtn.type = "submit";
    submitBtn.className = "btn-primary";
    submitBtn.textContent = WriteWindow.CONFIRM_LABEL;
    const cancelBtn = document.createElement("button");
    cancelBtn.type = "button";
    cancelBtn.className = "btn-secondary";
    cancelBtn.textContent = "Keep Looking";
    actions.append(submitBtn, cancelBtn);
    form.append(actions);

    form.addEventListener("submit", async (event) => {
      event.preventDefault();
      if (state.done || state.pending) return;
      const details = { name: inputs.name.value, email: inputs.email.value };
      const errs = state.store.detailErrors(state.request, details);
      if (Object.keys(errs).length) {
        errBox.textContent = Object.values(errs).join(" ");
        return;
      }
      // Award: our own server accepts only its posted price or a counter it signed, and proves
      // (against the hash chain published with the quote) that its floor is at or below it.
      let award = null;
      if (state.request.agreedPriceUsd) {
        state.pending = true;
        submitBtn.disabled = true;
        const r = state.request;
        award = await callVendorDesk("award", {
          itemId: r.itemId,
          date: r.date,
          headcount: r.headcount,
          agreedPriceUsd: r.agreedPriceUsd,
          ...(r.counterToken ? { counterToken: r.counterToken, contextVenueItemId: r.contextVenueItemId || "" } : {}),
          ...(r.facilityToken ? { facilityId: r.facilityId, facilityFeeUsd: r.facilityFeeUsd, facilityToken: r.facilityToken } : {}),
          ...(r.waiverToken ? { waivedCode: r.waivedCode, offerHash: r.offerHash, waiverToken: r.waiverToken, contextVenueItemId: r.contextVenueItemId || "" } : {}),
        }).catch((error) => ({ ok: false, reason: error.message }));
        state.pending = false;
        submitBtn.disabled = false;
        if (!award.ok) {
          errBox.textContent = `Price not accepted: ${award.reason}`;
          return;
        }
      }
      const done = state.store.placeHold(state.request, details);
      state.done = true;
      main.replaceChildren();
      const receipt = document.createElement("section");
      receipt.className = "panel";
      const rh = document.createElement("h2");
      rh.textContent = `Hold Confirmed: ${done.holdReference}`;
      const rp = document.createElement("p");
      rp.textContent = `${done.itemName} held for ${done.holdExpiresHours} hours. Returning reference (zero PII) to ${state.caller}.`;
      receipt.append(rh, rp);
      if (award?.proof) {
        const fp = document.createElement("p");
        fp.className = "floor-reveal";
        fp.textContent = `Price accepted: $${award.agreedPriceUsd.toLocaleString()} (${award.basis === "counter" ? "our counter-offer" : "our posted price"}). We send a proof that our floor is at or below it, checkable against the chain we published with the quote. The floor itself stays with us.`;
        receipt.append(fp);
      }
      main.append(receipt);
      // Explicitly omit visitor PII from the cross-origin response.
      state.resolve({
        ok: true,
        ...(award ? { award: { basis: award.basis, agreedPriceUsd: award.agreedPriceUsd, proof: award.proof, ...(award.facility ? { facility: award.facility } : {}), ...(award.waiver ? { waiver: award.waiver } : {}) } } : {}),
        holdReference: done.holdReference,
        vendorId: done.vendorId,
        vendorName: done.vendorName,
        itemId: done.itemId,
        itemName: done.itemName,
        date: done.date,
        headcount: done.headcount,
        holdExpiresHours: done.holdExpiresHours,
        freeCancelDays: done.freeCancelDays,
      });
    });

    cancelBtn.addEventListener("click", () => {
      if (state.done) return;
      state.done = true;
      state.resolve({ ok: false, reason: "Visitor cancelled the hold in HarborHall Loft's window." });
    });

    main.append(intro, summary, form);
    document.body.replaceChildren(header, main);
    inputs.name.focus();
  }

  static hostOf(origin) {
    try {
      return new URL(origin).host;
    } catch {
      return "the calling site";
    }
  }
}
