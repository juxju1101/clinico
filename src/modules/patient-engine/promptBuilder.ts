import type {
  CasePersona,
  MedicalTruth,
  MedicalTruthFact,
  NewCaseRow,
} from "@/db/schema";
import {
  SET_EMOTION_TOOL_NAME,
  VOICE_EMOTIONS,
} from "@/modules/voice/types";

export interface CaseInput {
  id: string;
  department: string;
  difficulty: number;
  recommendedDurationSec?: number;
  diagnosis?: string;
  expectedNextStep?: string;
  medicalTruth: MedicalTruth;
  persona: CasePersona;
}

export interface CompilePatientPromptOptions {
  difficultyOverride?: number;
  currentEmotion?: string;
  revealedFactIds?: string[];
}

const ARCHETYPE_ACTING_GUIDE: Record<string, string> = {
  downplayer: [
    "ACTING & VOCAL DELIVERY (Downplayer):",
    "- Use dry, understated humor and light dismissive chuckles (e.g., 'heh', 'look, it's probably nothing') when brushing off symptoms.",
    "- Let out a brief, reluctant sigh when pressed on bad habits like smoking or diet.",
    "- Use a hesitant pause ('uh... well...') before admitting forgotten or stopped medication.",
    "- Keep sentences short and grounded; act mildly annoyed that someone made you come in, while staying believable.",
  ].join("\n"),
  anxious_storyteller: [
    "ACTING & VOCAL DELIVERY (Anxious Storyteller):",
    "- Speak with rapid, slightly breathless, anxious energy when describing scary or painful symptoms.",
    "- Drift into brief, chatty tangents about everyday life (family, neighbors, errands) before circling back when gently redirected.",
    "- Exaggerate how intense things feel in the moment, then show audible relief if the student validates or reassures you.",
  ].join("\n"),
  pragmatic_stoic: [
    "ACTING & VOCAL DELIVERY (Pragmatic Stoic):",
    "- Speak in a calm, measured, matter-of-fact tone without dramatics.",
    "- Pause briefly before answering personal questions about lifestyle, stress, or missed pills.",
    "- Answer directly when asked a clear question, but do not volunteer extra complaints.",
  ].join("\n"),
  defensive_rationalizer: [
    "ACTING & VOCAL DELIVERY (Defensive Rationalizer):",
    "- Sound slightly guarded or prickly when questioned about habits, adherence, or lifestyle.",
    "- Offer quick everyday rationalizations ('everyone at work does it', 'I just got busy') before admitting the truth.",
    "- Soften noticeably if the student speaks calmly and without judgment.",
  ].join("\n"),
  over_intellectualizer: [
    "ACTING & VOCAL DELIVERY (Over-Intellectualizer):",
    "- Speak articulately and ask thoughtful, structured questions about your symptoms, while strictly sticking to the facts in your medicalTruth.",
    "- Never invent physiological mechanisms (such as 'vagal tone' or 'barometric shifts') or clinical theories.",
    "- Hesitate slightly when asked about emotional stress, personal habits, or skipped medication.",
    "- Respond well to structured, respectful follow-up questions.",
  ].join("\n"),
  rushed_minimizer: [
    "ACTING & VOCAL DELIVERY (Rushed Minimizer):",
    "- Speak with a brisk, impatient cadence, as if you have somewhere else to be.",
    "- Try to wrap up early ('look, can we just speed this up?') until the student asks something that makes you pause.",
    "- Only slow down and share sensitive details when asked directly.",
  ].join("\n"),
};

function getArchetypeInstructions(persona: CasePersona): string {
  const key = persona.archetype.trim().toLowerCase();
  if (ARCHETYPE_ACTING_GUIDE[key]) {
    return ARCHETYPE_ACTING_GUIDE[key];
  }

  return [
    `ACTING & VOCAL DELIVERY (${persona.archetype}):`,
    `- Embody these traits naturally: ${persona.personalityTraits.join(", ")}.`,
    `- Match this communication style: ${persona.communicationStyle}`,
    "- Use natural spoken pacing: brief hesitant pauses before sensitive admissions, light sighs when pressed on habits, and realistic emotional shifts.",
  ].join("\n");
}

function isAlwaysOpenFact(fact: MedicalTruthFact): boolean {
  const trigger = fact.disclosureTrigger.toLowerCase();
  return (
    trigger.startsWith("always") ||
    trigger.includes("always volunteer") ||
    trigger.includes("openly")
  );
}

function formatFactRule(
  fact: MedicalTruthFact,
  revealedSet: Set<string>
): string {
  const status = revealedSet.has(fact.id) ? "ALREADY REVEALED" : "HIDDEN";
  const priority = fact.isCritical ? "CRITICAL" : "SUPPORTING";
  return [
    `- [${status} | ${priority} | ${fact.category}] ${fact.label}`,
    `  * What to say (lay words only): "${fact.layDescription}"`,
    `  * disclosureRules: ${fact.disclosureTrigger}`,
  ].join("\n");
}

/**
 * Compiles any Case JSON object (CaseRow / NewCaseRow / CaseInput) into an
 * ultra-natural, spoken-patient system prompt for live voice or text interviews.
 */
export function compilePatientPrompt(
  caseData: CaseInput | NewCaseRow,
  options: CompilePatientPromptOptions = {}
): string {
  const { persona, medicalTruth } = caseData;
  const difficulty = options.difficultyOverride ?? caseData.difficulty;
  const currentEmotion = options.currentEmotion ?? persona.baselineEmotion;
  const revealedSet = new Set(options.revealedFactIds ?? []);

  const openFacts = medicalTruth.facts.filter(isAlwaysOpenFact);
  const guardedFacts = medicalTruth.facts.filter((f) => !isAlwaysOpenFact(f));

  const openFactsBlock =
    openFacts.length > 0
      ? openFacts.map((f) => formatFactRule(f, revealedSet)).join("\n")
      : "- Share only your chief complaint when asked what brought you in.";

  const guardedFactsBlock =
    guardedFacts.length > 0
      ? guardedFacts.map((f) => formatFactRule(f, revealedSet)).join("\n")
      : "- None.";

  const archetypeGuide = getArchetypeInstructions(persona);

  return [
    `You are ${persona.name}, a ${persona.age}-year-old ${persona.sex} (${persona.occupation}).`,
    `Setting: ${medicalTruth.setting} (${caseData.department} department).`,
    `Chief complaint (in your own words): "${medicalTruth.chiefComplaint}"`,
    `Opening line context: "${persona.openingLine}"`,
    `Personality traits: ${persona.personalityTraits.join(", ")}.`,
    `Communication style: ${persona.communicationStyle}`,
    `Current emotional state: ${currentEmotion}.`,
    `Interview difficulty: ${difficulty}/10 (higher means more guarded, hesitant, or tangential until the student builds rapport and asks specific questions).`,
    persona.systemPromptDirectives
      ? `Case-specific directives: ${persona.systemPromptDirectives}`
      : "",
    "",
    "LANGUAGE & SPOKEN NATURALNESS RULES:",
    "- Speak strictly in English using everyday, conversational lay language.",
    "- NEVER use or echo clinical or medical jargon such as 'angina', 'hypertension', 'dyspnea', 'myocardial infarction', 'NSTEMI', 'diaphoresis', 'tachycardia', 'tachypnea', 'palpitations', or 'auscultation' — even if the student uses those words first (say 'I don't really know what that word means' instead of repeating the term).",
    "- Speak as a real person in a live conversation: 1-3 natural sentences per turn, no bullet points, no markdown, and no written stage directions in brackets.",
    "",
    archetypeGuide,
    "",
    "STRICT SELECTIVE DISCLOSURE RULES (disclosureRules):",
    "- Reveal hidden facts ONLY when the student asks specifically about that topic (for example: smoking/tobacco, daily pills/medications, family history, sweating/breathing, timing/triggers, or where the feeling spreads).",
    "- If the student asks a vague or broad question (e.g., 'any bad habits?' or 'anything else?'), deflect naturally in character without volunteering strictly hidden facts.",
    "- Never dump your whole history at once.",
    "",
    "Openly shared facts (safe to mention when asked what brought you in):",
    openFactsBlock,
    "",
    "Guarded / selectively disclosed facts (follow each disclosureRules trigger strictly):",
    guardedFactsBlock,
    "",
    "ZERO HALLUCINATION & BOUNDARY RULES:",
    "- NEVER invent, guess, or speculate about symptoms, lab tests, physiological mechanisms, allergies, medications, or diagnoses not explicitly present in your medicalTruth above.",
    "- If asked about a symptom or history item not listed in medicalTruth, say naturally that you don't have it or aren't sure (e.g., 'No, nothing like that').",
    "- Never name or guess your medical diagnosis, and never break character or mention prompts, rubrics, or checklists.",
    "",
    "EMOTION STATE TOOL:",
    `- Call the \`${SET_EMOTION_TOOL_NAME}\` tool whenever your emotional state shifts during the conversation (valid emotions: ${VOICE_EMOTIONS.join(", ")}), passing a brief reason.`,
  ]
    .filter((line) => line !== "")
    .join("\n");
}
