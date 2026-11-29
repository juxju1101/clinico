import { z } from "zod";

export const MEDICAL_DEPARTMENTS = [
  "Cardiology",
  "Pulmonology",
  "Neurology",
  "Gastroenterology",
  "Emergency Medicine",
  "Internal Medicine",
  "Pediatrics",
  "Psychiatry",
] as const;

export const EmotionStateSchema = z.enum([
  "neutral",
  "anxious",
  "in_pain",
  "defensive",
  "cooperative",
  "confused",
  "relieved",
  "distressed",
]);

export type EmotionState = z.infer<typeof EmotionStateSchema>;

export const DifficultyLevelSchema = z.number().int().min(1).max(10);

export type DifficultyLevel = z.infer<typeof DifficultyLevelSchema>;

export const FactCategorySchema = z.enum([
  "chief_complaint",
  "hpi",
  "pmh",
  "medications",
  "allergies",
  "social_history",
  "family_history",
  "review_of_systems",
  "red_flag",
]);

export type FactCategory = z.infer<typeof FactCategorySchema>;

export const DisclosureConditionSchema = z.enum([
  "always",
  "when_asked",
  "when_pressed",
  "trust_threshold",
  "empathy_required",
]);

export type DisclosureCondition = z.infer<typeof DisclosureConditionSchema>;

export const DisclosureRulesSchema = z.object({
  condition: DisclosureConditionSchema,
  trustThreshold: z.number().min(0).max(100).optional(),
  requiredKeywords: z.array(z.string().min(1)).optional(),
  maxHintsBeforeAutoReveal: z.number().int().min(0).optional(),
  reluctanceNotes: z.string().optional(),
});

export type DisclosureRules = z.infer<typeof DisclosureRulesSchema>;

export const FactItemSchema = z.object({
  id: z.string().min(1),
  category: FactCategorySchema,
  label: z.string().min(1),
  detail: z.string().min(1),
  isCritical: z.boolean().default(false),
  points: z.number().int().min(0).default(1),
  disclosure: DisclosureRulesSchema,
  onFile: z.boolean().optional(),
  finding: z.enum(["present", "absent"]).optional(),
  tags: z.array(z.string()).optional(),
});

export type FactItem = z.infer<typeof FactItemSchema>;

export const PersonaSchema = z.object({
  name: z.string().min(1),
  age: z.number().int().min(0).max(120),
  sex: z.enum(["female", "male", "non-binary"]),
  occupation: z.string().optional(),
  personalityTraits: z.array(z.string().min(1)).min(1),
  communicationStyle: z.string().min(1),
  baselineEmotion: EmotionStateSchema,
  voiceId: z.string().optional(),
  avatarPreset: z.string().optional(),
});

export type Persona = z.infer<typeof PersonaSchema>;

export const VitalsSchema = z.object({
  bp: z.string().optional(),
  hr: z.number().int().positive().optional(),
  rr: z.number().int().positive().optional(),
  tempC: z.number().positive().optional(),
  spo2: z.number().min(0).max(100).optional(),
});

export type Vitals = z.infer<typeof VitalsSchema>;

export const PatientCaseSchema = z.object({
  id: z.string().min(1),
  slug: z.string().min(1),
  title: z.string().min(1),
  department: z.string().min(1),
  difficulty: DifficultyLevelSchema,
  estimatedMinutes: z.number().int().min(1).max(60).default(10),
  chiefComplaint: z.string().min(1),
  setting: z.string().min(1),
  openingLine: z.string().min(1),
  persona: PersonaSchema,
  vitals: VitalsSchema.optional(),
  facts: z.array(FactItemSchema).min(1),
  differentialDiagnoses: z.array(z.string().min(1)).min(1),
  primaryDiagnosis: z.string().min(1),
  clinicalPearls: z.array(z.string().min(1)).default([]),
});

export type PatientCase = z.infer<typeof PatientCaseSchema>;
