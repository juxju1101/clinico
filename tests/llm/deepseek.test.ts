import { describe, test } from "node:test";
import assert from "node:assert/strict";
import { createDeepSeekClient, deepSeekSystemMessage, readDeepSeekConfig, describeDeepSeekConfig, type DeepSeekConfig } from "../../src/modules/llm/deepseek";
import { createLlmFromEnv, readLlmProvider } from "../../src/modules/llm/provider";
import { LlmConfigError, LlmError } from "../../src/modules/llm/types";
import { patientCaseResponseSchema } from "../../src/modules/patient-generation/response-schema";

// fetch is mocked: no request leaves the machine.

const KEY = "sk-test-SECRET-deepseek-123";
const config: DeepSeekConfig = { apiKey: KEY, model: "deepseek-flash", timeoutMs: 5000, thinking: "none" };
const request = { schemaName: "patient_case", system: "SYS", user: "USR", jsonSchema: patientCaseResponseSchema() };
const ok = (content: string, extra: Record<string, unknown> = {}) =>
  new Response(JSON.stringify({ model: "deepseek-flash", choices: [{ message: { content }, finish_reason: "stop" }], ...extra }), { status: 200 });
const fail = (status: number, message = "nope", headers: Record<string, string> = {}) =>
  new Response(JSON.stringify({ error: { message } }), { status, headers });

async function capture(cfg: DeepSeekConfig = config) {
  let seen: { url: string; init: RequestInit } | undefined;
  const client = createDeepSeekClient(cfg, {
    fetchImpl: async (url, init) => {
      seen = { url: String(url), init: init! };
      return ok("{}");
    },
  });
  await client.complete(request);
  return { url: seen!.url, headers: seen!.init.headers as Record<string, string>, body: JSON.parse(String(seen!.init.body)) };
}

describe("DeepSeek request shape", () => {
  test("posts chat completions with a bearer key, JSON mode and the bounded output limit", async () => {
    const { url, headers, body } = await capture();
    assert.equal(url, "https://api.deepseek.com/chat/completions");
    assert.equal(headers.Authorization, `Bearer ${KEY}`);
    assert.ok(!url.includes(KEY));
    assert.equal(body.model, "deepseek-flash");
    assert.deepEqual(body.response_format, { type: "json_object" }, "json_schema is unavailable on DeepSeek");
    assert.equal(body.max_tokens, 4_096);
    assert.equal(body.stream, false);
  });

  test("the compact schema is appended to the system message, and the user part is unchanged", async () => {
    const { body } = await capture();
    assert.equal(body.messages[0].role, "system");
    assert.ok(body.messages[0].content.startsWith("SYS\n\nReturn one compact, minified single-line JSON object (no indentation, newlines, or extra whitespace) that follows this JSON Schema:\n"));
    assert.ok(body.messages[0].content.includes('"medical"'));
    assert.ok(!body.messages[0].content.includes('"description":"'), "descriptions are stripped from the schema text");
    assert.deepEqual(body.messages[1], { role: "user", content: "USR" });
  });

  test("the system message is identical for every request, so DeepSeek can cache it", () => {
    const a = deepSeekSystemMessage({ ...request, user: "first request" });
    const b = deepSeekSystemMessage({ ...request, user: "a completely different request" });
    assert.equal(a, b);
  });

  test("thinking 'none' disables thinking and sends no reasoning effort", async () => {
    const { body } = await capture();
    assert.deepEqual(body.thinking, { type: "disabled" });
    assert.equal(body.reasoning_effort, undefined);
  });

  test("thinking 'low' enables thinking with low reasoning effort", async () => {
    const { body } = await capture({ ...config, thinking: "low" });
    assert.deepEqual(body.thinking, { type: "enabled" });
    assert.equal(body.reasoning_effort, "low");
  });
});

describe("DeepSeek response mapping", () => {
  const run = (response: Response | Error) =>
    createDeepSeekClient(config, {
      fetchImpl: async () => {
        if (response instanceof Error) throw response;
        return response;
      },
    }).complete(request);

  test("returns the content, the model and the shared finish reason", async () => {
    const r = await run(ok('{"a":1}'));
    assert.equal(r.content, '{"a":1}');
    assert.equal(r.model, "deepseek-flash");
    assert.equal(r.finishReason, "STOP");
  });

  test("finish reason 'length' becomes MAX_TOKENS, so the generator treats it as truncated", async () => {
    const r = await run(new Response(JSON.stringify({ choices: [{ message: { content: '{"a' }, finish_reason: "length" }] }), { status: 200 }));
    assert.equal(r.finishReason, "MAX_TOKENS");
  });

  test("token usage maps input, output, thinking and cache hits", async () => {
    const r = await run(
      ok("{}", {
        usage: { prompt_tokens: 3000, completion_tokens: 2500, total_tokens: 5500, prompt_cache_hit_tokens: 2800, completion_tokens_details: { reasoning_tokens: 0 } },
      })
    );
    assert.deepEqual(r.usage, { promptTokens: 3000, outputTokens: 2500, thinkingTokens: 0, cachedTokens: 2800, totalTokens: 5500 });
  });

  test("400, 401, 402 (no balance) and 422 are fatal", async () => {
    for (const status of [400, 401, 402, 422]) {
      await assert.rejects(run(fail(status)), (e: unknown) => e instanceof LlmError && !e.retryable && e.status === status);
    }
  });

  test("429, 500 and 503 are transient, and Retry-After is honoured", async () => {
    for (const status of [429, 500, 503]) {
      await assert.rejects(run(fail(status)), (e: unknown) => e instanceof LlmError && e.retryable);
    }
    await assert.rejects(run(fail(429, "busy", { "retry-after": "3" })), (e: unknown) => e instanceof LlmError && e.retryAfterMs === 3000);
  });

  test("the key never appears in an error, even if echoed by the server or the network layer", async () => {
    await assert.rejects(run(fail(401, `bad key ${KEY}`)), (e: unknown) => e instanceof LlmError && !e.message.includes(KEY));
    await assert.rejects(run(new TypeError(`fetch failed ${KEY}`)), (e: unknown) => e instanceof LlmError && e.retryable && !e.message.includes(KEY));
  });

  test("a content filter stop is fatal; a resource shortage is transient", async () => {
    const stopped = (reason: string) => new Response(JSON.stringify({ choices: [{ message: { content: "" }, finish_reason: reason }] }), { status: 200 });
    await assert.rejects(run(stopped("content_filter")), (e: unknown) => e instanceof LlmError && !e.retryable);
    await assert.rejects(run(stopped("insufficient_system_resource")), (e: unknown) => e instanceof LlmError && e.retryable);
  });

  test("a timeout is reported as a timeout and is transient", async () => {
    const client = createDeepSeekClient({ ...config, timeoutMs: 10 }, {
      fetchImpl: (_u, init) =>
        new Promise((_res, reject) => {
          init?.signal?.addEventListener("abort", () => {
            const e = new Error("aborted");
            e.name = "AbortError";
            reject(e);
          });
        }),
    });
    await assert.rejects(client.complete(request), (e: unknown) => e instanceof LlmError && e.retryable && e.message.includes("timed out"));
  });
});

describe("DeepSeek configuration and provider choice", () => {
  test("the key is required; model and thinking have sensible defaults", () => {
    assert.throws(() => readDeepSeekConfig({}), LlmConfigError);
    const c = readDeepSeekConfig({ DEEPSEEK_API_KEY: "k" });
    assert.equal(c.model, "deepseek-flash");
    assert.equal(c.thinking, "none");
    assert.equal(readDeepSeekConfig({ DEEPSEEK_API_KEY: "k", DEEPSEEK_THINKING: "LOW" }).thinking, "low");
    assert.throws(() => readDeepSeekConfig({ DEEPSEEK_API_KEY: "k", DEEPSEEK_THINKING: "extreme" }), LlmConfigError);
  });

  test("the description never contains the key", () => {
    assert.ok(!describeDeepSeekConfig(readDeepSeekConfig({ DEEPSEEK_API_KEY: KEY })).includes(KEY));
  });

  test("the provider defaults to DeepSeek and Gemini can still be selected", () => {
    assert.equal(readLlmProvider({}), "deepseek");
    assert.equal(readLlmProvider({ LLM_PROVIDER: "gemini" }), "gemini");
    assert.throws(() => readLlmProvider({ LLM_PROVIDER: "openai" }), LlmConfigError, "OpenAI is reserved for voice");
    assert.equal(createLlmFromEnv({ DEEPSEEK_API_KEY: "k" }).provider, "deepseek");
    assert.equal(createLlmFromEnv({ LLM_PROVIDER: "gemini", GEMINI_API_KEY: "g" }).provider, "gemini");
  });

  test("a missing key for the chosen provider is a clear configuration error", () => {
    assert.throws(() => createLlmFromEnv({}), (e: unknown) => e instanceof LlmConfigError && e.message.includes("DEEPSEEK_API_KEY"));
    assert.throws(() => createLlmFromEnv({ LLM_PROVIDER: "gemini" }), (e: unknown) => e instanceof LlmConfigError && e.message.includes("GEMINI_API_KEY"));
  });
});

describe("DeepSeek plain-text chat (B3.2)", () => {
  const chatOf = async (cfg: DeepSeekConfig = config) => {
    let body: Record<string, any> = {}; // eslint-disable-line @typescript-eslint/no-explicit-any -- raw request body
    const { createDeepSeekChat } = await import("../../src/modules/llm/deepseek");
    const chat = createDeepSeekChat(cfg, {
      fetchImpl: async (_u, init) => {
        body = JSON.parse(String(init?.body));
        return ok("Hello, I've had this cough for a week.", { usage: { prompt_tokens: 900, completion_tokens: 12, prompt_cache_hit_tokens: 850 } });
      },
    });
    const messages = [
      { role: "system" as const, content: "You are a patient." },
      { role: "user" as const, content: "Hi, what brings you in?" },
    ];
    const reply = await chat.chat(messages);
    return { body, reply, messages };
  };

  test("sends the history as-is, in text mode: no response_format and no schema", async () => {
    const { body, messages } = await chatOf();
    assert.deepEqual(body.messages, messages);
    assert.equal(body.response_format, undefined);
    assert.ok(!JSON.stringify(body).includes("JSON Schema"));
    assert.equal(body.max_tokens, 2048, "a conversational reply budget");
  });

  test("returns the reply text with usage, including cache hits", async () => {
    const { reply } = await chatOf();
    assert.equal(reply.content, "Hello, I've had this cough for a week.");
    assert.equal(reply.usage?.cachedTokens, 850);
  });

  test("honours the thinking setting", async () => {
    assert.deepEqual((await chatOf()).body.thinking, { type: "disabled" });
    const low = await chatOf({ ...config, thinking: "low" });
    assert.deepEqual(low.body.thinking, { type: "enabled" });
    assert.equal(low.body.reasoning_effort, "low");
  });

  test("errors are classified and redacted exactly as for JSON calls", async () => {
    const { createDeepSeekChat } = await import("../../src/modules/llm/deepseek");
    const chat = createDeepSeekChat(config, { fetchImpl: async () => fail(401, `bad key ${KEY}`) });
    await assert.rejects(chat.chat([{ role: "user", content: "hi" }]), (e: unknown) => e instanceof LlmError && !e.retryable && !e.message.includes(KEY));
  });
});
