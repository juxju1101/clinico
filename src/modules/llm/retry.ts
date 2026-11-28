import { LlmError, type LlmClient, type LlmRequest, type LlmResponse } from "./types";

/**
 * The one retry policy for every LLM task. Transient failures retry with
 * exponential backoff, or with the provider's Retry-After hint when it sends one.
 * The number of retries is bounded, and fatal errors are never retried.
 */

export interface RetryOptions {
  /** Retries after the first call. Total calls = 1 + maxRetries. */
  maxRetries: number;
  sleep: (ms: number) => Promise<void>;
  baseDelayMs?: number;
  maxDelayMs?: number;
}

export const DEFAULT_MAX_RETRIES = 2;

export async function completeWithRetry(
  client: LlmClient,
  request: LlmRequest,
  options: RetryOptions
): Promise<LlmResponse> {
  return withTransientRetry(() => client.complete(request), options);
}

/** The same policy for any call: transient LlmErrors retry with backoff, everything else is thrown. */
export async function withTransientRetry<T>(call: () => Promise<T>, options: RetryOptions): Promise<T> {
  const base = options.baseDelayMs ?? 500;
  const cap = options.maxDelayMs ?? 30_000;
  for (let retry = 0; ; retry++) {
    try {
      return await call();
    } catch (error) {
      if (!(error instanceof LlmError) || !error.retryable || retry >= options.maxRetries) {
        throw error;
      }
      const delay = Math.min(cap, error.retryAfterMs ?? base * 2 ** retry);
      await options.sleep(delay);
    }
  }
}

export const realSleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));
