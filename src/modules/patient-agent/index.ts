export { buildConversationPrompt, CONVERSATION_PROMPT_VERSION, describeVoice, type ConversationPromptOptions } from "./conversation-prompt";
export { formatTranscript, InterviewSession, type InterviewOptions, type InterviewTranscript, type InterviewTurn } from "./interview";
export {
  EMOTION_TO_VOICE,
  GENERIC_OPEN_TOPICS,
  toSessionPayload,
  type CompatibilityNote,
  type PresentationConfig,
  type SessionPayloadOptions,
  type SessionPayloadResult,
} from "./session-payload";
export {
  AVATAR_ASSETS,
  selectAvatar,
  selectVoice,
  VOICE_CATALOG,
  type AvatarSelection,
  type SpeakerAttributes,
  type VoiceSelection,
} from "./presentation";
export {
  GEMINI_TO_OPENAI_VOICE,
  GEMINI_VOICE_NAMES,
  OPENAI_VOICE_NAMES,
  VOICE_EMOTION_TO_AVATAR_MOOD,
  VOICE_EMOTIONS,
  type CaseEmotion,
  type ClinicalPatientMeta,
  type ClinicalPatientPayload,
  type ClinicalPatientPayloadWithSpeaker,
  type ClinicalSpeakerMeta,
  type SpeakerVoiceProfile,
  type VoiceEmotion,
} from "./session-contract";
