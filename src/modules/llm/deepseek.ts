import { LlmConfigError, LlmError, type ChatClient, type ChatMessage, type LlmClient, type LlmRequest, type LlmResponse } from "./types";
import { parseRetryAfterHeader, redact } from "./gemini";
import { toGeminiSchema } from "./schema";

/**
 * DeepSeek client (OpenAI-compatible chat completions). The key is read from
 * DEEPSEEK_API_KEY on the server only, sent as a bearer token, and redacted
 * from every error message.
 *
 * DeepSeek offers JSON mode but not schema-enforced output (json_schema is
 * rejected with "This response_format type is unavailable"). So the compact
 * response schema is appended to the system message. It is identical on every
 * request, which lets DeepSeek's automatic prefix cache reuse it. The task's
 * own validator remains the authority on every answer.
 */

export const DEFAULT_DEEPSEEK_MODEL = "deepseek-flash";
export const DEFAULT_DEEPSEEK_TIMEOUT_MS = 120_000;
/** Default output token cap for JSON generation (keeps responses bounded and fast). */
export const DEEPSEEK_MAX_OUTPUT_TOKENS = 4_096;
export const DEEPSEEK_THINKING_LEVELS = ["none", "low", "medium", "high"] as const;
export type DeepSeekThinking = (typeof DEEPSEEK_THINKING_LEVELS)[number];

export interface DeepSeekConfig {
  apiKey: string;
  model: string;
  timeoutMs: number;
  /** "none" disables thinking; other values enable it with that reasoning effort. */
  thinking: DeepSeekThinking;
}

export function readDeepSeekConfig(env: Record<string, string | undefined> = process.env): DeepSeekConfig {
  const apiKey = env.DEEPSEEK_API_KEY?.trim();
  if (!apiKey) {
    throw new LlmConfigError("DEEPSEEK_API_KEY is not set. Add it to .env (see .env.example). Prompt previews work without it.");
  }
  const timeout = env.DEEPSEEK_TIMEOUT_MS ? Number(env.DEEPSEEK_TIMEOUT_MS) : DEFAULT_DEEPSEEK_TIMEOUT_MS;
  if (!Number.isFinite(timeout) || timeout <= 0) {
    throw new LlmConfigError("DEEPSEEK_TIMEOUT_MS must be a positive number of milliseconds");
  }
  const thinking = (env.DEEPSEEK_THINKING?.trim().toLowerCase() || "none") as DeepSeekThinking;
  if (!(DEEPSEEK_THINKING_LEVELS as readonly string[]).includes(thinking)) {
    throw new LlmConfigError(`DEEPSEEK_THINKING must be one of ${DEEPSEEK_THINKING_LEVELS.join(", ")} (got "${env.DEEPSEEK_THINKING}")`);
  }
  return { apiKey, model: env.DEEPSEEK_MODEL?.trim() || DEFAULT_DEEPSEEK_MODEL, timeoutMs: timeout, thinking };
}

export function describeDeepSeekConfig(config: DeepSeekConfig): string {
  return `DeepSeek model ${config.model}, thinking ${config.thinking}, timeout ${config.timeoutMs} ms, key ${config.apiKey ? "set" : "missing"}`;
}

export interface DeepSeekClientOptions {
  temperature?: number;
  maxOutputTokens?: number;
  fetchImpl?: typeof fetch;
}

/** The system message actually sent: task instructions, then the response schema. */
export function deepSeekSystemMessage(request: LlmRequest): string {
  return `${request.system}\n\nReturn one compact, minified single-line JSON object (no indentation, newlines, or extra whitespace) that follows this JSON Schema:\n${JSON.stringify(toGeminiSchema(request.jsonSchema))}`;
}

export function createDeepSeekClient(config: DeepSeekConfig, options: DeepSeekClientOptions = {}): LlmClient {
  const fetchImpl = options.fetchImpl ?? fetch;
  const temperature = options.temperature ?? 0.7;
  const maxTokens = options.maxOutputTokens ?? DEEPSEEK_MAX_OUTPUT_TOKENS;

  return {
    complete(request: LlmRequest): Promise<LlmResponse> {
      return postChatCompletion(config, fetchImpl, {
        model: config.model,
        messages: [
          { role: "system", content: deepSeekSystemMessage(request) },
          { role: "user", content: request.user },
        ],
        response_format: { type: "json_object" },
        ...thinkingFields(config),
        temperature,
        max_tokens: maxTokens,
        stream: false,
      });
    },
  };
}

/** Default reply budget for plain-text conversation turns. */
export const DEEPSEEK_CHAT_MAX_TOKENS = 2_048;

/**
 * Plain-text conversation: the full message history goes in, one reply comes
 * out. No JSON mode and no schema. Same endpoint, errors, redaction and usage
 * reporting as the JSON client.
 */
export function createDeepSeekChat(config: DeepSeekConfig, options: DeepSeekClientOptions = {}): ChatClient {
  const fetchImpl = options.fetchImpl ?? fetch;
  const temperature = options.temperature ?? 0.8;
  const maxTokens = options.maxOutputTokens ?? DEEPSEEK_CHAT_MAX_TOKENS;
  return {
    chat(messages: ChatMessage[]): Promise<LlmResponse> {
      return postChatCompletion(config, fetchImpl, {
        model: config.model,
        messages,
        ...thinkingFields(config),
        temperature,
        max_tokens: maxTokens,
        stream: false,
      });
    },
  };
}

function thinkingFields(config: DeepSeekConfig): Record<string, unknown> {
  return config.thinking === "none"
    ? { thinking: { type: "disabled" } }
    : { thinking: { type: "enabled" }, reasoning_effort: config.thinking };
}

async function postChatCompletion(config: DeepSeekConfig, fetchImpl: typeof fetch, body: Record<string, unknown>): Promise<LlmResponse> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), config.timeoutMs);
  try {
    let response: Response;
    try {
      response = await fetchImpl("https://api.deepseek.com/chat/completions", {
        method: "POST",
        headers: { Authorization: `Bearer ${config.apiKey}`, "Content-Type": "application/json" },
        body: JSON.stringify(body),
        signal: controller.signal,
      });
    } catch (error) {
      const timedOut = error instanceof Error && error.name === "AbortError";
      const detail = error instanceof Error ? error.message : String(error);
      throw new LlmError(
        timedOut ? `DeepSeek request timed out after ${config.timeoutMs} ms` : `DeepSeek network error: ${redact(detail, config.apiKey)}`,
        true
      );
    }

    if (!response.ok) {
      let message = "";
      try {
        const errBody = (await response.json()) as { error?: { message?: unknown } };
        if (typeof errBody.error?.message === "string") message = redact(errBody.error.message.slice(0, 300), config.apiKey);
      } catch {
        // no body
      }
      const retryable = response.status === 408 || response.status === 429 || response.status >= 500;
      throw new LlmError(
        `DeepSeek returned HTTP ${response.status}${message ? `: ${message}` : ""}`,
        retryable,
        response.status,
        parseRetryAfterHeader(response.headers.get("retry-after"))
      );
    }

    let data: DeepSeekResponse;
    try {
      data = (await response.json()) as DeepSeekResponse;
    } catch {
      throw new LlmError("DeepSeek returned a body that is not JSON", true, response.status);
    }

    const choice = data.choices?.[0];
    if (choice?.finish_reason === "content_filter") {
      throw new LlmError("DeepSeek stopped the response: content_filter", false);
    }
    if (choice?.finish_reason === "insufficient_system_resource") {
      throw new LlmError("DeepSeek stopped the response: insufficient_system_resource", true);
    }
    const usage = data.usage;
    return {
      content: typeof choice?.message?.content === "string" ? choice.message.content : "",
      model: data.model ?? config.model,
      // Map to the shared vocabulary: "length" means the output limit was hit.
      finishReason: choice?.finish_reason === "length" ? "MAX_TOKENS" : choice?.finish_reason === "stop" ? "STOP" : choice?.finish_reason,
      usage: usage
        ? {
            promptTokens: usage.prompt_tokens,
            outputTokens: usage.completion_tokens,
            thinkingTokens: usage.completion_tokens_details?.reasoning_tokens ?? 0,
            cachedTokens: usage.prompt_cache_hit_tokens ?? usage.prompt_tokens_details?.cached_tokens ?? 0,
            totalTokens: usage.total_tokens,
          }
        : undefined,
    };
  } finally {
    clearTimeout(timer);
  }
}

interface DeepSeekResponse {
  model?: string;
  choices?: { finish_reason?: string; message?: { content?: unknown } }[];
  usage?: {
    prompt_tokens?: number;
    completion_tokens?: number;
    total_tokens?: number;
    prompt_cache_hit_tokens?: number;
    prompt_tokens_details?: { cached_tokens?: number };
    completion_tokens_details?: { reasoning_tokens?: number };
  };
}
