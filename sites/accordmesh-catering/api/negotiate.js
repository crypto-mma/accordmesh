// This vendor's negotiation desk: the only code that sees its sealed floors.
// Runs as a Vercel function on this origin; secrets come from the VENDOR_SEALED_SECRETS env var.
import { createVendorDesk, venueOfferFetcher } from "../vendor/pareto-arbiter/vendor-desk.js";
import { CateringStore, VENDOR_META } from "../js/store.js";

export const desk = createVendorDesk({
  role: "catering",
  vendorId: VENDOR_META.vendorId,
  // The venue whose facility offers this desk will check, server to server. Fixed here, never
  // taken from a request; VENUE_DESK_ORIGIN only points local development at 127.0.0.1.
  fetchVenueOffer: venueOfferFetcher(globalThis.process?.env?.VENUE_DESK_ORIGIN || "https://accordmesh-venue.vercel.app"),
  quotesFor: (args) => new CateringStore().issueSealedQuotes(args),
});

export default function handler(req, res) {
  return desk.nodeHandler(req, res);
}
