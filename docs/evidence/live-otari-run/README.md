# Mozilla Otari integration and endpoint verification (2026-12-13)

Sanitized record of verifying AccordMesh against Mozilla Otari (`https://api.otari.ai/api/v1`) using account `jdaiaiaiai@gmail.com`. No API key, `Authorization` header value, or organization UUID is stored in this directory.

Full multi-agent negotiation runs (Runs 1 to 5: sealed quotes, facility deal, counter-offer round, receipt lock, and three vendor holds) were executed on OpenRouter's free tier (`docs/evidence/live-llm-run/README.md`). This record documents Otari endpoint compatibility, live browser CSP verification, the initial smoke completion, and the `$0.00`-balance billing gate encountered afterward.

## Verified results (`probe-summary.json`)

1. **Authenticated model discovery (`GET https://api.otari.ai/api/v1/models`):** HTTP 200 (`1,443 ms`), returning **370 models**, including **181 tool-capable chat models**. AccordMesh's published default `alibaba/qwen3.8-flash` (`$0.09/$0.28` per 1M tokens) and `openai/gpt-oss-120b` (`$0.09/$0.47` per 1M tokens) both advertise `tools`, `tool_choice`, `response_format`, and `reasoning`.
2. **Browser CORS preflight (`OPTIONS https://api.otari.ai/api/v1/chat/completions`):** HTTP 200 from origin `https://accordmesh-hub.vercel.app` with `access-control-allow-origin: *`, `access-control-allow-methods: GET, POST, OPTIONS`, and `access-control-allow-headers: authorization,content-type`.
3. **Initial smoke completion (`POST https://api.otari.ai/api/v1/chat/completions`):** `chatcmpl-832c16fd52cef76d` on `openai/gpt-oss-120b` completed with **86 total tokens** at **`$0.000014`**. Because `max_tokens` was tight, the budget was consumed by reasoning tokens and assistant `content` came back `null`.
4. **Live browser CSP and UI verification on `https://accordmesh-hub.vercel.app/`:** Pasting the Otari key into AI model settings auto-detected router `https://api.otari.ai/api/v1` and model `alibaba/qwen3.8-flash` and revealed the "Manage this key on Otari" link. Under the hub's restrictive Content-Security-Policy, the browser issued `GET /api/v1/models` (HTTP 200) and `POST /api/v1/chat/completions` (HTTP 402) with **0 CSP errors**, **0 key leakage in DOM**, and **0 requests sent to any vendor origin**.
5. **Post-balance `POST /api/v1/chat/completions` probes:** With account balance at `$0.00`, calls to `alibaba/qwen3.8-flash`, `openai/gpt-oss-120b`, and even `$0.00`-priced `ternary-bonsai-27b` all returned **HTTP 402 (`insufficient_funds`)**.

## Developer feedback for Otari

Allowing `$0.00`-priced models (such as `ternary-bonsai-27b`) to run at a `$0.00` balance, or auto-granting a small starter credit on signup, would let developers run a first end-to-end agent smoke test before adding billing instead of hitting HTTP 402 `insufficient_funds`. On `openai/gpt-oss-120b`, documenting how `max_tokens` is shared with reasoning tokens (which left `content` `null` on our 86-token smoke call `chatcmpl-832c16fd52cef76d`) would also save debugging time for browser-native OpenAI-compatible clients.
