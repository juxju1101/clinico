import type { ReactNode, RefObject } from "react";
import type { EmotionState } from "@/types/patient";
import type {
  AvatarCameraView,
  AvatarController,
  LipSyncBands,
  PersonaPresentation,
} from "./types";

export type AvatarRendererKind = "2d" | "3d";

export interface LipSyncFrame {
  amplitude: number; // 0..1
  viseme?: string;
}

export interface AvatarViewportProps {
  emotion: EmotionState;
  isSpeaking?: boolean;
  isListening?: boolean;
  isThinking?: boolean;
  lipSync?: LipSyncFrame;
  renderer?: AvatarRendererKind;
  preset?: string;
  patientName?: string;
  patientMeta?: string;
  audioEnabled?: boolean;
  onToggleAudio?: () => void;
  topActions?: ReactNode;
  size?: "md" | "lg";
  stageMinHeightClass?: string;
  className?: string;
  /** Live clinical finding telemetry for HUD callouts */
  discoveredFactsCount?: number;
  totalFactsCount?: number;
  hasNewFinding?: boolean;
  onOpenChart?: () => void;
  turnCount?: number;
  /** Optional live clinical session passthrough props for ClinicalAvatarStage */
  audioBandsRef?: RefObject<LipSyncBands>;
  latestPatientText?: string;
  difficultyLevel?: number;
  difficultyIntensity?: number;
  personaPresentation?: PersonaPresentation;
  avatarUrl?: string;
  avatarMode?: "avatar" | "audio_only";
  cameraView?: AvatarCameraView;
  onCameraViewChange?: (view: AvatarCameraView) => void;
  onControllerReady?: (controller: AvatarController) => void;
}
