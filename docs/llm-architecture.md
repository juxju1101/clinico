# LLM architecture: one provider per concern

Written for: everyone building a B task (B2 generation, B5 and B11 reuse, B7 disclosure tracking, B9 interview simulation, B10 contradiction checks) and anyone reviewing them.

**Decision:** every text-based LLM operation in the patient engine goes through one shared, server-side Gemini client layer (`src/modules/llm/`).

- **Primary text provider (`gemini`):** defaults to `gemini-3.8-flash` for structured case generation and complex reasoning, with `gemini-3.5-flash-lite` for low-latency fact extraction, coach hints, chat fallback, and the primary session evaluation tier.

**OpenAI** is used for realtime voice failover and as an optional fallback in text chat and fact extraction routes when `OPENAI_API_KEY` is configured.

---

## 1. Why

- Model selection: `gemini-3.8-flash` handles structured JSON case generation and deeper reasoning, while `gemini-3.5-flash-lite` keeps live fact extraction, coach hints, and primary evaluation fast and cost-efficient. Set `GEMINI_MODEL` to override the shared default.
- Separation: voice and text work stay cleanly separated behind their own modules, so a text-side change cannot break realtime voice sessions.
- One integration: every B task gets the same retries, timeouts, error handling, redaction and mocking. Nothing is re-implemented per task.

## 2. What lives where

| Layer | Location | Rule |
| --- | --- | --- |
| Shared client | `src/modules/llm/` | The only module that talks to Gemini for structured generation. Task code never calls `fetch` directly for generation. |
| Task prompts | `src/modules/<task>/prompt.ts` | Each task owns its prompts. They are kept apart from the shared client and from other tasks. |
| Task response schemas | `src/modules/<task>/response-schema.ts` | Each task owns its schema. The shared client converts it for Gemini. |
| Task validation | the task's own validator | The model's output is never trusted. It is always checked by the task's validator (for B2, the B1 validator). |
| Voice | `src/modules/voice/`, `src/app/api/realtime/` | Uses Gemini Live with OpenAI Realtime failover. |

### Shared client, in short

- `readGeminiConfig(env)` reads `GEMINI_API_KEY` (required), `GEMINI_MODEL` (default `gemini-3.8-flash`), `GEMINI_THINKING_LEVEL` (default `low`), and `GEMINI_TIMEOUT_MS` (default 120000). A missing key raises a clear `LlmConfigError`.
- `createGeminiClient(config)` returns an `LlmClient` for JSON-schema structured output, and `createGeminiChat(config)` returns a `ChatClient` for plain-text conversations. Both send the key in the `x-goog-api-key` header, never in the URL, and redact the key from every error message.
- `completeWithRetry(client, request, { maxRetries, sleep })` is the one retry policy. Transient failures (timeouts, 408, 429, 5xx, network errors) retry with exponential backoff, or with the provider's `Retry-After` / `retryDelay` hint, capped at 30 seconds. Fatal failures (400, 401, 403, 404, blocked prompts, safety stops) are never retried. Retries are bounded: `maxRetries + 1` calls at most.
- `toGeminiSchema(schema)` converts a JSON Schema into Gemini's accepted subset. It inlines `$ref` chains and drops what Gemini cannot express (conditionals, `pattern`, `additionalProperties`, `uniqueItems`). It is an approximation, so every task must still validate the output with its own validator. It also strips description text by default and never rewrites conditionals into `anyOf` branches. Gemini rejects large or heavily branched schemas with HTTP 400 ("too many states"). Keep converted schemas small; the B2 schema is guarded by a size test.

## 3. Rules for every B task

1. **Use the shared client.** Get a client with `createLlmFromEnv(process.env)`. Never construct an ad-hoc provider client in task code.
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
| `LLM_PROVIDER` | all text LLM tasks | no | `gemini` |
| `GEMINI_API_KEY` | all text LLM tasks and Gemini Live voice | yes, for real Gemini calls | none |
| `GEMINI_MODEL` | shared text LLM tasks | no | `gemini-3.8-flash` |
| `GEMINI_TIMEOUT_MS` | shared text LLM tasks | no | `120000` |
| `GEMINI_THINKING_LEVEL` | shared text LLM tasks | no | `low` (`minimal`, `low`, `medium`, `high`) |
| `OPENAI_API_KEY` | voice failover and text fallback routes | optional | none |

## 5. Notes

- **Evaluation cascade.** `src/lib/session-evaluation.ts` runs a 3-tier cascade: `gemini-3.5-flash-lite` -> `gemini-3.8-flash` -> deterministic `heuristic-fallback`.
- **Fast extraction and hints.** `/api/engine/extract-facts` and `/api/voice/coach-hint` default to `gemini-3.5-flash-lite` with `thinkingLevel: "minimal"` for low latency, falling back to OpenAI (for fact extraction) or deterministic heuristics.
- **Response caching.** Not explicitly configured. Gemini implicit prefix caching is reported via `cachedTokens` in usage metadata.
