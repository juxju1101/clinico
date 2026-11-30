import { GeminiLiveAdapter } from "./geminiAdapter";
import type {
  VoiceAdapter,
  VoiceAdapterCallbacks,
  VoiceProvider,
} from "./types";

export function createVoiceAdapter(
  provider: VoiceProvider = "gemini",
  callbacks?: VoiceAdapterCallbacks
): VoiceAdapter {
  void provider;
  return new GeminiLiveAdapter(callbacks);
}
