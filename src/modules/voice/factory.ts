import { GeminiLiveAdapter } from "./geminiAdapter";
import { OpenAIRealtimeAdapter } from "./openaiAdapter";
import type {
  VoiceAdapter,
  VoiceAdapterCallbacks,
  VoiceProvider,
} from "./types";

export function createVoiceAdapter(
  provider: VoiceProvider,
  callbacks?: VoiceAdapterCallbacks
): VoiceAdapter {
  if (provider === "openai") {
    return new OpenAIRealtimeAdapter(callbacks);
  }
  return new GeminiLiveAdapter(callbacks);
}
