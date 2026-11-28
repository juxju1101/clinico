import type { ReactNode } from "react";
import type { EmotionState } from "@/types/patient";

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
  className?: string;
}
