# Live LLM run record (2026-12-10)

Real agent conversations on the five live origins, with a real model, not the no-key script.
The OpenRouter key was created through the site's own **Connect with OpenRouter** sign-in
(OAuth with PKCE). It is stored only in that browser for `accordmesh-hub.vercel.app` and is
not in this repository, in the trace or in any Vercel setting. The account has no credits
and no card; every call used a free model and cost $0.

## Run 0: default free model rate-limited

- Model: `google/gemma-4-31b-it:free` (the site's default for a connected OpenRouter key).
- Result: OpenRouter returned HTTP 429 "Provider returned error" twice. The panel showed the
  error and sent nothing to any vendor. Screenshot: `run0-429-free-model-limit.png`.
- Switched the model in ⚙ AI model settings to `nvidia/nemotron-3.5-super-vl:free`.

## Run 1: first try found a real bug (fixed and redeployed)

The model wrote vendor requests longer than the 140-character consent preview. The hub's
privacy check refused them before any card was shown (correct), but returned "decline", so
the runtime told the model *"The user declined"* and the model reported that all three
vendors had been declined by the visitor, which was false.

Fix (`sites/accordmesh/site.js`): the consent hook now throws a reason the model can act on
("Nothing was sent to X: it is N characters and the consent card shows at most 140 …
rewrite it and call this partner again"). The runtime turns that into a tool error and frees
the call, and the message never repeats the private value. The negotiation broker's
instructions now give a 121-character example request. Unit test added.

## Run 1 (after the fix): real three-vendor conversation

Visitor message: *"40-person workshop on 21 January 2027, vegan and halal options, wheelchair
access, and I'd rather be able to cancel late. Compare all combinations and negotiate the
knock-on costs."*

- 27 model calls, all `nvidia/nemotron-3.5-super-vl:free` via `openrouter.ai`, each marked
  `verifiedReal: true` by the runtime (the provider's response names the model). 149,223
  tokens, $0. Calls by origin: hub 13, venue 6, catering 5, AV 3. Each vendor's network ran
  in the visitor's browser on the visitor's key.
- The model wrote its own requests; all three fit the consent card and were approved:
  - HarborHall Loft: "Quote 40 guests 2027-01-21: wheelchair access, rooms, prices, coupling rules."
  - HearthTable Kitchen: "Quote 40 guests 2027-01-21: vegan+halal menus, prices, hotbox coupling rules."
  - PulseStage AV: "Quote 40 guests 2027-01-21: AV rigs, live captions, prices, acoustic pack coupling rules."
  Screenshot: `run1-02-consent-card.png`.
- Venue and AV agents called `issue_sealed_quote`; the hub registered their quotes. The
  catering agent read its catalog but never called `issue_sealed_quote`, so its quote did not
  register; the broker's second ask was correctly refused by the runtime's one-call-per-query
  limit. The final answer listed all three vendors' prices and the +$180 / +$240 coupling
  rules, said catering was not registered, and asked to retry, instead of inventing a
  frontier. Screenshot: `run1-03-answer.png`.
- Fix: each vendor's quote agent is now told to always call `issue_sealed_quote` when asked
  for prices (a catalog read alone does not count). Rebuilt, `npm run verify` passed, all five
  sites redeployed.
- Trace: `run1-trace.json.gz` (the runtime's own export; 1,709 events; no key, no
  Authorization header, no budget value, no private note).

## Run 2: stopped by the free daily quota

Same request on the redeployed sites. The model wrote three new requests (114, 102 and 96
characters) and all three consent cards were approved. Mid-run OpenRouter returned HTTP 429
"Rate limit exceeded: free-models-per-day": an account with no credits gets a small daily
quota of free-model requests, and run 1 plus run 2 used it up. Screenshot:
`run2-free-daily-limit.png`.

## What this shows, and what it does not

- Shown: a real model, on the visitor's key, decided the steps, wrote its own vendor requests
  within the consent limit, and talked to three independent vendor agents on three origins,
  each behind a consent card. The privacy check caught over-long requests before any card.
- Not yet shown on the AI path: the facility deal, the counter round and a hold. Those ran
  live only on the no-key path (live E2E). A free model with no credits cannot finish the full
  flow inside the daily quota.
