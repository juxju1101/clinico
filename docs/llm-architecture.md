# LLM architecture: one provider per concern

Written for: everyone building a B task (B2 generation, B5 and B11 reuse, B7 disclosure tracking, B9 interview simulation, B10 contradiction checks) and anyone reviewing them.

**Decision (updated 2026-11-28):** every text-based LLM operation in the patient engine goes through one shared, server-side client layer (`src/modules/llm/`). The provider is chosen by `LLM_PROVIDER`:

- **`deepseek` (default):** `deepseek-flash` with thinking off.
- **`gemini` (alternative):** kept working and tested.

**OpenAI is reserved for the voice agent** (realtime voice). The OpenAI voice code is not modified, reused or interfered with.

**Why the switch.** On the free tier, Gemini calls waited 10 to 60 seconds before the first byte and hit HTTP 429 quota errors, so live generation often never completed. A DeepSeek call answered in under a second. Billing for Gemini was declined.

**DeepSeek specifics.** DeepSeek offers JSON mode (`response_format: json_object`) but rejects schema-enforced output (`json_schema` returns "unavailable"). The client therefore appends the compact response schema to the system message. The system message is identical for every request, so DeepSeek's automatic prefix cache can reuse it, and hits are reported as `cachedTokens`. The output limit is 65,536 tokens (accepted by the API). `finish_reason: "length"` is mapped to `MAX_TOKENS`, so cut-off answers are handled the same way as with Gemini. The task validator stays the authority on every answer.

*The sections below were written for Gemini. They still apply to the shared layer: one client per task call, the shared retry policy, prompts and schemas in the task module, mocked tests and no exposed keys. Read "Gemini" as "the configured provider" except where a section is Gemini-specific.*

---

## 1. Why

- Cost: the default model is `gemini-3.5-flash`, a Flash model with a good balance of quality and cost that supports JSON output. For cheaper runs, set `GEMINI_MODEL=gemini-3.1-flash-lite`.
- Separation: voice and text work use different providers, so a text-side change or outage cannot affect the voice agent, and the reverse holds too.
- One integration: every B task gets the same retries, timeouts, error handling, redaction and mocking. Nothing is re-implemented per task.

## 2. What lives where

| Layer | Location | Rule |
| --- | --- | --- |
| Shared client | `src/modules/llm/` | The only module that talks to Gemini. Task code never calls `fetch` for an LLM. |
| Task prompts | `src/modules/<task>/prompt.ts` | Each task owns its prompts. They are kept apart from the shared client and from other tasks. |
| Task response schemas | `src/modules/<task>/response-schema.ts` | Each task owns its schema. The shared client converts it for Gemini. |
| Task validation | the task's own validator | The model's output is never trusted. It is always checked by the task's validator (for B2, the B1 validator). |
| Voice (OpenAI) | `src/modules/voice/`, `src/app/api/realtime/` | Untouched. Not part of this architecture. |

### Shared client, in short

- `readGeminiConfig(env)` reads `GEMINI_API_KEY` (required), `GEMINI_MODEL` (default `gemini-3.5-flash`) and `GEMINI_TIMEOUT_MS` (default 120000). A missing key raises a clear `LlmConfigError`.
- `createGeminiClient(config)` returns an `LlmClient`. It sends the key in the `x-goog-api-key` header, never in the URL, and it redacts the key from any error message.
- `completeWithRetry(client, request, { maxRetries, sleep })` is the one retry policy. Transient failures (timeouts, 408, 429, 5xx, network errors) retry with exponential backoff, or with the provider's `Retry-After` / `retryDelay` hint, capped at 30 seconds. Fatal failures (400, 401, 403, 404, blocked prompts, safety stops) are never retried. Retries are bounded: `maxRetries + 1` calls at most.
- `toGeminiSchema(schema)` converts a JSON Schema into Gemini's accepted subset. It inlines `$ref` chains and drops what Gemini cannot express (conditionals, `pattern`, `additionalProperties`, `uniqueItems`). It is an approximation, so every task must still validate the output with its own validator. It also strips description text by default and never rewrites conditionals into `anyOf` branches. Gemini rejects large or heavily branched schemas with HTTP 400 ("too many states"). Keep converted schemas small; the B2 schema is guarded by a size test.

## 3. Rules for every B task

1. **Use the shared client.** Get a client with `createLlmFromEnv(process.env)`, which honours `LLM_PROVIDER`. Never construct a provider client in task code, and do not add another provider or SDK for text work.
2. **Validate before you call.** Check the task's inputs first, so bad input costs no tokens.
3. **Keep prompts and schemas in the task module,** not in `src/modules/llm/`.
4. **Retry only through `completeWithRetry`,** with a bounded `maxRetries`.
5. **Validate every response** with the task's own validator, and feed the exact problems back for a bounded number of attempts.
6. **Never trust model-set governance fields.** Review status, provenance and identifiers are set by code, as in B2's `stampProvenance`. Generated medical content is never approved automatically.
7. **Never expose credentials.** The key stays on the server. It is never logged, never returned to the browser, and never put in a URL or error message.
8. **Preview without credentials.** Each task must be able to build and show its prompt with no key and no call. The B2 CLI's preview does this.
9. **Mock in tests.** Automated tests use a mocked `LlmClient` or a fake `fetch`. They must not spend credits.
10. **Minimise calls and tokens.** Validate inputs first, retry only transient failures, and send only the context each task needs.

## 4. Environment variables

Documented in `.env.example`:

| Variable | Used by | Required | Default |
| --- | --- | --- | --- |
| `LLM_PROVIDER` | all text LLM tasks | no | `deepseek` (`deepseek` or `gemini`) |
| `DEEPSEEK_API_KEY` | text LLM tasks when the provider is `deepseek` | yes, for real calls | none |
| `DEEPSEEK_MODEL` | DeepSeek | no | `deepseek-flash` |
| `DEEPSEEK_THINKING` | DeepSeek | no | `none` (`none`, `low`, `medium`, `high`) |
| `DEEPSEEK_TIMEOUT_MS` | DeepSeek | no | `120000` |
| `GEMINI_API_KEY` | text LLM tasks when the provider is `gemini` | yes, for real Gemini calls | none |
| `GEMINI_MODEL` | all text LLM tasks | no | `gemini-3.5-flash` |
| `GEMINI_TIMEOUT_MS` | all text LLM tasks | no | `120000` |
| `GEMINI_THINKING_LEVEL` | all text LLM tasks | no | `low` (`minimal`, `low`, `medium`, `high`) |
| `OPENAI_API_KEY` | voice agent only | voice only | none |

## 5. Open items for later B tasks

- **Existing OpenAI text routes.** `src/app/api/engine/extract-facts/route.ts` and `src/app/api/sessions/evaluate/route.ts` are text LLM calls in the patient engine that still use OpenAI. They were left untouched, because the instruction for this task said not to modify the OpenAI integration. Migrating them to the shared Gemini client is a decision for B7 (disclosure tracking) and B9 (evaluation), and should be made explicitly at that point.
- **Model availability.** `gemini-2.5-flash` was retired for new users (HTTP 404). `gemini-3.8-flash` returned 503 (high demand) and timeouts during a check. `gemini-3.5-flash` answered a structured-output ping, but the response reported `gemini-3.6-flash` as the serving model, so check the `model` field of each response. List the models your key can use with the `models.list` endpoint before changing the default.
- **Response caching.** Not implemented. Add it to a task only when repeated identical calls are expected.
- **Thinking budget.** Not configured. Gemini 2.5 models may think before answering, which costs tokens. Tune it if costs are high.
