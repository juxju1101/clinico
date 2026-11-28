import type { Emotion } from "../patient-case/types";
import type { VoiceEmotion } from "./session-contract";

/**
 * Every case emotion -> the voice contract's VoiceEmotion. Total: no emotion is
 * dropped. Lossy mappings (exact: false) are reported in `compatibility`; the
 * original value is kept in speakerMeta.emotionalBaseline, and the conversation
 * prompt still plays the original emotion.
 */
export const EMOTION_TO_VOICE: Record<Emotion, { to: VoiceEmotion; exact: boolean; reason?: string }> = {
  anxious: { to: "anxious", exact: true },
  defensive: { to: "defensive", exact: true },
  in_pain: { to: "in_pain", exact: true },
  relieved: { to: "relieved", exact: true },
  neutral: { to: "calm", exact: false, reason: "calm is the voice contract's resting state" },
  cooperative: { to: "calm", exact: false, reason: "willingness is not an expression; shown as the resting state" },
  confused: { to: "calm", exact: false, reason: "VoiceEmotion has no confusion; calm avoids implying fear or pain" },
  distressed: { to: "anxious", exact: false, reason: "VoiceEmotion has no distress; anxious is the closest negative state" },
};
