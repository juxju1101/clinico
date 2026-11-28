export { ClinicalAvatarStage } from "./ClinicalAvatarStage";
export {
  ClinicalSessionShell,
  type ClinicalSessionShellProps,
} from "./ClinicalSessionShell";
export { useClinicalSession } from "./useClinicalSession";
export { useCoachHint } from "./useCoachHint";
export {
  DEFAULT_AVATAR_URL,
  DEFAULT_CLINICAL_CATEGORIES,
  difficultyToIntensity,
  formatSessionDuration,
  mapVoiceEmotionToAvatar,
  normalizeDifficultyLevel,
  resolveAvatarBody,
  resolveSpeakerPresentation,
} from "./adapters";
export type {
  AvatarCameraView,
  AvatarMode,
  ClinicalAvatarStageProps,
  ClinicalPatientMeta,
  ClinicalPatientPayload,
  ClinicalSpeakerMeta,
  ClinicalSessionPhase,
  ClinicalSessionSlots,
  CoachHintEntry,
  CoachHintRequest,
  CoachHintResponse,
  CoachHintTranscriptTurn,
  SwapPatientOptions,
  UseClinicalSessionOptions,
  UseClinicalSessionReturn,
  UseCoachHintOptions,
  UseCoachHintReturn,
} from "./types";
