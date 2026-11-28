export {
  AudioBandSmoother,
  MediaStreamAmplitudeMonitor,
  MicrophoneCapture,
  PcmAudioPlayer,
  TARGET_INPUT_SAMPLE_RATE,
  TARGET_OUTPUT_SAMPLE_RATE,
  ZERO_AUDIO_BANDS,
  acquirePreferredMicrophoneStream,
  base64ToInt16,
  computeFrequencyBands,
  computeRmsAmplitude,
  float32ToInt16Pcm,
  int16ToBase64,
  int16ToFloat32Pcm,
  resampleFloat32,
  selectPreferredMicDeviceId,
  type AudioVisemeBands,
  type MicrophoneCaptureOptions,
} from "./audioIO";
export { createVoiceAdapter } from "./factory";
export { GeminiLiveAdapter } from "./geminiAdapter";
export { OpenAIRealtimeAdapter } from "./openaiAdapter";
export {
  SET_EMOTION_TOOL_DESCRIPTION,
  SET_EMOTION_TOOL_NAME,
  VOICE_EMOTIONS,
  enrichSystemPromptWithEmotionTool,
  isVoiceEmotion,
  resolveGeminiVoiceName,
  resolveOpenAIVoiceName,
  voiceEmotionToAvatarEmotion,
  type VoiceAdapter,
  type VoiceAdapterCallbacks,
  type VoiceConfigResponse,
  type VoiceConnectConfig,
  type VoiceEmotion,
  type VoiceEmotionEvent,
  type VoiceProvider,
  type VoiceStatus,
  type VoiceTranscriptEvent,
} from "./types";
export {
  useVoiceSession,
  type UseVoiceSessionOptions,
  type UseVoiceSessionReturn,
} from "./useVoiceSession";
