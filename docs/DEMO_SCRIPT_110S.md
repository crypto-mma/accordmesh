# AccordMesh demo video script and voice-over guide (1:52, entrant's own voice)

> **Mandatory Devpost rule:** Devpost's challenge overview states the video **"must include the Entrant explaining the Project (not AI generated)"**.
> The local exported video masters (`accordmesh-final-1080p.mp4` and `accordmesh-final-1080p-nocaps.mp4`, kept outside git) currently have **silent audio and no voice**. They are **not submittable** until JD records his own voice-over on top of `accordmesh-final-1080p-nocaps.mp4`, uploads the narrated cut publicly to YouTube, and replaces `<INSERT_FINAL_YOUTUBE_URL>` in `README.md` and `docs/DEVPOST_SUBMISSION_DRAFT.md`.

## Submission media and specs
- **Voice-over base (local outside git; 1:52, 112.4 s, 1920x1080, 30 fps, H.264 High, silent AAC):** `accordmesh-final-1080p-nocaps.mp4`
- **Captioned preview (local outside git; same 1:52 cut with burned English captions):** `accordmesh-final-1080p.mp4`
- **English captions (tracked; 16 cues, matches both MP4s):** `docs/media/accordmesh-final-1080p.en.srt`
- **Devpost 3:2 thumbnail (tracked):** `docs/media/thumbnail-1800x1200-3x2.png`
- **Architecture card (tracked; used at 1:41 to 1:47):** `docs/media/architecture-1920x1080.png`
- **Final YouTube link placeholder:** `<INSERT_FINAL_YOUTUBE_URL>`

## Rules to respect
- **Under 2:00:** this cut is **1:52** (112.4 s).
- **Entrant's own voice (no AI voice):** JD narrates in English at natural pace.
- **Honest mode labelling:**
  - `0:00 to 0:07.8` is labelled *"AI-generated scene (Veo 3.1) · not a product shot"*.
  - `0:07.8 to 0:25.6` is labelled *"Real model run · 10 Dec 2026 · screenshots of the live site"* (Run 1: 27 verified real model calls on `nvidia/nemotron-3.5-super-vl:free`, 149,223 tokens, $0; all 3 consent cards approved and all 3 vendor agents answered; 2 of 3 registered quotes before the prompt fix in `f859c8c`; Run 2 hit OpenRouter's free daily limit).
  - `0:25.6 to 1:40.3` is labelled *"Live sites · no-key path · recorded 2026-12-10 05:39 UTC"* (deterministic no-key cross-origin mode, 0 LLM calls; numbers verified by `npm run bench` and live E2E).
- **No third-party trademarks or copyrighted music:** no music; the third-party model-name badge is cropped out of the model-run frames; the Veo speaker mark was removed.
- **Public YouTube hosting:** upload the narrated cut as Public and paste the URL into Devpost, `README.md`, and `docs/DEVPOST_SUBMISSION_DRAFT.md`.

## Shot list and voice-over guide (1:52 cut)

| Time | Shot (in `accordmesh-final-1080p-nocaps.mp4`) | Voice-over / SRT cues (read naturally in JD's own voice) |
|---|---|---|
| 0:00 to 0:07.8 | **AI hook (labelled Veo 3.1):** empty brick loft with one long table; hotbox rolls in from left, speaker from right, acoustic curtain from back. | *"The cheapest room has no kitchen, and its brick walls echo. So the caterer and the AV crew each add a charge for it."* |
| 0:07.8 to 0:25.6 | **Real model run (labelled screenshots, 2026-12-10):** visitor's plain-text request, pending consent card written by the model, then all three consent cards allowed (`docs/evidence/live-llm-run/`, Run 1: 27 calls, $0). | *"With your own model connected, you describe the event in plain words. The model writes each vendor request itself. Nothing is sent until you allow its card. In this run all three cards were allowed, and each vendor's agent answered from its own site."* |
| 0:25.6 to 0:48.3 | **Live hub (no-key path):** hero -> 3 consent cards (115/140 chars, 0 B budget/notes/key) -> all 3 origins answer, pinned signatures verified. | *"Recorded live, no key: the same vendor calls, run on a fixed script. One consent card per vendor site, with the exact request: 0 bytes of budget, notes, or key. All three answered from their own sites, each signature checked."* |
| 0:48.3 to 0:59.6 | **The catch and Pareto chart:** Timber Loft makes the event $3,030 ($220 more than Atrium's $2,810) -> all 27 combinations ranked by deterministic code. | *"The catch: the cheapest room makes the event $3,030, $220 more than the Atrium's $2,810. All 27 combinations, ranked by code, not by a model."* |
| 0:59.6 to 1:19.0 | **Negotiate (no-key path):** facility consent card -> counter consent card ($240 mic pack) -> step 3 (caterer drops $180 hotbox for venue's $72 prep room; 1 offer declined). | *"Negotiate. First: can the venue offer something that removes the other vendors' charges? Then one counter-offer on what is left: the AV crew's $240 mic pack. The caterer drops its $180 charge for the venue's $72 prep room. One offer is declined."* |
| 1:19.0 to 1:27.0 | **One answer (Step 4):** Atrium recommended at $2,810 (5-day cancel); Timber Loft $41 cheaper (3-day cancel). | *"One answer: the Atrium, $2,810. The loft is now $41 cheaper, but only 3 days to cancel."* |
| 1:27.0 to 1:40.3 | **"Each offer, and the proof that came with it":** server-to-server offer verification + venue counter $1,020 to $898 with floor range proof ($700 to $898). | *"The caterer's server checked the venue's offer with the venue's own server before agreeing. Each counter comes with a proof: the venue's floor is between $700 and $898, never the floor itself."* |
| 1:40.3 to 1:47.0 | **Architecture card** (`docs/media/architecture-1920x1080.png`): 5 origins, consent cards, vendor `/api/negotiate` servers, `pareto-arbiter`, unlisted rogue origin (0 requests). | *(Optional brief wrap)* *"Five independent origins, deterministic arithmetic in your browser, vendor floors sealed on each vendor's own server, and the unlisted origin gets zero requests."* |
| 1:47.0 to 1:52.4 | **End card:** AccordMesh, `accordmesh-hub.vercel.app`, `github.com/crypto-mma/accordmesh`, and mode disclosure. | *"AccordMesh is MIT licensed and live at accordmesh-hub.vercel.app."* |

## Optional live-recording shots (not in the 1:52 cut)
If JD later records an extended or refreshed cut (staying under 2:00):
- **Moving real-model run:** after the OpenRouter free daily quota resets (`2026-12-11 09:15 KST` planned run), record one live full-loop assistant run and replace the `0:07.8 to 0:25.6` stills segment (crop out the third-party model badge).
- **Vendor hold window and receipt tamper check:** clicking a Timber Loft card -> Hold -> confirming on HarborHall's own window so AccordMesh never sees organizer PII, showing the floor proof on return, and running the 1-byte receipt tamper test.
- **Runtime safety stops:** opening *How it is verified* and clicking *Check the runtime's safety stops* to show the 4 official runtime refusals and 0 rogue requests.

## Pre-upload checklist
- [ ] JD's own English voice-over recorded onto `accordmesh-final-1080p-nocaps.mp4` (no AI voice).
- [ ] Total length under 2:00 (1:52 target).
- [ ] No API key, email, personal data, or third-party trademarks visible.
- [ ] English captions uploaded (`docs/media/accordmesh-final-1080p.en.srt`) and synced on YouTube.
- [ ] YouTube video set to **Public**; `<INSERT_FINAL_YOUTUBE_URL>` replaced in `README.md` and `docs/DEVPOST_SUBMISSION_DRAFT.md`.
