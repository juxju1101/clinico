import { describe, test } from "node:test";
import assert from "node:assert/strict";
import { DEFAULT_GEMINI_MODEL, describeGeminiConfig, readGeminiConfig } from "../../src/modules/llm/gemini";
import { createLlmFromEnv, readLlmProvider } from "../../src/modules/llm/provider";
import { LlmConfigError } from "../../src/modules/llm/types";

describe("Gemini configuration", () => {
  test("the key is required and the error explains where to set it", () => {
    assert.throws(() => readGeminiConfig({}), (e: unknown) => e instanceof LlmConfigError && e.message.includes("GEMINI_API_KEY"));
    assert.throws(() => readGeminiConfig({ GEMINI_API_KEY: "   " }), LlmConfigError);
  });

  test("the model defaults to a cost-efficient Flash model and can be overridden", () => {
    assert.equal(readGeminiConfig({ GEMINI_API_KEY: "k" }).model, DEFAULT_GEMINI_MODEL);
    assert.equal(readGeminiConfig({ GEMINI_API_KEY: "k", GEMINI_MODEL: "gemini-other" }).model, "gemini-other");
  });

  test("the timeout must be a positive number", () => {
    assert.equal(readGeminiConfig({ GEMINI_API_KEY: "k", GEMINI_TIMEOUT_MS: "5000" }).timeoutMs, 5000);
    assert.throws(() => readGeminiConfig({ GEMINI_API_KEY: "k", GEMINI_TIMEOUT_MS: "-1" }), LlmConfigError);
    assert.throws(() => readGeminiConfig({ GEMINI_API_KEY: "k", GEMINI_TIMEOUT_MS: "soon" }), LlmConfigError);
  });

  test("the description printed in the CLI never contains the key", () => {
    const config = readGeminiConfig({ GEMINI_API_KEY: "AIza-super-secret" });
    assert.ok(!describeGeminiConfig(config).includes("AIza-super-secret"));
    assert.ok(describeGeminiConfig(config).includes("key set"));
  });

  test("the config is not sent anywhere: it is read from the environment only", () => {
    const config = readGeminiConfig({ GEMINI_API_KEY: "k" });
    assert.deepEqual(Object.keys(config).sort(), ["apiKey", "model", "thinkingLevel", "timeoutMs"]);
  });

  test("the thinking level defaults to low and can be set per environment", () => {
    assert.equal(readGeminiConfig({ GEMINI_API_KEY: "k" }).thinkingLevel, "low");
    assert.equal(readGeminiConfig({ GEMINI_API_KEY: "k", GEMINI_THINKING_LEVEL: "medium" }).thinkingLevel, "medium");
    assert.equal(readGeminiConfig({ GEMINI_API_KEY: "k", GEMINI_THINKING_LEVEL: " HIGH " }).thinkingLevel, "high");
  });

  test("an unknown thinking level is refused with the allowed values", () => {
    assert.throws(() => readGeminiConfig({ GEMINI_API_KEY: "k", GEMINI_THINKING_LEVEL: "extreme" }), (e: unknown) => e instanceof LlmConfigError && e.message.includes("minimal, low, medium, high"));
  });

  test("the CLI description shows the thinking level, never the key", () => {
    const text = describeGeminiConfig(readGeminiConfig({ GEMINI_API_KEY: "AIza-secret", GEMINI_THINKING_LEVEL: "medium" }));
    assert.ok(text.includes("thinking medium"));
    assert.ok(!text.includes("AIza-secret"));
  });

  test("the text LLM provider defaults to Gemini and rejects unsupported providers", () => {
    assert.equal(readLlmProvider({}), "gemini");
    assert.equal(readLlmProvider({ LLM_PROVIDER: "gemini" }), "gemini");
    assert.throws(() => readLlmProvider({ LLM_PROVIDER: "openai" }), LlmConfigError, "OpenAI is reserved for voice/fallback");
    const configured = createLlmFromEnv({ GEMINI_API_KEY: "g" });
    assert.equal(configured.provider, "gemini");
    assert.equal(configured.model, DEFAULT_GEMINI_MODEL);
    assert.throws(
      () => createLlmFromEnv({}),
      (e: unknown) => e instanceof LlmConfigError && e.message.includes("GEMINI_API_KEY")
    );
  });
});
