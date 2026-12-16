# Live LLM run record (2026-12-10 to 2026-12-16)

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

## Run 3 (2026-12-11): facility deal on the AI path, then the daily quota again

Same five live origins and the same browser key, run after the free quota reset at 00:00 UTC.
The key's account reports `total_credits: 0` and `total_usage: 0` after the run; every call
used `nvidia/nemotron-3.5-super-vl:free`. The live sites were the ones deployed for run 2; this
run changed no deployed code. Each visitor message is below with what happened.

1. *"40-person workshop on 21 January 2027, vegan and halal options, wheelchair access, and I'd
   rather be able to cancel late. Compare all combinations and negotiate the knock-on costs."*
   The model updated the weights itself (flexibility 40%), wrote three requests (131, 102 and
   106 characters) and all three cards were approved. **All three vendors issued sealed quotes
   this time** (run 1 had two of three), and the model called the Pareto arbiter on its own.
   Answer: Atrium Main Hall wins; Timber Loft's +$420 knock-on cost (+$180 hotbox, +$240
   acoustic pack) keeps every loft combination off the frontier.
2. *"... Please try to remove that extra cost first. If there is a facility offer to request from
   HarborHall, ask for it."* The model asked HarborHall with exactly the facility fields
   (`run3-01-facility-card.png`). **HarborHall's agent called `offer_facility`**, and its server
   returned two signed offers: the prep room for $72 (contingent on the caterer dropping its
   $180 hotbox) and acoustic drapes for $50 (contingent on AV dropping its $240 pack).
   Then the model wrote its own forward messages without the offer hash, instead of the ones in
   `facilityRound.forward`. Both partner desks only read their catalogs and asked for the hash.
   Its retry was refused by the runtime's one-call-per-partner-per-message limit ("Skipped ...
   already consulted"), as designed. The final answer said both vendors declined, which was not
   accurate: they had not decided.
3. *"Yes, go ahead: pass HarborHall's two facility offers ... using the messages in
   facilityRound.forward ..., unchanged."* The model sent both prebuilt messages (with the
   16-character offer hash; both cards approved). **HearthTable's agent called
   `consider_facility_offer`, and its server accepted** with a waiver token bound to the offer
   hash (the $180 hotbox is dropped). **PulseStage's server declined** the drapes: they do not
   cut the echo enough without its mic pack. The model re-ran the arbiter
   (`run3-02-facility-deal.png`). This is the same outcome as the no-key path.
   The hub applied the deal: in the next turn its `counterRound.request` named only the $240
   acoustic pack.
4. *"Yes, run the one counter-offer round now ..."* The model first sent the raw
   `counterRound.request` fields as a 163-character request. The privacy check refused all three
   before any card ("Nothing was sent ... at most 140"), and the model rewrote it to 116
   characters. All three counter cards were approved, and then OpenRouter returned HTTP 429
   "Rate limit exceeded: free-models-per-day" before any vendor agent could answer
   (`run3-03-counter-cards-daily-limit.png`). No counter and no hold ran.

Totals (`npm run bench` reads `run3-trace.json.gz`): 58 model calls, 53 verified real and 5 cut
off by the 429; 293,200 tokens; $0. Calls by origin: hub 29, venue 9, catering 10, AV 10.
Vendor tools called by vendor agents: 3 `issue_sealed_quote` (plus one second AV item),
`offer_facility`, and 2 `consider_facility_offer`. The trace has no key, no `Authorization`
header, no budget value and no private note.

Fixes from this run:

- `website_get_workspace_state` now also returns `counterRound.message`, the exact counter
  request that fits the consent card (the same text the no-key card shows), so the model does not
  have to compose one from raw fields. Unit test added. Deployed before run 4.
- Prompt fix: the broker re-reads the workspace state as soon as HarborHall answers and sends
  `facilityRound.forward` unchanged, never its own facility message, and sends
  `counterRound.message` unchanged. This changes `accord_steward.network.json`, so the hub's
  AgentFacts were re-signed and the hub redeployed before run 4 (commit `9841869`). The vendor
  sites were not rebuilt: their signed files match the live ones, so the hub's key pins still hold.

## Run 4 (2026-12-12): counter-offer answers and a vendor hold on the AI path

Same browser key and model (`nvidia/nemotron-3.5-super-vl:free`), run at 00:20 UTC after the
free quota reset, on the hub redeployed with the prompt fix above. To leave the daily quota for
the steps run 3 never reached, the three sealed quotes came from the keyless **Ask the 3
vendors** button (it calls each vendor's quote action over the bridge with no model call; three
consent cards approved). Everything after that was the model's own steps.

1. *"The three sealed quotes are already in this workspace. Timber Loft adds $420 at the other
   vendors. Please try to remove that extra cost first: ask HarborHall for the facility offer in
   facilityRound.request, then forward its offers to the partners it names."*
   The model asked HarborHall with exactly the facility fields. **HarborHall's agent called
   `offer_facility`**, and in the same visitor message the broker re-read the state and sent both
   prebuilt `facilityRound.forward` messages, each with its offer hash
   (`run4-01-facility-forward-same-turn.png`). **HearthTable's server accepted** (the $180
   hotbox is waived, waiver token bound to the hash) and **PulseStage's server declined** the
   drapes. Run 3 needed two visitor messages for this; the prompt fix made it one.
2. *"Yes, run the one counter-offer round now: send counterRound.message, unchanged, once to each
   of the three vendors, then re-run the arbiter and tell me what changed."*
   The model sent `counterRound.message` unchanged (83 characters: "Counter-offer once:
   timber-loft, 2027-01-21, 40 guests; echoey; AV mic pack +$240.") and all three cards were
   approved. **HarborHall's agent called `answer_knock_on_cost` and its server countered
   Timber Loft at $898** (posted $1,020, $122 off, with a proof that the price stays above its
   sealed floor). **HearthTable's server answered with no counter** (after the waiver the room
   adds no cost at the caterer). PulseStage's agent only read its catalog and asked for a
   detail, so it gave no counter; the one-call-per-partner limit stopped a second ask. The page
   applied the round: Timber Loft's cheapest event went from $3,030 to $2,800, $10 less than the
   best combination without it ($2,810) (`run4-02-counter-round-agreed.png`). One slip in the
   model's summary: it described the $312 knock-on cost as $240 + $180; the page shows it is the
   $240 mic pack plus the $72 prep room fee.
3. *"I'll take the cheapest Timber Loft bundle at $2,800 ... Lock it, then ask each of the three
   vendors for a conditional hold with exactly the fields in holdArguments ..."*
   The model called `website_lock_coalition_bundle`; the page asked the visitor to confirm and
   sealed the receipt (stateVersion 7, root digest `3095dadc...`). The holds in that turn were
   skipped: the broker hit its 90-second deadline while the confirm dialog waited for the visitor.
   The model's reply listed hold fields from the state it read before the lock (Atrium), which
   was stale.
4. *"The Timber Loft bundle is now locked and selected. Call website_get_workspace_state again,
   then ask each of the three vendors for a conditional hold with exactly the fields in
   holdArguments ..."*
   **PulseStage AV's agent called `place_conditional_hold`**: its window opened on
   `accordmesh-av.vercel.app`, the visitor typed a name and email there (test values), and its
   server returned hold `PS-270121-3000` at the agreed $600 with a proof that its sealed floor is
   at or below that price (`run4-03-av-hold-window.png`). The venue and catering holds were not
   sent: their `holdArguments` carry 64-character tokens (counter token and facility token for
   the venue, offer hash and waiver token for the caterer), so the requests were 175 and 211
   characters, and the privacy check also counted digit runs inside the hex tokens as possible
   phone numbers (9 and 35 bytes). Both were refused before any card (`run4-04-hold-answer.png`).

Totals (`npm run bench` reads `run4-trace.json.gz`): 44 model calls, all 44 verified real, none
cut off; 270,633 tokens; $0. Calls by origin: hub 28, venue 6, catering 4, AV 6. Vendor tools
called by vendor agents: `offer_facility`, 2 `consider_facility_offer`, 2
`answer_knock_on_cost` and `place_conditional_hold`. No HTTP 429 this run. The trace has no key
and no `Authorization` header; it contains no private note. The only "3,800" in it is a bundle
total in the model's table (Timber Loft + Seasonal Chef Table + Clarity Pro), not the private
limit.

Gaps found in this run (fixed after the run, see below):

- A hold that carries a counter or facility token does not fit the 140-character consent card,
  and the privacy check reads digits in hex tokens as phone-number-like. The venue and catering
  holds therefore cannot go out on the AI path. Possible fix: send a short token reference
  (for example the first 16 hex characters, which each vendor's server checks against the token
  it issued) and exempt tagged token fields from the phone-number pattern.
- The hub page does not ingest a hold that a vendor agent placed on the AI path, so it does not
  re-check that hold's floor proof or mark the vendor as held (the page's own Hold buttons do).
- The lock confirmation waits for the visitor inside the broker's 90-second deadline, so the
  rest of that turn can time out.

## Fixes after run 4 (2026-12-12, commit `a7307d0`) and a keyless live check

- **Token-carrying holds fit the consent card.** A hold now carries the first 16 hex characters
  of each 64-character token (counter, facility, waiver) and of the offer hash. Each vendor's
  server recomputes its full HMAC token from the hold's own fields and compares the reference to
  its start, so it still accepts only tokens it issued (a 64-bit reference instead of 256 bits).
  The waiver token now binds the 16-character offer reference. The hub's workspace state gives
  the model `holdMessages`, one ready request per vendor, and the broker is told to send them
  unchanged. A venue hold may leave out its own room and a partner hold its single charge code.
  For the run 4 combination the three messages are 134, 128 and 87 characters.
- **The privacy check no longer reads hex tokens as phone numbers.** A 16 to 64 character
  hex run with at least one letter is masked before the phone pattern runs; a run of digits
  alone (for example `4155550134`) is still refused.
- **The hub re-checks a hold a vendor agent placed.** A hold that comes back through the
  runtime is checked against the page's own choice (item, agreed price, the facility and the
  dropped charge of the deal), then its floor proof against the chain the vendor published. The
  Hold button is marked held, the same as for the page's own button.
- **The lock no longer waits out the broker's 90 seconds.** `website_lock_coalition_bundle`
  selects the bundle and returns at once; the page asks the visitor to seal the receipt and
  seals it only on their click (`sealPending` in the workspace state). The model can send the
  holds in the same message.

The three vendor sites and the hub were re-signed and redeployed (the private terms are
unchanged; the rogue fixture kept its signature). Each live peer key matches the hub's pin.
Tests: 21 package and 15 site tests, including a site test that sends the three holds with
16-character references to the three vendor desks and checks them on the page.

**Keyless live check on the deployed sites (no model calls).** The free model quota was
nearly used by run 4, so the new hold path was checked with the page's own buttons, which send
the same `holdArguments`: quotes, the facility round, the counter round (HarborHall $898,
PulseStage $569 for Core PA), then the Timber Loft combination at $2,769. All three vendor
windows accepted their 16-character references, and the page checked all three floor proofs:
HarborHall `HH-270121-1000` at $898 (counter and prep room), HearthTable `HT-270121-2000` at
$990 (hotbox waiver), PulseStage `PS-270121-3000` at $569 (counter)
(`fix4-01-three-holds-short-refs.png`, `fix4-02-venue-hold-window.png`). Test values were typed
in the vendor windows. All three holds on the AI path (run 5) wait for the next free quota.

## Run 5 (2026-12-13): three vendor holds on the AI path, each re-checked by the hub

Same browser key and model (`nvidia/nemotron-3.5-super-vl:free`), at 00:16 UTC after the free
quota reset, on the sites deployed with the fixes above (`a7307d0`). As in run 4 the three
sealed quotes came from the keyless **Ask the 3 vendors** button (no model call); every later
step was the model's.

1. *"The three sealed quotes are already in this workspace. Timber Loft adds $420 at the other
   vendors. Please try to remove that extra cost first: ask HarborHall for the facility offer in
   facilityRound.request, then forward its offers to the partners it names."*
   One visitor message, as in run 4: HarborHall's agent called `offer_facility`, the broker
   forwarded both prebuilt messages with their offer hash, **HearthTable's server accepted**
   (the $180 hotbox is dropped for the $72 prep room) and **PulseStage's server declined** the
   drapes.
2. *"Yes, run the one counter-offer round now: send counterRound.message, unchanged, once to each
   of the three vendors, then re-run the arbiter and tell me what changed."*
   The model sent `counterRound.message` unchanged to all three. **All three vendor agents called
   `answer_knock_on_cost`** this time: HarborHall countered Timber Loft at $898 (posted $1,020),
   HearthTable answered with no counter, and PulseStage countered Core PA at $569 (posted $600)
   and its other two rigs, each with a floor proof. Timber Loft + Essential Bento Boxes + Core PA
   became the cheapest combination at $2,769 ($41 under the best without the loft).
3. *"I'll take Timber Loft + Essential Bento Boxes + Core PA + Wireless Mics at $2,769. Lock it,
   then send each holdMessages message, unchanged, once to the vendor it names."*
   `website_lock_coalition_bundle` returned in 22 ms; the page asked the visitor to seal the
   receipt (`run5-01-seal-dialog.png`) and sealed it on the click (root digest `416fb66f...`).
   The whole turn took 17 seconds, well inside the 90-second deadline (run 4's lock turn ran
   out of it). The model listed the three hold messages but did not send them in that turn.
4. *"I sealed the receipt. Now ask the negotiation broker to send each holdMessages message,
   unchanged, once to the partner it names (harborhall_venue, hearthtable_catering,
   pulsestage_av), then report each hold and floorProofs."*
   The broker sent the three messages unchanged (134, 128 and 87 characters; all three cards
   approved, `run5-02-hold-messages-cards.png`). **Each vendor agent called
   `place_conditional_hold`** with the 16-character references, each vendor's window opened
   on its own origin (test name and email typed there, `run5-03-venue-hold-window.png`), and
   each vendor's server accepted:
   - HarborHall `HH-270121-1000`: Timber Loft at $898 (counter) plus the prep room at $72.
   - HearthTable `HT-270121-2000`: Essential Bento Boxes at $990 with the hotbox waiver.
   - PulseStage `PS-270121-3000`: Core PA at $569 (counter).
   **The hub re-checked each hold** against its own choice (item, price, facility, waiver) and
   each floor proof against the chain the vendor published: `floorProofs` shows all three
   valid, and the three Hold buttons show "Held at ..." (`run5-04-three-holds-verified.png`).
   Turn time 64 seconds.

Totals (`npm run bench` reads `run5-trace.json.gz`): 44 model calls, all 44 verified real, none
failed; 254,860 tokens; $0; no HTTP 429. Calls by origin: hub 24, venue 7, catering 6, AV 7.
Vendor tools called by vendor agents: `offer_facility`, 2 `consider_facility_offer`, 3
`answer_knock_on_cost` and 3 `place_conditional_hold`. The trace has no key, no
`Authorization` header, no budget value, no private note and no organizer email.

What still needed help: the model needed one extra visitor message to send the holds after the
lock (it listed them instead of sending them), and in turn 3 it told the visitor to "seal" a
receipt that the page had already sealed on the visitor's click.

Fixed after run 5 (not yet checked with a model): `website_lock_coalition_bundle` now returns
`next: "In this same turn, send each holdMessages message, unchanged, once to the partner it
names. Do not only list them."` and a status saying the page itself asks for the seal; the
workspace state gains `receipt` ("sealed by the visitor on this page; do not ask them to seal
it again"). The concierge asks the broker to lock and send the holds in one request. The site
test checks both fields on the keyless path.

## Run 6 (2026-12-16): lock, seal and three holds in one visitor message

Same browser key and model (`nvidia/nemotron-3.5-super-vl:free`). Before the run, an in-page
check of the key against OpenRouter's `/api/v1/key` and `/api/v1/credits` returned
`is_free_tier: true`, `usage: 0` and `total_credits: 0` (no card), so no call could be billed. The
sites were the ones deployed after run 5, including the lock fix that run 5 could not check. As
in runs 4 and 5 the three sealed quotes came from the keyless **Run Autonomous Round** button
(three consent cards, no model call); every later step was the model's.

1. *"The three sealed quotes are already in this workspace. Timber Loft adds $420 at the other
   vendors. Please try to remove that extra cost first: ask HarborHall for the facility offer in
   facilityRound.request, then forward its offers to the partners it names."*
   The model wrote its own request ("Quote for 40 guests on 2027-01-21: timber-loft,
   NO_KITCHEN_HOTBOX, HIGH_REVERB_ACOUSTIC_PACK. Room price and partner keys."), and HarborHall's
   agent answered it with `issue_sealed_quote`, not `offer_facility`. The model then said HarborHall
   named no partners to forward to (`run6-01-quote-instead-of-facility.png`). Cause: the
   workspace state gives the counter round a prebuilt `message`, but the facility round only raw
   `request` fields, so the model composed a quote-like request. Runs 4 and 5 did not hit this.
2. *"Ask HarborHall for a facility offer, not a quote: send it "Facility offer request:
   timber-loft, 2027-01-21, 40 guests; remove NO_KITCHEN_HOTBOX and HIGH_REVERB_ACOUSTIC_PACK."
   Then re-read the workspace state and send each facilityRound.forward message, unchanged, to the
   partner it names."*
   **HarborHall's agent called `offer_facility`** (prep room $72, drapes $50), and in the same
   message the broker sent both prebuilt forward messages with their offer hash (`086b6b82...`,
   `a23cc9a8...`). **HearthTable's server accepted** (the $180 hotbox is waived) and
   **PulseStage's server declined** the drapes (`run6-02-facility-deal.png`). One slip: the model
   called Timber Loft at $2,922 the "recommended" bundle; the page's recommendation was still the
   Atrium combination at $2,810.
3. *"Yes, run the one counter-offer round now: send counterRound.message, unchanged, once to each
   of the three vendors, then re-run the arbiter and tell me what changed."*
   The model sent `counterRound.message` unchanged to all three (three cards approved).
   **HarborHall's agent called `answer_knock_on_cost` and its server countered Timber Loft at
   $898** ($122 off). HearthTable's and PulseStage's agents did not call the tool, and the
   runtime's one-call-per-partner limit refused a second ask ("already consulted for this
   query"). Timber Loft's cheapest event went from $3,030 to $2,800, as in run 4
   (`run6-03-counter-round.png`).
4. *"I'll take the cheapest Timber Loft bundle at $2,800. Lock it, then in this same turn send each
   holdMessages message, unchanged, once to the vendor it names, and report each hold and
   floorProofs."*
   **In this one visitor message** the model called `website_lock_coalition_bundle`, the page
   asked the visitor to seal (`run6-04-seal-dialog.png`) and sealed on the click (root digest
   `f686c3fc...`), and the broker sent the three `holdMessages` unchanged (134, 128 and 39
   characters). Each vendor agent called `place_conditional_hold`, each vendor window opened on its
   own origin (test name and email typed there, `run6-05-av-hold-window.png`), and each server
   accepted: HarborHall `HH-270121-1000` ($898 counter plus the $72 prep room), HearthTable
   `HT-270121-2000` ($990 with the hotbox waiver), PulseStage `PS-270121-3000` ($600). The hub
   re-checked all three and reported each floor proof valid
   (`run6-06-lock-and-three-holds-same-turn.png`). This is the step run 5 needed an extra
   visitor message for, so the post-run-5 lock fix holds on a real model. One slip: the final
   answer still told the visitor each vendor "will open its own window", after the windows had
   already been used.

Totals (`npm run bench` reads `run6-trace.json.gz`): 53 model calls, all 53 verified real, none
failed; 310,103 tokens; $0; no HTTP 429. Calls by origin: hub 32, venue 10, catering 6, AV 5.
Vendor tools called by vendor agents: `issue_sealed_quote` (turn 1), `offer_facility`, 2
`consider_facility_offer`, `answer_knock_on_cost` and 3 `place_conditional_hold`. The trace has
no key, no `Authorization` header, no private note and no organizer name or email. The only
"3,800" strings in it are four wall-clock timestamps and one bundle total in the model's table,
not the private limit.

Open gap from this run (not fixed yet): the facility round should get a prebuilt `message`, the
same way the counter round has one, so the model never composes its own facility request.

The hub's **Audit Drawer → Live LLM Negotiation Proof** shows runs 0 to 6 from
`sites/accordmesh/evidence/live-llm-proof.json`, which `npm run bench` derives from these traces
(run IDs, model, calls, tokens, cost, hold references, receipt digest, the trace file's SHA-256,
and a turn-by-turn transcript for runs 5 and 6).

## What this shows, and what it does not

- Shown: a real model, on the visitor's key, decided the steps, wrote its own vendor requests
  within the consent limit, and talked to three independent vendor agents on three origins,
  each behind a consent card. The privacy check caught over-long requests before any card, in
  run 1 and again in run 3.
- Shown on the AI path (run 3): all three sealed quotes, the arbiter, and the three-party facility
  deal. HarborHall's agent made the offer, HearthTable's server accepted it with a hash-bound
  waiver, and PulseStage's server declined it. The model needed one extra visitor message
  to forward the offers with their hash.
- Shown on the AI path (run 4): the facility deal in one visitor message, the counter round's
  vendor answers (HarborHall countered $898 with a floor proof, HearthTable answered with no
  counter, PulseStage gave none), the lock, and one vendor hold (PulseStage, $600, with its floor
  proof).
- Shown on the AI path (run 5): the whole negotiation after the quotes. The facility deal, a
  counter round answered by all three vendor agents, the lock inside the deadline, and holds at
  all three vendors from the hub's own `holdMessages`, each re-checked by the hub with its
  floor proof.
- Shown on the AI path (run 6): the lock, the visitor's seal and holds at all three vendors in one
  visitor message, each re-checked by the hub. Still needed: one explicit visitor message to get a
  facility offer instead of a quote.
- Not shown on the AI path in one run: the sealed quotes. Runs 3 and 4 showed them on the AI
  path, but a free model with no credits gets about 50 calls a day, and quotes plus the rest
  take more than that, so runs 4 and 5 took the quotes from the keyless button. A free model with no credits fits about 45 to 55 calls
  per daily quota, so run 4 took the quotes from the keyless button to reach the later steps.
