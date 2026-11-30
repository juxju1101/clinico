import { GeminiLiveAdapter } from "./geminiAdapter";
import type {
  VoiceAdapter,
  VoiceAdapterCallbacks,
  VoiceProvider,
} from "./types";

export function createVoiceAdapter(
  _provider: VoiceProvider = "gemini",
  callbacks?: VoiceAdapterCallbacks
): VoiceAdapter {
  return new GeminiLiveAdapter(callbacks);
}
