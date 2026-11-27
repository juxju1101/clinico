import { z } from "zod";
import { EmotionStateSchema, FactCategorySchema } from "./patient";

export const BaseEventFields = {
  sessionId: z.string().min(1),
  timestamp: z.number().int().nonnegative(),
} as const;

export const TranscriptUpdatePayloadSchema = z.object({
  id: z.string().min(1),
  speaker: z.enum(["student", "patient", "system"]),
  text: z.string(),
  isFinal: z.boolean(),
  source: z.enum(["voice", "text"]),
});

export const TranscriptUpdateEventSchema = z.object({
  type: z.literal("TRANSCRIPT_UPDATE"),
  ...BaseEventFields,
  payload: TranscriptUpdatePayloadSchema,
});

export const EmotionChangePayloadSchema = z.object({
  previousEmotion: EmotionStateSchema,
  currentEmotion: EmotionStateSchema,
  intensity: z.number().min(0).max(1),
  reason: z.string().optional(),
});

export const EmotionChangeEventSchema = z.object({
  type: z.literal("EMOTION_CHANGE"),
  ...BaseEventFields,
  payload: EmotionChangePayloadSchema,
});

export const FactRevealedPayloadSchema = z.object({
  factId: z.string().min(1),
  category: FactCategorySchema,
  label: z.string().min(1),
  detail: z.string().min(1),
  isCritical: z.boolean(),
  revealedAtTurn: z.number().int().nonnegative().optional(),
});

export const FactRevealedEventSchema = z.object({
  type: z.literal("FACT_REVEALED"),
  ...BaseEventFields,
  payload: FactRevealedPayloadSchema,
});

export const HintTriggeredPayloadSchema = z.object({
  hintId: z.string().min(1),
  category: FactCategorySchema,
  message: z.string().min(1),
  severity: z.enum(["nudge", "suggestion", "warning"]),
});

export const HintTriggeredEventSchema = z.object({
  type: z.literal("HINT_TRIGGERED"),
  ...BaseEventFields,
  payload: HintTriggeredPayloadSchema,
});

export const SessionEndPayloadSchema = z.object({
  reason: z.enum(["completed", "timeout", "aborted", "error"]),
  durationSeconds: z.number().nonnegative(),
  totalTurns: z.number().int().nonnegative(),
  revealedFactIds: z.array(z.string().min(1)),
});

export const SessionEndEventSchema = z.object({
  type: z.literal("SESSION_END"),
  ...BaseEventFields,
  payload: SessionEndPayloadSchema,
});

export const VipEventSchema = z.discriminatedUnion("type", [
  TranscriptUpdateEventSchema,
  EmotionChangeEventSchema,
  FactRevealedEventSchema,
  HintTriggeredEventSchema,
  SessionEndEventSchema,
]);

export type TranscriptUpdateEvent = z.infer<typeof TranscriptUpdateEventSchema>;
export type EmotionChangeEvent = z.infer<typeof EmotionChangeEventSchema>;
export type FactRevealedEvent = z.infer<typeof FactRevealedEventSchema>;
export type HintTriggeredEvent = z.infer<typeof HintTriggeredEventSchema>;
export type SessionEndEvent = z.infer<typeof SessionEndEventSchema>;

export type VipEvent = z.infer<typeof VipEventSchema>;
export type VipEventType = VipEvent["type"];

export type VipEventByType<T extends VipEventType> = Extract<
  VipEvent,
  { type: T }
>;

export type VipEventHandler<T extends VipEventType> = (
  event: VipEventByType<T>
) => void | Promise<void>;

export interface VipEventBus {
  on<T extends VipEventType>(
    type: T,
    handler: VipEventHandler<T>
  ): () => void;
  once<T extends VipEventType>(
    type: T,
    handler: VipEventHandler<T>
  ): () => void;
  off<T extends VipEventType>(type: T, handler: VipEventHandler<T>): void;
  emit<T extends VipEventType>(event: VipEventByType<T>): void;
}
