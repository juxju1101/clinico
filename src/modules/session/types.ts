import type React from "react";
import type {
  AvatarConfig,
  AvatarController,
  AvatarGesture,
  AvatarMood,
} from "@/modules/avatar/types";
import type {
  AudioVisemeBands,
  VoiceEmotion,
  VoiceEmotionEvent,
  VoiceHistoryTurn,
  VoiceProvider,
  VoiceStatus,
  MicrophoneStatus,
  VoiceTranscriptEvent,
} from "@/modules/voice";
import type { VipEventBus } from "@/types/events";
import type { EmotionState } from "@/types/patient";

/**
 * Agnostic metadata describing the simulated patient for UI display and avatar presentation.
 * Intentionally decoupled from internal Patient Engine case schemas or medical fact definitions.
 */
export interface ClinicalPatientMeta {
  id?: string;
  name: string;
  age?: number;
  sex?: "M" | "F" | "non-binary" | "male" | "female";
  department?: string;
  setting?: string;
  chiefComplaint?: string;
  voiceName?: string;
  avatarUrl?: string;
  baselineEmotion?: VoiceEmotion;
}

/**
 * Optional speaker metadata when the person heard/seen in the consultation differs
 * from the patient in `patientMeta` (e.g., caregiver / parent interviews).
 */
export interface ClinicalSpeakerMeta {
  id?: string;
  name?: string;
  age?: number;
  sex?: "M" | "F" | "non-binary" | "male" | "female";
  relationship?: string;
  voiceName?: string;
  avatarUrl?: string;
  baselineEmotion?: VoiceEmotion;
  emotionalBaseline?: string;
}

/**
 * Clean contract passed from the Patient Engine (or a mock harness) into `useClinicalSession`.
 */
export interface ClinicalPatientPayload {
  /** Compiled system prompt driving the simulated patient persona. */
  systemPrompt: string;
  /** Optional 1-10 difficulty level (1 = cooperative, 10 = guarded/evasive). */
  difficultyLevel?: number;
  /** Display & presentation metadata for header, sidebar, and avatar rig. */
  patientMeta?: ClinicalPatientMeta;
  /** Optional speaker override for caregiver interviews (falls back to `patientMeta`). */
  speakerMeta?: ClinicalSpeakerMeta;
  /** Optional list of uncovered clinical history topics for coaching hints. */
  openTopics?: string[];
  /** Optional opaque case identifier for voice session correlation. */
  caseId?: string;
}

export type ClinicalSessionPhase =
  | "idle"
  | "starting"
  | "active"
  | "swapping"
  | "reconnecting"
  | "ended"
  | "error";

export type AvatarCameraView = NonNullable<AvatarConfig["cameraView"]>;

/**
 * "avatar": a 3D avatar presents the speaker.
 * "audio_only": no avatar asset fits the speaker (e.g. a man, a child or an older
 * adult while only an adult woman exists), so the session is voice-only with a
 * placeholder instead of showing someone else.
 */
export type AvatarMode = "avatar" | "audio_only";

export interface ClinicalAvatarStageProps {
  audioBandsRef?: React.RefObject<AudioVisemeBands>;
  latestPatientText?: string;
  isSpeaking?: boolean;
  emotion?: VoiceEmotion;
  /** Optional 1..10 difficulty level (preferred over inverting `difficultyIntensity`). */
  difficultyLevel?: number;
  /** Normalized 0.35..1.0 intensity derived from difficulty or emotional state. */
  difficultyIntensity?: number;
  personaPresentation?: {
    sex?: "M" | "F";
    age?: number;
  };
  avatarUrl?: string;
  /** Defaults to "avatar". With "audio_only", no avatar is loaded and `avatarUrl` is ignored. */
  avatarMode?: AvatarMode;
  cameraView?: AvatarCameraView;
  onCameraViewChange?: (view: AvatarCameraView) => void;
  onControllerReady?: (controller: AvatarController) => void;
  className?: string;
  children?: React.ReactNode;
}

export interface UseClinicalSessionOptions {
  providerOverride?: VoiceProvider;
  initialMuted?: boolean;
  enableSpacebarPtt?: boolean;
  silenceNudgeMs?: number;
  eventBus?: VipEventBus;
  initialCameraView?: AvatarCameraView;
  onTranscript?: (event: VoiceTranscriptEvent) => void;
  onEmotion?: (event: VoiceEmotionEvent) => void;
  onError?: (error: Error) => void;
}

export interface StartSessionOptions {
  /** Prior conversation turns to preserve context across reconnects or voice overrides. */
  historyTurns?: VoiceHistoryTurn[];
  /** When true, keep the existing UI transcript, emotion history, and elapsed timer. */
  preserveTranscript?: boolean;
}

export interface SwapPatientOptions {
  /** Automatically connect the new patient payload immediately after teardown. Defaults to false. */
  autoStart?: boolean;
}

export interface UseClinicalSessionReturn {
  phase: ClinicalSessionPhase;
  voiceStatus: VoiceStatus;
  microphoneStatus: MicrophoneStatus | null;
  provider: VoiceProvider;
  activeVoice: string | null;
  availableProviders: { gemini: boolean; openai: boolean };
  activePayload: ClinicalPatientPayload | null;
  sessionGeneration: number;
  isConnected: boolean;
  isConnecting: boolean;
  isReconnecting: boolean;
  isSwapping: boolean;
  isSpeaking: boolean;
  isMuted: boolean;
  isOutputMuted: boolean;
  isPttActive: boolean;
  emotion: VoiceEmotion;
  avatarEmotion: EmotionState;
  avatarMood: AvatarMood;
  avatarMode: AvatarMode;
  difficultyLevel: number;
  difficultyIntensity: number;
  cameraView: AvatarCameraView;
  latencyMs: number | null;
  elapsedSeconds: number;
  formattedDuration: string;
  transcript: VoiceTranscriptEvent[];
  emotionHistory: VoiceEmotionEvent[];
  error: string | null;
  audioAmplitude: number;
  audioBandsRef: React.RefObject<AudioVisemeBands>;
  latestPatientTextRef: React.RefObject<string>;
  avatarStageProps: ClinicalAvatarStageProps;
  startSession: (
    payload: ClinicalPatientPayload,
    options?: StartSessionOptions
  ) => Promise<void>;
  endSession: () => Promise<void>;
  resetSession: () => Promise<void>;
  swapPatient: (
    nextPayload: ClinicalPatientPayload,
    options?: SwapPatientOptions
  ) => Promise<void>;
  sendMessage: (text: string) => Promise<void>;
  sendSystemNudge: (instruction: string) => Promise<boolean>;
  setMuted: (muted: boolean) => void;
  setOutputMuted: (muted: boolean) => void;
  resumeOutputAudio: () => void;
  toggleMuted: () => void;
  setCameraView: (view: AvatarCameraView) => void;
  triggerGesture: (gesture: AvatarGesture) => void;
  bindAvatarController: (controller: AvatarController | null) => void;
  clearError: () => void;
}

export interface ClinicalSessionSlots {
  renderHeader?: (session: UseClinicalSessionReturn) => React.ReactNode;
  renderSidebar?: (session: UseClinicalSessionReturn) => React.ReactNode;
  renderStage?: (session: UseClinicalSessionReturn) => React.ReactNode;
  renderTranscript?: (session: UseClinicalSessionReturn) => React.ReactNode;
  renderFooter?: (session: UseClinicalSessionReturn) => React.ReactNode;
}

export interface CoachHintTranscriptTurn {
  speaker: "student" | "patient";
  text: string;
}

export interface CoachHintFactPayload {
  id: string;
  category: string;
  label: string;
  detail?: string;
  isCritical?: boolean;
  onFile?: boolean;
  finding?: "present" | "absent";
  topics?: string[];
  points?: number;
}

export interface CoachHintRequest {
  transcript: CoachHintTranscriptTurn[];
  openTopics?: string[];
  difficultyLevel?: number;
  caseKey?: string;
  caseId?: string;
  revealedFactIds?: string[];
  patientSex?: string;
  patientName?: string;
  intervieweeRelationship?: string;
  previousHintTopics?: string[];
  facts?: CoachHintFactPayload[];
}

export interface CoachHintResponse {
  hint: string;
  targetTopic: string;
  latencyMs: number;
  model: string;
  allDiscovered?: boolean;
}

export interface CoachHintEntry {
  id: string;
  hint: string;
  targetTopic: string;
  timestamp: number;
  latencyMs: number;
}

export interface UseCoachHintOptions {
  transcript: CoachHintTranscriptTurn[];
  openTopics?: string[];
  difficultyLevel?: number;
  caseKey?: string;
  caseId?: string;
  revealedFactIds?: string[];
  patientSex?: string;
  patientName?: string;
  intervieweeRelationship?: string;
  previousHintTopics?: string[];
  facts?: CoachHintFactPayload[];
  /** Minimum milliseconds between requests (default: 1500ms). */
  cooldownMs?: number;
}

export interface UseCoachHintReturn {
  hint: string | null;
  targetTopic: string | null;
  isLoading: boolean;
  error: string | null;
  lastUpdatedAt: number | null;
  history: CoachHintEntry[];
  requestHint: (override?: Partial<CoachHintRequest>) => Promise<CoachHintResponse | null>;
  clearHint: () => void;
}
