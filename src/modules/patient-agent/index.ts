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
  type AvatarStyle,
  type SpeakerAttributes,
  type VoiceSelection,
} from "./presentation";
export {
  openAIVoiceFor,
  VOICE_EMOTION_TO_AVATAR_MOOD,
  type CaseEmotion,
  type ClinicalPatientPayloadWithSpeaker,
  type GeminiVoiceName,
  type OpenAIVoiceName,
  type PatientSpeakerMeta,
  type SpeakerVoiceProfile,
} from "./session-contract";
