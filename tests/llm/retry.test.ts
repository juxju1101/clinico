import { describe, test } from "node:test";
import assert from "node:assert/strict";
import { completeWithRetry } from "../../src/modules/llm/retry";
import { LlmError, type LlmClient } from "../../src/modules/llm/types";

const request = { schemaName: "t", system: "s", user: "u", jsonSchema: {} };

function scripted(results: (string | LlmError)[]) {
  let calls = 0;
  const client: LlmClient = {
    async complete() {
      calls++;
      const next = results[Math.min(calls - 1, results.length - 1)];
      if (next instanceof LlmError) throw next;
      return { content: next, model: "m" };
    },
  };
  return { client, calls: () => calls };
}

describe("shared retry policy", () => {
  test("a success is returned without any retry", async () => {
    const s = scripted(["ok"]);
    const sleeps: number[] = [];
    const out = await completeWithRetry(s.client, request, { maxRetries: 2, sleep: async (ms) => void sleeps.push(ms) });
    assert.equal(out.content, "ok");
    assert.equal(s.calls(), 1);
    assert.deepEqual(sleeps, []);
  });

  test("transient failures back off exponentially, then succeed", async () => {
    const s = scripted([new LlmError("busy", true, 503), new LlmError("busy", true, 503), "ok"]);
    const sleeps: number[] = [];
    await completeWithRetry(s.client, request, { maxRetries: 2, sleep: async (ms) => void sleeps.push(ms), baseDelayMs: 100 });
    assert.deepEqual(sleeps, [100, 200]);
    assert.equal(s.calls(), 3);
  });

  test("the provider's Retry-After hint replaces the backoff", async () => {
    const s = scripted([new LlmError("rate", true, 429, 7000), "ok"]);
    const sleeps: number[] = [];
    await completeWithRetry(s.client, request, { maxRetries: 2, sleep: async (ms) => void sleeps.push(ms) });
    assert.deepEqual(sleeps, [7000]);
  });

  test("a wait is capped", async () => {
    const s = scripted([new LlmError("rate", true, 429, 10 ** 9), "ok"]);
    const sleeps: number[] = [];
    await completeWithRetry(s.client, request, { maxRetries: 2, sleep: async (ms) => void sleeps.push(ms), maxDelayMs: 30_000 });
    assert.deepEqual(sleeps, [30_000]);
  });

  test("retries are bounded: exactly maxRetries + 1 calls, then the error is thrown", async () => {
    const s = scripted([new LlmError("down", true, 500)]);
    await assert.rejects(completeWithRetry(s.client, request, { maxRetries: 2, sleep: async () => {} }), LlmError);
    assert.equal(s.calls(), 3);
  });

  test("a fatal error is never retried", async () => {
    const s = scripted([new LlmError("bad key", false, 401)]);
    await assert.rejects(completeWithRetry(s.client, request, { maxRetries: 2, sleep: async () => {} }), LlmError);
    assert.equal(s.calls(), 1);
  });

  test("a non-LLM exception is not retried", async () => {
    let calls = 0;
    const client: LlmClient = {
      async complete() {
        calls++;
        throw new TypeError("bug");
      },
    };
    await assert.rejects(completeWithRetry(client, request, { maxRetries: 2, sleep: async () => {} }), TypeError);
    assert.equal(calls, 1);
  });
});
