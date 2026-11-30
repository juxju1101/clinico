/* eslint-disable @typescript-eslint/no-explicit-any -- tests inspect raw provider payloads */
import { describe, test } from "node:test";
import assert from "node:assert/strict";
import {
  createGeminiChat,
  createGeminiClient,
  type GeminiConfig,
  parseRetryAfterHeader,
  parseSeconds,
} from "../../src/modules/llm/gemini";
import { LlmError } from "../../src/modules/llm/types";
import { patientCaseResponseSchema } from "../../src/modules/patient-generation/response-schema";

// The HTTP layer is mocked with a fake fetch. No request leaves the machine.

const KEY = "AIza-test-SECRET-KEY-12345";
const config: GeminiConfig = { apiKey: KEY, model: "gemini-test-model", timeoutMs: 5000, thinkingLevel: "low" };
const request = { schemaName: "patient_case", system: "SYS", user: "USR", jsonSchema: patientCaseResponseSchema() };

const ok = (text: string, extra: Record<string, unknown> = {}) =>
  new Response(JSON.stringify({ candidates: [{ content: { parts: [{ text }] }, finishReason: "STOP" }], ...extra }), { status: 200 });
const fail = (status: number, body: unknown = { error: { message: "nope" } }, headers: Record<string, string> = {}) =>
  new Response(JSON.stringify(body), { status, headers });

describe("request shape", () => {
  test("posts to generateContent with the key in a header, never in the URL", async () => {
    let seen: { url: string; init: RequestInit } | undefined;
    const client = createGeminiClient(config, {
      fetchImpl: async (url, init) => {
        seen = { url: String(url), init: init! };
        return ok("{}");
      },
    });
    await client.complete(request);

    assert.equal(seen!.url, "https://generativelanguage.googleapis.com/v1beta/models/gemini-test-model:generateContent");
    assert.ok(!seen!.url.includes(KEY), "the key must not appear in the URL");
    assert.equal((seen!.init.headers as Record<string, string>)["x-goog-api-key"], KEY);
  });

  test("sends the system instruction, the user turn, and JSON-mode structured output", async () => {
    let body: any;
    const client = createGeminiClient(config, {
      fetchImpl: async (_u, init) => {
        body = JSON.parse(String(init?.body));
        return ok("{}");
      },
    });
    await client.complete(request);

    assert.deepEqual(body.systemInstruction.parts, [{ text: "SYS" }]);
    assert.equal(body.contents[0].role, "user");
    assert.equal(body.contents[0].parts[0].text, "USR");
    assert.equal(body.generationConfig.responseMimeType, "application/json");
    assert.ok(body.generationConfig.responseSchema.properties.metadata, "the schema is converted and sent");
    assert.equal(body.generationConfig.responseSchema.$schema, undefined);
  });

  test("returns the text of the answer and the model that answered", async () => {
    const client = createGeminiClient(config, { fetchImpl: async () => ok('{"a":1}', { modelVersion: "gemini-x" }) });
    const response = await client.complete(request);
    assert.equal(response.content, '{"a":1}');
    assert.equal(response.model, "gemini-x");
  });

  test("ignores thought parts and joins the text parts", async () => {
    const client = createGeminiClient(config, {
      fetchImpl: async () =>
        new Response(
          JSON.stringify({
            candidates: [{ content: { parts: [{ text: "internal", thought: true }, { text: '{"a"' }, { text: ":1}" }] } }],
          }),
          { status: 200 }
        ),
    });
    assert.equal((await client.complete(request)).content, '{"a":1}');
  });

  test("an answer with no candidates becomes an empty string, which the generator counts as a bad attempt", async () => {
    const client = createGeminiClient(config, { fetchImpl: async () => new Response("{}", { status: 200 }) });
    assert.equal((await client.complete(request)).content, "");
  });
});

describe("finish reason, token usage and output limit", () => {
  test("the request asks for the model's full output limit", async () => {
    let body: any;
    const client = createGeminiClient(config, {
      fetchImpl: async (_u, init) => {
        body = JSON.parse(String(init?.body));
        return ok("{}");
      },
    });
    await client.complete(request);
    assert.equal(body.generationConfig.maxOutputTokens, 65_536);
  });

  test("the thinking level is sent, and the full output limit is kept alongside it", async () => {
    let body: any;
    const client = createGeminiClient({ ...config, thinkingLevel: "medium" }, {
      fetchImpl: async (_u, init) => {
        body = JSON.parse(String(init?.body));
        return ok("{}");
      },
    });
    await client.complete(request);
    assert.deepEqual(body.generationConfig.thinkingConfig, { thinkingLevel: "medium" });
    assert.equal(body.generationConfig.maxOutputTokens, 65_536);
  });

  test("finish reason and token usage, including thinking tokens, are returned", async () => {
    const client = createGeminiClient(config, {
      fetchImpl: async () =>
        new Response(
          JSON.stringify({
            candidates: [{ content: { parts: [{ text: "{" }] }, finishReason: "MAX_TOKENS" }],
            usageMetadata: { promptTokenCount: 5000, candidatesTokenCount: 4000, thoughtsTokenCount: 12000, totalTokenCount: 21000 },
          }),
          { status: 200 }
        ),
    });
    const response = await client.complete(request);
    assert.equal(response.finishReason, "MAX_TOKENS");
    assert.deepEqual(response.usage, { promptTokens: 5000, outputTokens: 4000, thinkingTokens: 12000, cachedTokens: 0, totalTokens: 21000 });
  });

  test("cached input tokens are reported from cachedContentTokenCount", async () => {
    const client = createGeminiClient(config, {
      fetchImpl: async () =>
        new Response(
          JSON.stringify({ candidates: [{ content: { parts: [{ text: "{}" }] }, finishReason: "STOP" }], usageMetadata: { promptTokenCount: 2141, cachedContentTokenCount: 604 } }),
          { status: 200 }
        ),
    });
    const response = await client.complete(request);
    assert.equal(response.usage?.cachedTokens, 604);
  });

  test("a cut-off answer is returned, not thrown, so the generator can record why", async () => {
    const client = createGeminiClient(config, {
      fetchImpl: async () => new Response(JSON.stringify({ candidates: [{ content: { parts: [{ text: "{\"a" }] }, finishReason: "MAX_TOKENS" }] }), { status: 200 }),
    });
    const response = await client.complete(request);
    assert.equal(response.content, '{"a');
    assert.equal(response.finishReason, "MAX_TOKENS");
  });
});

describe("failure classification", () => {
  const run = (response: Response | Error) =>
    createGeminiClient(config, {
      fetchImpl: async () => {
        if (response instanceof Error) throw response;
        return response;
      },
    }).complete(request);

  test("400 and 403 are fatal", async () => {
    await assert.rejects(run(fail(400)), (e: unknown) => e instanceof LlmError && !e.retryable);
    await assert.rejects(run(fail(403)), (e: unknown) => e instanceof LlmError && !e.retryable);
  });

  test("404 (unknown model name) is fatal", async () => {
    await assert.rejects(run(fail(404, { error: { message: "model not found" } })), (e: unknown) => e instanceof LlmError && !e.retryable);
  });

  test("429 (rate limit) and 5xx are transient", async () => {
    for (const status of [429, 500, 503]) {
      await assert.rejects(run(fail(status)), (e: unknown) => e instanceof LlmError && e.retryable && e.status === status);
    }
  });

  test("a rate limit honours Retry-After from the header", async () => {
    await assert.rejects(run(fail(429, {}, { "retry-after": "7" })), (e: unknown) => e instanceof LlmError && e.retryAfterMs === 7000);
  });

  test("a rate limit honours the retryDelay in the error details when there is no header", async () => {
    const body = { error: { message: "quota", details: [{ retryDelay: "4.5s" }] } };
    await assert.rejects(run(fail(429, body)), (e: unknown) => e instanceof LlmError && e.retryAfterMs === 4500);
  });

  test("the API key is never shown in an error message, even if the provider echoes it", async () => {
    await assert.rejects(run(fail(401, { error: { message: `bad key ${KEY}` } })), (e: unknown) => {
      assert.ok(e instanceof LlmError);
      assert.ok(!e.message.includes(KEY));
      assert.ok(e.message.includes("[redacted]"));
      return true;
    });
  });

  test("a network failure is transient and does not leak the key", async () => {
    await assert.rejects(run(new TypeError(`fetch failed for ${KEY}`)), (e: unknown) => {
      assert.ok(e instanceof LlmError && e.retryable);
      assert.ok(!(e as Error).message.includes(KEY));
      return true;
    });
  });

  test("a timeout is reported as a timeout and is transient", async () => {
    const client = createGeminiClient({ ...config, timeoutMs: 10 }, {
      fetchImpl: (_u, init) =>
        new Promise((_resolve, reject) => {
          init?.signal?.addEventListener("abort", () => {
            const e = new Error("aborted");
            e.name = "AbortError";
            reject(e);
          });
        }),
    });
    await assert.rejects(client.complete(request), (e: unknown) => {
      assert.ok(e instanceof LlmError && e.retryable && e.message.includes("timed out"));
      return true;
    });
  });

  test("a prompt blocked by safety is fatal", async () => {
    const client = createGeminiClient(config, {
      fetchImpl: async () => new Response(JSON.stringify({ promptFeedback: { blockReason: "SAFETY" } }), { status: 200 }),
    });
    await assert.rejects(client.complete(request), (e: unknown) => e instanceof LlmError && !e.retryable);
  });

  test("a response stopped for safety is fatal", async () => {
    const client = createGeminiClient(config, {
      fetchImpl: async () =>
        new Response(JSON.stringify({ candidates: [{ finishReason: "SAFETY" }] }), { status: 200 }),
    });
    await assert.rejects(client.complete(request), (e: unknown) => e instanceof LlmError && !e.retryable);
  });
});

describe("retry hints", () => {
  test("Retry-After accepts seconds and HTTP dates", () => {
    assert.equal(parseRetryAfterHeader("2"), 2000);
    assert.equal(parseRetryAfterHeader(null), undefined);
    assert.equal(parseRetryAfterHeader("not a value"), undefined);
    const future = new Date(Date.now() + 60_000).toUTCString();
    const ms = parseRetryAfterHeader(future)!;
    assert.ok(ms > 50_000 && ms <= 60_000);
  });

  test("durations like 3s and 0.5s parse; other forms do not", () => {
    assert.equal(parseSeconds("3s"), 3000);
    assert.equal(parseSeconds("0.5s"), 500);
    assert.equal(parseSeconds("soon"), undefined);
  });
});

describe("Gemini plain-text chat", () => {
  test("maps system and conversation turns without JSON mode or responseSchema", async () => {
    let body: any;
    const chat = createGeminiChat(config, {
      fetchImpl: async (_u, init) => {
        body = JSON.parse(String(init?.body));
        return ok("Hello, I've had this cough for a week.", {
          usageMetadata: { promptTokenCount: 900, candidatesTokenCount: 12, cachedContentTokenCount: 400 },
        });
      },
    });
    const reply = await chat.chat([
      { role: "system", content: "You are a patient." },
      { role: "user", content: "Hi, what brings you in?" },
      { role: "assistant", content: "I have a cough." },
      { role: "user", content: "How long?" },
    ]);

    assert.deepEqual(body.systemInstruction.parts, [{ text: "You are a patient." }]);
    assert.deepEqual(body.contents, [
      { role: "user", parts: [{ text: "Hi, what brings you in?" }] },
      { role: "model", parts: [{ text: "I have a cough." }] },
      { role: "user", parts: [{ text: "How long?" }] },
    ]);
    assert.equal(body.generationConfig.responseMimeType, undefined);
    assert.equal(body.generationConfig.responseSchema, undefined);
    assert.equal(body.generationConfig.maxOutputTokens, 2048);
    assert.equal(reply.content, "Hello, I've had this cough for a week.");
    assert.equal(reply.usage?.cachedTokens, 400);
  });

  test("redacts API keys and classifies fatal HTTP errors in chat mode", async () => {
    const chat = createGeminiChat(config, {
      fetchImpl: async () => fail(401, { error: { message: `bad key ${KEY}` } }),
    });
    await assert.rejects(
      chat.chat([{ role: "user", content: "hi" }]),
      (e: unknown) => e instanceof LlmError && !e.retryable && !e.message.includes(KEY)
    );
  });
});
