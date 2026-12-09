// This vendor's negotiation desk: the only code that sees its sealed floors.
// Runs as a Vercel function on this origin; secrets come from the VENDOR_SEALED_SECRETS env var.
import { createVendorDesk } from "../vendor/pareto-arbiter/vendor-desk.js";
import { CateringStore, VENDOR_META } from "../js/store.js";

export const desk = createVendorDesk({
  role: "catering",
  vendorId: VENDOR_META.vendorId,
  quotesFor: (args) => new CateringStore().issueSealedQuotes(args),
});

export default function handler(req, res) {
  return desk.nodeHandler(req, res);
}
