/**
 * Provider-neutral types for every text LLM call in the patient engine.
 * Task code (B2 generation, B7 disclosure tracking, B9, B10) depends only on
 * these types, never on the Gemini client directly.
 */

export interface LlmRequest {
  /** Stable name for the task, e.g. "patient_case". Used in logs and tests. */
  schemaName: string;
  system: string;
  user: string;
  /** Response schema written as JSON Schema draft 2020-12. The client converts it for the provider. */
  jsonSchema: Record<string, unknown>;
}

export interface LlmUsage {
  promptTokens?: number;
  outputTokens?: number;
  /** Tokens spent on internal reasoning. They count against the output limit. */
  thinkingTokens?: number;
  /** Input tokens served from Gemini's cache (implicit or explicit). Absent or 0 means no cache hit. */
  cachedTokens?: number;
  totalTokens?: number;
}

export interface LlmResponse {
  /** The model's text, expected to be a JSON document when a schema was given. */
  content: string;
  /** The model that actually answered, if the provider reports it. */
  model: string;
  /** Why generation stopped, as the provider reports it (for example STOP or MAX_TOKENS). */
  finishReason?: string;
  usage?: LlmUsage;
}

export interface LlmClient {
  complete(request: LlmRequest): Promise<LlmResponse>;
}

/**
 * A failed call. `retryable` marks transient failures (timeouts, rate limits,
 * server errors). `retryAfterMs` carries the provider's own wait hint, if any.
 */
export class LlmError extends Error {
  constructor(
    message: string,
    readonly retryable: boolean,
    readonly status?: number,
    readonly retryAfterMs?: number
  ) {
    super(message);
    this.name = "LlmError";
  }
}

/** One message in a plain-text conversation (no JSON mode, no schema). */
export interface ChatMessage {
  role: "system" | "user" | "assistant";
  content: string;
}

/** A conversational text client: the whole history goes in, one reply comes out. */
export interface ChatClient {
  chat(messages: ChatMessage[]): Promise<LlmResponse>;
}

/** Missing or malformed configuration. Never retried. */
export class LlmConfigError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "LlmConfigError";
  }
}
