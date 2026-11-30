import { createGeminiClient, describeGeminiConfig, readGeminiConfig } from "./gemini";
import { LlmConfigError, type LlmClient } from "./types";

/**
 * Chooses the text LLM provider for every patient-engine task.
 * LLM_PROVIDER = "gemini" (default). Task code calls this and
 * never constructs a provider client itself.
 */
export const LLM_PROVIDERS = ["gemini"] as const;
export type LlmProvider = (typeof LLM_PROVIDERS)[number];
export const DEFAULT_LLM_PROVIDER: LlmProvider = "gemini";

export interface ConfiguredLlm {
  provider: LlmProvider;
  model: string;
  client: LlmClient;
  /** Safe to print: never contains the key. */
  description: string;
}

export function readLlmProvider(env: Record<string, string | undefined> = process.env): LlmProvider {
  const value = env.LLM_PROVIDER?.trim().toLowerCase() || DEFAULT_LLM_PROVIDER;
  if (!(LLM_PROVIDERS as readonly string[]).includes(value)) {
    throw new LlmConfigError(`LLM_PROVIDER must be one of ${LLM_PROVIDERS.join(", ")} (got "${env.LLM_PROVIDER}")`);
  }
  return value as LlmProvider;
}

export function createLlmFromEnv(env: Record<string, string | undefined> = process.env): ConfiguredLlm {
  const provider = readLlmProvider(env);
  const config = readGeminiConfig(env);
  return { provider, model: config.model, client: createGeminiClient(config), description: `Gemini ${describeGeminiConfig(config)}` };
}
