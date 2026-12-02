import {
  LlmConfigError,
  LlmError,
  type ChatClient,
  type ChatMessage,
  type LlmClient,
  type LlmRequest,
  type LlmResponse,
} from "./types";
import { toGeminiSchema } from "./schema";

/**
 * The shared Gemini client. Every text LLM call in the patient engine goes
 * through this module. The API key is read from GEMINI_API_KEY on the server
 * only and is sent in a header, never in the URL, and never in an error message.
 *
 * The voice agent uses Gemini Live and does not use this module.
 */

export const DEFAULT_GEMINI_MODEL = "gemini-3.8-flash";
export const FAST_GEMINI_MODEL = "gemini-3.5-flash-lite";
export const DEFAULT_GEMINI_TIMEOUT_MS = 120_000;
export const GEMINI_CHAT_MAX_TOKENS = 2_048;
const ENDPOINT = "https://generativelanguage.googleapis.com/v1beta/models";
const BLOCKED_FINISH_REASONS = new Set(["SAFETY", "PROHIBITED_CONTENT", "BLOCKLIST", "SPII", "RECITATION"]);

/**
 * How much Gemini thinks before answering. Thinking costs latency and counts
 * against the output token limit. "low" is the default: it is much faster and
 * patient-case JSON does not need deep reasoning.
 */
export const GEMINI_THINKING_LEVELS = ["minimal", "low", "medium", "high"] as const;
export type GeminiThinkingLevel = (typeof GEMINI_THINKING_LEVELS)[number];
export const DEFAULT_GEMINI_THINKING_LEVEL: GeminiThinkingLevel = "low";

export interface GeminiConfig {
  apiKey: string;
  model: string;
  timeoutMs: number;
  thinkingLevel: GeminiThinkingLevel;
}

/** Reads configuration from the environment. Throws LlmConfigError when the key is missing. */
export function readGeminiConfig(env: Record<string, string | undefined> = process.env): GeminiConfig {
  const apiKey = env.GEMINI_API_KEY?.trim();
  if (!apiKey) {
    throw new LlmConfigError("GEMINI_API_KEY is not set. Add it to .env (see .env.example). Prompt previews work without it.");
  }
  const timeout = env.GEMINI_TIMEOUT_MS ? Number(env.GEMINI_TIMEOUT_MS) : DEFAULT_GEMINI_TIMEOUT_MS;
  if (!Number.isFinite(timeout) || timeout <= 0) {
    throw new LlmConfigError("GEMINI_TIMEOUT_MS must be a positive number of milliseconds");
  }
  return {
    apiKey,
    model: env.GEMINI_MODEL?.trim() || DEFAULT_GEMINI_MODEL,
    timeoutMs: timeout,
    thinkingLevel: readThinkingLevel(env.GEMINI_THINKING_LEVEL),
  };
}

/** Never print the key. Shows only whether it is present. */
function readThinkingLevel(value: string | undefined): GeminiThinkingLevel {
  const level = value?.trim().toLowerCase();
  if (!level) return DEFAULT_GEMINI_THINKING_LEVEL;
  if ((GEMINI_THINKING_LEVELS as readonly string[]).includes(level)) return level as GeminiThinkingLevel;
  throw new LlmConfigError(`GEMINI_THINKING_LEVEL must be one of ${GEMINI_THINKING_LEVELS.join(", ")} (got "${value}")`);
}

export function describeGeminiConfig(config: GeminiConfig): string {
  return `model ${config.model}, thinking ${config.thinkingLevel}, timeout ${config.timeoutMs} ms, key ${config.apiKey ? "set" : "missing"}`;
}

/**
 * Gemini's output limit for the 3.x Flash models (checked against models.get).
 * Thinking tokens count against it, so a small limit can cut a long case short.
 */
export const GEMINI_MAX_OUTPUT_TOKENS = 65_536;

export interface GeminiClientOptions {
  temperature?: number;
  maxOutputTokens?: number;
  fetchImpl?: typeof fetch;
}

export function createGeminiClient(config: GeminiConfig, options: GeminiClientOptions = {}): LlmClient {
  const fetchImpl = options.fetchImpl ?? fetch;
  const temperature = options.temperature ?? 0.7;
  const maxOutputTokens = options.maxOutputTokens ?? GEMINI_MAX_OUTPUT_TOKENS;

  return {
    async complete(request: LlmRequest): Promise<LlmResponse> {
      const body = {
        systemInstruction: { parts: [{ text: request.system }] },
        contents: [{ role: "user", parts: [{ text: request.user }] }],
        generationConfig: {
          responseMimeType: "application/json",
          responseSchema: toGeminiSchema(request.jsonSchema),
          temperature,
          maxOutputTokens,
          thinkingConfig: { thinkingLevel: config.thinkingLevel },
        },
      };
      return postGenerateContent(config, fetchImpl, body);
    },
  };
}

/**
 * Plain-text conversation client for Gemini: takes full chat message history
 * and returns a single assistant reply (no JSON mode, no response schema).
 */
export function createGeminiChat(config: GeminiConfig, options: GeminiClientOptions = {}): ChatClient {
  const fetchImpl = options.fetchImpl ?? fetch;
  const temperature = options.temperature ?? 0.8;
  const maxOutputTokens = options.maxOutputTokens ?? GEMINI_CHAT_MAX_TOKENS;

  return {
    async chat(messages: ChatMessage[]): Promise<LlmResponse> {
      const systemParts = messages
        .filter((m) => m.role === "system")
        .map((m) => m.content)
        .filter((text) => text.length > 0);
      const contents = messages
        .filter((m) => m.role !== "system")
        .map((m) => ({
          role: m.role === "assistant" ? "model" : "user",
          parts: [{ text: m.content }],
        }));

      const body: Record<string, unknown> = {
        ...(systemParts.length > 0
          ? { systemInstruction: { parts: [{ text: systemParts.join("\n\n") }] } }
          : {}),
        contents,
        generationConfig: {
          temperature,
          maxOutputTokens,
          thinkingConfig: { thinkingLevel: config.thinkingLevel },
        },
      };
      return postGenerateContent(config, fetchImpl, body);
    },
  };
}

async function postGenerateContent(
  config: GeminiConfig,
  fetchImpl: typeof fetch,
  body: Record<string, unknown>
): Promise<LlmResponse> {
  const url = `${ENDPOINT}/${encodeURIComponent(config.model)}:generateContent`;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), config.timeoutMs);
  try {
    let response: Response;
    try {
      response = await fetchImpl(url, {
        method: "POST",
        headers: { "x-goog-api-key": config.apiKey, "Content-Type": "application/json" },
        body: JSON.stringify(body),
        signal: controller.signal,
      });
    } catch (error) {
      const timedOut = error instanceof Error && error.name === "AbortError";
      throw new LlmError(
        timedOut ? `Gemini request timed out after ${config.timeoutMs} ms` : `Gemini network error: ${redact(describe(error), config.apiKey)}`,
        true
      );
    }

    if (!response.ok) {
      const { message, retryDelayMs } = await errorDetail(response, config.apiKey);
      const retryable = response.status === 408 || response.status === 429 || response.status >= 500;
      const headerDelay = parseRetryAfterHeader(response.headers.get("retry-after"));
      throw new LlmError(
        `Gemini returned HTTP ${response.status}${message ? `: ${message}` : ""}`,
        retryable,
        response.status,
        headerDelay ?? retryDelayMs
      );
    }

    let data: GeminiResponse;
    try {
      data = (await response.json()) as GeminiResponse;
    } catch {
      throw new LlmError("Gemini returned a body that is not JSON", true, response.status);
    }

    if (data.promptFeedback?.blockReason) {
      throw new LlmError(`Gemini blocked the prompt: ${data.promptFeedback.blockReason}`, false);
    }
    const candidate = data.candidates?.[0];
    if (candidate?.finishReason && BLOCKED_FINISH_REASONS.has(candidate.finishReason)) {
      throw new LlmError(`Gemini stopped the response: ${candidate.finishReason}`, false);
    }
    const text = (candidate?.content?.parts ?? [])
      .filter((part) => !part.thought)
      .map((part) => part.text ?? "")
      .join("");
    const usage = data.usageMetadata;
    return {
      content: text,
      model: data.modelVersion ?? config.model,
      finishReason: candidate?.finishReason,
      usage: usage
        ? {
            promptTokens: usage.promptTokenCount,
            outputTokens: usage.candidatesTokenCount,
            thinkingTokens: usage.thoughtsTokenCount,
            cachedTokens: usage.cachedContentTokenCount ?? 0,
            totalTokens: usage.totalTokenCount,
          }
        : undefined,
    };
  } finally {
    clearTimeout(timer);
  }
}

interface GeminiResponse {
  candidates?: { finishReason?: string; content?: { parts?: { text?: string; thought?: boolean }[] } }[];
  promptFeedback?: { blockReason?: string };
  modelVersion?: string;
  usageMetadata?: {
    promptTokenCount?: number;
    candidatesTokenCount?: number;
    thoughtsTokenCount?: number;
    cachedContentTokenCount?: number;
    totalTokenCount?: number;
  };
}

async function errorDetail(response: Response, key: string): Promise<{ message: string; retryDelayMs?: number }> {
  try {
    const body = (await response.json()) as {
      error?: { message?: unknown; details?: { retryDelay?: unknown }[] };
    };
    const message = typeof body.error?.message === "string" ? redact(body.error.message.slice(0, 300), key) : "";
    const delay = body.error?.details?.map((d) => d.retryDelay).find((d): d is string => typeof d === "string");
    return { message, retryDelayMs: delay ? parseSeconds(delay) : undefined };
  } catch {
    return { message: "" };
  }
}

/** Retry-After as seconds (the common form) or as an HTTP date. */
export function parseRetryAfterHeader(value: string | null): number | undefined {
  if (!value) return undefined;
  const seconds = Number(value);
  if (Number.isFinite(seconds)) return Math.max(0, seconds * 1000);
  const date = Date.parse(value);
  return Number.isNaN(date) ? undefined : Math.max(0, date - Date.now());
}

/** Parses durations like "3s" or "0.5s" from Google error details. */
export function parseSeconds(value: string): number | undefined {
  const match = /^(\d+(?:\.\d+)?)s$/.exec(value.trim());
  return match ? Number(match[1]) * 1000 : undefined;
}

export function redact(text: string, secret: string): string {
  return secret ? text.split(secret).join("[redacted]") : text;
}

function describe(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}
