/**
 * Photorealistic avatar faces (avatar-v2 experiment, Simli Trinity-2 presets).
 *
 * Preset faces are Simli's own template avatars, available on the free plan.
 * Simli does not label age or sex; "sex" below is read from the preset name and
 * Simli's sample code ("the default face is a woman" for Anna) and must be
 * verified visually in /dev/avatar-v2 before relying on it. No preset is a
 * child or an obviously older adult, so those speakers keep the existing
 * fallback (TalkingHead or audio-only).
 */

export interface RealisticFace {
  id: string;
  name: string;
  sex: "female" | "male";
  /** How the sex was established. */
  source: "simli-docs" | "name-only";
}

export const SIMLI_PRESET_FACES: readonly RealisticFace[] = [
  { id: "14c60d62-6ebf-424d-b626-1f4f91c33b04", name: "Anna", sex: "female", source: "simli-docs" },
  { id: "f735e62c-dce7-4c0b-8e85-1c7e21774c45", name: "Sara", sex: "female", source: "name-only" },
  { id: "084479bf-de7c-4df0-8d9c-5484193ecd27", name: "Mei", sex: "female", source: "name-only" },
  { id: "a36d66df-a23d-4569-996b-d0e990019857", name: "Lukas", sex: "male", source: "name-only" },
  { id: "99767950-9d68-4783-a305-9118006d3363", name: "Mateo", sex: "male", source: "name-only" },
  { id: "03ce3ee8-db97-4150-a333-8f643d48fee9", name: "Daniel", sex: "male", source: "name-only" },
  { id: "9fcd5739-bf66-49a5-b525-d02d7f0bc2fc", name: "Hank", sex: "male", source: "name-only" },
];

const DEFAULT_FACE: Record<"female" | "male", string> = {
  female: "14c60d62-6ebf-424d-b626-1f4f91c33b04", // Anna
  male: "a36d66df-a23d-4569-996b-d0e990019857", // Lukas
};

const FACE_ID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export const isFaceId = (value: unknown): value is string => typeof value === "string" && FACE_ID.test(value);

export type RealisticFaceSelection =
  | { supported: true; face: RealisticFace }
  | { supported: false; reason: string };

/**
 * The speaker's face (the caregiver in a caregiver interview), from the
 * session's speakerMeta sex and age. Adults 18-64 only; never another sex or age.
 */
export function selectRealisticFace(speaker: { sex?: string; age?: number }): RealisticFaceSelection {
  const sex = speaker.sex === "male" || speaker.sex === "M" ? "male" : speaker.sex === "female" || speaker.sex === "F" ? "female" : undefined;
  if (!sex) return { supported: false, reason: "speaker sex unknown or not female/male: no matching face" };
  if (speaker.age === undefined || speaker.age < 18 || speaker.age > 64) {
    return { supported: false, reason: `no preset face for age ${speaker.age ?? "unknown"} (presets are adults)` };
  }
  return { supported: true, face: SIMLI_PRESET_FACES.find((f) => f.id === DEFAULT_FACE[sex])! };
}

/** Published Simli prices (USD per minute): free plan 50 min/month, paid plans $0.009-0.01. */
export const SIMLI_COST_PER_MINUTE = { free: 0, hobby: 0.01, pro: 0.0095, scale: 0.009 } as const;
