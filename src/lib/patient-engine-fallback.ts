import {
  createGeminiClient,
  FAST_GEMINI_MODEL,
  readGeminiConfig,
  type LlmClient,
} from "@/modules/llm";
import { loadPatientCase } from "@/modules/patient-case/load";
import type {
  DeepReadonly,
  Emotion,
  Interviewee,
  IntervieweeRelationship,
  MedicalFact,
  PatientCaseV1,
  RequestableSex,
  VoiceAgeImpression,
} from "@/modules/patient-case/types";
import {
  generatePatientCase,
  GENERATION_PROMPT_VERSION,
  GENERATION_TOTAL_STEPS,
  measureDifficulty,
  stampProvenance,
  toStudentView,
  type GenerationProgressEvent,
  type GenerationRequest,
  type GenerationResult,
} from "@/modules/patient-generation";

/**
 * Fast multi-tier patient generation cascade:
 *  - Tier 1: `gemini-3.5-flash-lite` with `thinkingLevel: "minimal"`, 8s abort timeout, temperature 0.7
 *  - Tier 2: fast compact-prompt retry on `gemini-3.5-flash-lite` with 6s abort timeout
 *  - Tier 3: instant dynamically hydrated `PatientCaseV1` preset fallback customized with requested parameters
 */
export const PRIMARY_GENERATION_MODEL = FAST_GEMINI_MODEL;
export const PRIMARY_GENERATION_TIMEOUT_MS = 8_000;
export const PRIMARY_GENERATION_MAX_OUTPUT_TOKENS = 2_400;

export const RETRY_GENERATION_MODEL = FAST_GEMINI_MODEL;
export const RETRY_GENERATION_TIMEOUT_MS = 6_000;
export const RETRY_GENERATION_MAX_OUTPUT_TOKENS = 1_800;

export const GENERATION_TEMPERATURE = 0.7;

export type GenerationTier = "primary" | "compact-retry" | "preset-fallback";

export interface FastCascadeResult {
  ok: true;
  tier: GenerationTier;
  fallback: boolean;
  request: GenerationRequest;
  patientCase: DeepReadonly<PatientCaseV1>;
  medicalDigest: string;
  studentView: ReturnType<typeof toStudentView>;
  difficulty: ReturnType<typeof measureDifficulty>;
  attempts: GenerationResult["attempts"];
  latencyMs: number;
  corrections: string[];
  generator: string;
  promptVersion: string;
}

export interface FastCascadeOptions {
  env?: Record<string, string | undefined>;
  now?: () => Date;
  makeId?: () => string;
  onProgress?: (event: GenerationProgressEvent) => void;
  /** Dependency injection hooks for unit testing without network calls. */
  createPrimaryClient?: () => { client: LlmClient; model: string } | null;
  createRetryClient?: () => { client: LlmClient; model: string } | null;
}

interface PresetScenario {
  department: "ER" | "GP" | "specialist";
  specialty?: string;
  title: string;
  setting: string;
  referralReason: string;
  priorHistory: string[];
  vitals: { bp: string; hr: number; rr: number; tempC: number; spo2: number };
  defaultAge: number;
  occupation: string;
  background: string;
  expectedDiagnosis: string;
  differentials: string[];
  nextStep: string;
  urgency: "immediate" | "urgent" | "routine";
  objectives: Array<{
    id: string;
    area: "information_gathering" | "communication" | "clinical_reasoning";
    skill: string;
    description: string;
  }>;
  facts: Omit<MedicalFact, "reviewStatus">[];
  essentialFactIds: string[];
  redFlags: { factId: string; rationale: string }[];
  openingLine: string;
}

const FEMALE_NAMES = ["Hannah Richter", "Clara Hoffmann", "Miriam Lindner", "Elena Brandt"];
const MALE_NAMES = ["Lukas Hartmann", "Daniel Kröger", "Jonas Albrecht", "Tobias Seidel"];

function pickName(sex: RequestableSex, seed: number): string {
  const pool = sex === "male" ? MALE_NAMES : FEMALE_NAMES;
  return pool[Math.abs(seed) % pool.length];
}

function voiceAgeFor(age: number): VoiceAgeImpression {
  if (age < 13) return "child";
  if (age < 20) return "adolescent";
  if (age < 35) return "young_adult";
  if (age < 50) return "adult";
  if (age < 66) return "middle_aged";
  return "older_adult";
}

function toSnakeTag(raw: string, fallback: string): string {
  const cleaned = raw
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "_")
    .replace(/^_+|_+$/g, "")
    .slice(0, 32);
  return cleaned && /^[a-z]/.test(cleaned) ? cleaned : fallback;
}

function resolvePersonalityStyle(
  behaviours: string[] | undefined,
  difficulty: number
): {
  type: string;
  label: string;
  emotionalBaseline: Emotion;
  disclosureWillingness: "guarded" | "neutral" | "forthcoming";
  verbosity: "terse" | "moderate" | "verbose";
} {
  const joined = (behaviours ?? []).join(" ").toLowerCase();
  const primaryWord = behaviours?.[0]?.trim();

  if (joined.includes("anxious")) {
    return {
      type: toSnakeTag(primaryWord ?? "anxious", "anxious"),
      label: behaviours?.length ? behaviours.join(", ") : "Anxious",
      emotionalBaseline: "anxious",
      disclosureWillingness: difficulty >= 7 ? "guarded" : "neutral",
      verbosity: "verbose",
    };
  }
  if (joined.includes("defensive") || joined.includes("angry")) {
    return {
      type: toSnakeTag(primaryWord ?? "defensive", "defensive"),
      label: behaviours?.length ? behaviours.join(", ") : "Defensive",
      emotionalBaseline: "defensive",
      disclosureWillingness: "guarded",
      verbosity: "terse",
    };
  }
  if (joined.includes("guarded") || joined.includes("evasive") || joined.includes("reserved")) {
    return {
      type: toSnakeTag(primaryWord ?? "guarded", "guarded"),
      label: behaviours?.length ? behaviours.join(", ") : "Guarded",
      emotionalBaseline: "neutral",
      disclosureWillingness: "guarded",
      verbosity: "terse",
    };
  }
  if (joined.includes("talkative") || joined.includes("chatty")) {
    return {
      type: toSnakeTag(primaryWord ?? "talkative", "talkative"),
      label: behaviours?.length ? behaviours.join(", ") : "Talkative",
      emotionalBaseline: "cooperative",
      disclosureWillingness: "forthcoming",
      verbosity: "verbose",
    };
  }
  if (primaryWord) {
    return {
      type: toSnakeTag(primaryWord, "cooperative"),
      label: behaviours!.join(", "),
      emotionalBaseline: difficulty >= 7 ? "defensive" : "cooperative",
      disclosureWillingness: difficulty >= 7 ? "guarded" : difficulty >= 4 ? "neutral" : "forthcoming",
      verbosity: "moderate",
    };
  }

  return {
    type: difficulty >= 7 ? "guarded" : difficulty >= 4 ? "anxious" : "cooperative",
    label: difficulty >= 7 ? "Guarded" : difficulty >= 4 ? "Moderately anxious" : "Cooperative",
    emotionalBaseline: difficulty >= 7 ? "defensive" : difficulty >= 4 ? "anxious" : "cooperative",
    disclosureWillingness: difficulty >= 7 ? "guarded" : difficulty >= 4 ? "neutral" : "forthcoming",
    verbosity: "moderate",
  };
}

function selectPresetScenario(request: GenerationRequest): PresetScenario {
  const dept = request.department ?? "GP";
  const spec = request.specialty?.toLowerCase() ?? "";

  if (dept === "ER") {
    return {
      department: "ER",
      title: "Acute exertional chest tightness and shortness of breath",
      setting: "Emergency Department, acute assessment bay",
      referralReason: "Presented with sudden-onset substernal chest tightness and mild dyspnea.",
      priorHistory: ["Hypertension"],
      vitals: { bp: "148/88", hr: 102, rr: 20, tempC: 36.8, spo2: 96 },
      defaultAge: 52,
      occupation: "Logistics coordinator",
      background: "Works long shifts, under recent work stress, came in after symptoms did not ease with rest.",
      expectedDiagnosis: "Suspected acute coronary syndrome",
      differentials: ["Pulmonary embolism", "Musculoskeletal chest pain"],
      nextStep: "Obtain immediate 12-lead ECG, serial troponins, and monitor vitals.",
      urgency: "immediate",
      objectives: [
        {
          id: "lo-focused-chest-hpi",
          area: "information_gathering",
          skill: "focused_history",
          description: "Characterizes chest pain onset, radiation, exertion link, and risk factors.",
        },
        {
          id: "lo-red-flags-acs",
          area: "clinical_reasoning",
          skill: "red_flag_screening",
          description: "Screens for acute cardiopulmonary red flags and recommends urgent ECG and troponin.",
        },
      ],
      facts: [
        {
          id: "fact-cc-chest",
          category: "chief_complaint",
          topics: ["chest_pain"],
          groundTruth: { finding: "present", description: "Substernal pressure-like chest tightness for two hours." },
          awareness: "knows",
          layPhrasing: { answer: "I have a heavy tightness right across the center of my chest." },
          disclosure: { strategy: "volunteer" },
        },
        {
          id: "fact-onset-stairs",
          category: "onset",
          topics: ["onset"],
          groundTruth: { finding: "present", description: "Started abruptly two hours ago while climbing stairs." },
          awareness: "knows",
          layPhrasing: { answer: "It hit me suddenly about two hours ago walking up the stairs." },
          disclosure: { strategy: "when_asked", topics: ["onset", "timing"] },
        },
        {
          id: "fact-assoc-sweat",
          category: "associated_symptom",
          topics: ["diaphoresis"],
          groundTruth: { finding: "present", description: "Associated mild sweating and discomfort radiating to left jaw." },
          awareness: "knows",
          layPhrasing: { answer: "I broke out in a cold sweat and felt an ache up my left jaw." },
          disclosure: { strategy: "when_asked", topics: ["associated_symptoms", "radiation", "sweating"] },
        },
        {
          id: "fact-neg-fever",
          category: "associated_symptom",
          topics: ["fever"],
          groundTruth: { finding: "absent", description: "No fever, productive cough, or sharp pleuritic pain." },
          awareness: "knows",
          layPhrasing: { answer: "No fever or cough, and it doesn't stab when I breathe in." },
          disclosure: { strategy: "when_asked", topics: ["fever", "cough"] },
        },
        {
          id: "fact-pmh-htn",
          category: "past_medical_history",
          topics: ["hypertension"],
          groundTruth: { finding: "present", description: "Hypertension diagnosed six years ago." },
          awareness: "knows",
          layPhrasing: { answer: "My doctor told me I have high blood pressure about six years ago." },
          disclosure: { strategy: "when_asked", topics: ["past_medical_history", "blood_pressure"] },
        },
        {
          id: "fact-med-ramipril",
          category: "medication",
          topics: ["medications"],
          groundTruth: { finding: "present", description: "Takes ramipril 5 mg daily, occasionally misses doses." },
          awareness: "knows",
          layPhrasing: { answer: "I take ramipril each morning, though I miss it when busy." },
          disclosure: { strategy: "when_asked", topics: ["medications"] },
        },
        {
          id: "fact-allergy-none",
          category: "allergy",
          topics: ["allergies"],
          groundTruth: { finding: "absent", description: "No known drug or food allergies." },
          awareness: "knows",
          layPhrasing: { answer: "No allergies that I know of." },
          disclosure: { strategy: "when_asked", topics: ["allergies"] },
        },
        {
          id: "fact-fhx-mi",
          category: "family_history",
          topics: ["family_history"],
          groundTruth: { finding: "present", description: "Father had a myocardial infarction at age 58." },
          awareness: "knows",
          layPhrasing: { answer: "My father had a heart attack in his late fifties." },
          disclosure: { strategy: "when_asked", topics: ["family_history"] },
        },
        {
          id: "fact-shx-smoking",
          category: "social_history",
          topics: ["smoking"],
          groundTruth: { finding: "present", description: "Smokes half a pack daily for 15 years." },
          awareness: "knows",
          layPhrasing: { answer: "I still smoke about ten cigarettes a day." },
          disclosure: { strategy: "when_asked", topics: ["social_history", "smoking"] },
        },
      ],
      essentialFactIds: ["fact-cc-chest", "fact-onset-stairs", "fact-assoc-sweat", "fact-pmh-htn"],
      redFlags: [
        { factId: "fact-assoc-sweat", rationale: "Diaphoresis with jaw radiation increases acute coronary risk." },
      ],
      openingLine: "Doctor, I've had this heavy tightness in my chest for two hours and it won't let up.",
    };
  }

  if (spec.includes("cardio")) {
    return {
      department: "specialist",
      specialty: request.specialty || "Cardiology",
      title: "Recurrent episodic palpitations and lightheadedness",
      setting: "Outpatient Cardiology Clinic",
      referralReason: "Referred for recurring episodes of rapid heartbeat and brief dizziness over three weeks.",
      priorHistory: ["Mild hypertension"],
      vitals: { bp: "136/84", hr: 88, rr: 16, tempC: 36.6, spo2: 98 },
      defaultAge: 46,
      occupation: "Accountant",
      background: "Drinks three espressos daily during tax season and noticed fluttering episodes at her desk.",
      expectedDiagnosis: "Paroxysmal supraventricular tachycardia or atrial fibrillation",
      differentials: ["Hyperthyroidism", "Anxiety-related sinus tachycardia"],
      nextStep: "Order 12-lead ECG, ambulatory Holter monitor, and thyroid/electrolyte panel.",
      urgency: "urgent",
      objectives: [
        {
          id: "lo-palpitation-hpi",
          area: "information_gathering",
          skill: "focused_history",
          description: "Explores palpitation cadence, duration, triggers, and syncope screening.",
        },
        {
          id: "lo-cardiac-workup",
          area: "clinical_reasoning",
          skill: "immediate_next_step",
          description: "Plans ECG, ambulatory rhythm monitoring, and metabolic screening.",
        },
      ],
      facts: [
        {
          id: "fact-cc-palp",
          category: "chief_complaint",
          topics: ["palpitations"],
          groundTruth: { finding: "present", description: "Episodic rapid fluttering heartbeat over the past three weeks." },
          awareness: "knows",
          layPhrasing: { answer: "My heart suddenly races and flutters out of nowhere." },
          disclosure: { strategy: "volunteer" },
        },
        {
          id: "fact-onset-3w",
          category: "onset",
          topics: ["onset"],
          groundTruth: { finding: "present", description: "Episodes last 10 to 15 minutes, three times per week." },
          awareness: "knows",
          layPhrasing: { answer: "It started three weeks ago and lasts ten or fifteen minutes." },
          disclosure: { strategy: "when_asked", topics: ["onset", "duration"] },
        },
        {
          id: "fact-assoc-dizzy",
          category: "associated_symptom",
          topics: ["dizziness"],
          groundTruth: { finding: "present", description: "Mild lightheadedness during episodes without loss of consciousness." },
          awareness: "knows",
          layPhrasing: { answer: "I get slightly lightheaded, though I haven't actually fainted." },
          disclosure: { strategy: "when_asked", topics: ["dizziness", "syncope"] },
        },
        {
          id: "fact-neg-chest",
          category: "associated_symptom",
          topics: ["chest_pain"],
          groundTruth: { finding: "absent", description: "No chest pain or exertional dyspnea." },
          awareness: "knows",
          layPhrasing: { answer: "No chest pain and my breathing feels normal." },
          disclosure: { strategy: "when_asked", topics: ["chest_pain", "shortness_of_breath"] },
        },
        {
          id: "fact-pmh-htn",
          category: "past_medical_history",
          topics: ["hypertension"],
          groundTruth: { finding: "present", description: "Borderline hypertension managed with lifestyle changes." },
          awareness: "knows",
          layPhrasing: { answer: "My blood pressure runs a bit high, no other medical conditions." },
          disclosure: { strategy: "when_asked", topics: ["past_medical_history"] },
        },
        {
          id: "fact-med-none",
          category: "medication",
          topics: ["medications"],
          groundTruth: { finding: "absent", description: "No daily prescription medications; occasional ibuprofen." },
          awareness: "knows",
          layPhrasing: { answer: "I'm not on regular prescriptions, just occasional ibuprofen." },
          disclosure: { strategy: "when_asked", topics: ["medications"] },
        },
        {
          id: "fact-allergy-pen",
          category: "allergy",
          topics: ["allergies"],
          groundTruth: { finding: "present", description: "Mild rash to penicillin in childhood." },
          awareness: "knows",
          layPhrasing: { answer: "I broke out in a rash from penicillin as a child." },
          disclosure: { strategy: "when_asked", topics: ["allergies"] },
        },
        {
          id: "fact-fhx-afib",
          category: "family_history",
          topics: ["family_history"],
          groundTruth: { finding: "present", description: "Mother has atrial fibrillation diagnosed at age 62." },
          awareness: "knows",
          layPhrasing: { answer: "My mother has an irregular heartbeat and takes blood thinners." },
          disclosure: { strategy: "when_asked", topics: ["family_history"] },
        },
        {
          id: "fact-shx-caffeine",
          category: "social_history",
          topics: ["caffeine"],
          groundTruth: { finding: "present", description: "High caffeine intake (4 coffees/day) and poor sleep recently." },
          awareness: "knows",
          layPhrasing: { answer: "I've been drinking four coffees a day and sleeping five hours." },
          disclosure: { strategy: "when_asked", topics: ["social_history", "caffeine"] },
        },
      ],
      essentialFactIds: ["fact-cc-palp", "fact-onset-3w", "fact-assoc-dizzy", "fact-shx-caffeine"],
      redFlags: [
        { factId: "fact-assoc-dizzy", rationale: "Presyncope during tachycardia warrants prompt rhythm evaluation." },
      ],
      openingLine: "Thanks for seeing me. My heart has been racing out of the blue for the past few weeks.",
    };
  }

  if (spec.includes("psych")) {
    return {
      department: "specialist",
      specialty: request.specialty || "Psychiatry",
      title: "Persistent low mood, insomnia, and fatigue",
      setting: "Outpatient Psychiatry Clinic",
      referralReason: "Referred by primary care for six weeks of low mood, early morning awakening, and poor concentration.",
      priorHistory: [],
      vitals: { bp: "118/74", hr: 76, rr: 15, tempC: 36.5, spo2: 99 },
      defaultAge: 31,
      occupation: "Graphic designer",
      background: "Lives alone, recently experienced a difficult breakup and increased freelance workload.",
      expectedDiagnosis: "Major depressive episode",
      differentials: ["Adjustment disorder with depressed mood", "Hypothyroidism"],
      nextStep: "Complete full risk assessment, screen medical mimics (TSH), and discuss psychotherapy/SSRI options.",
      urgency: "routine",
      objectives: [
        {
          id: "lo-mood-hpi",
          area: "information_gathering",
          skill: "focused_history",
          description: "Assesses mood duration, sleep, appetite, anhedonia, and functional impact.",
        },
        {
          id: "lo-safety-screen",
          area: "clinical_reasoning",
          skill: "red_flag_screening",
          description: "Screens sensitively for self-harm or suicidal ideation.",
        },
      ],
      facts: [
        {
          id: "fact-cc-mood",
          category: "chief_complaint",
          topics: ["low_mood"],
          groundTruth: { finding: "present", description: "Persistent low mood and exhaustion for six weeks." },
          awareness: "knows",
          layPhrasing: { answer: "I've felt completely drained and down for about six weeks." },
          disclosure: { strategy: "volunteer" },
        },
        {
          id: "fact-onset-sleep",
          category: "onset",
          topics: ["insomnia"],
          groundTruth: { finding: "present", description: "Wakes at 4 am most mornings and cannot fall back asleep." },
          awareness: "knows",
          layPhrasing: { answer: "I wake up around four every morning and just stare at the ceiling." },
          disclosure: { strategy: "when_asked", topics: ["sleep", "onset"] },
        },
        {
          id: "fact-assoc-anhedonia",
          category: "associated_symptom",
          topics: ["anhedonia"],
          groundTruth: { finding: "present", description: "Lost interest in hobbies and struggles to focus at work." },
          awareness: "knows",
          layPhrasing: { answer: "Nothing feels enjoyable anymore and I can barely concentrate." },
          disclosure: { strategy: "when_asked", topics: ["interest", "concentration"] },
        },
        {
          id: "fact-neg-si",
          category: "associated_symptom",
          topics: ["safety"],
          groundTruth: { finding: "absent", description: "Denies suicidal ideation, self-harm plans, or mania." },
          awareness: "knows",
          layPhrasing: { answer: "No, I don't want to hurt myself, I just want to feel normal again." },
          disclosure: { strategy: "when_asked", topics: ["safety", "self_harm", "suicidal_thoughts"] },
        },
        {
          id: "fact-pmh-none",
          category: "past_medical_history",
          topics: ["past_medical_history"],
          groundTruth: { finding: "absent", description: "No prior psychiatric hospitalizations or chronic medical illness." },
          awareness: "knows",
          layPhrasing: { answer: "I've never been treated for depression or any chronic illness before." },
          disclosure: { strategy: "when_asked", topics: ["past_medical_history"] },
        },
        {
          id: "fact-med-none",
          category: "medication",
          topics: ["medications"],
          groundTruth: { finding: "absent", description: "Takes no regular medications; occasional melatonin." },
          awareness: "knows",
          layPhrasing: { answer: "Just over-the-counter melatonin sometimes, nothing prescribed." },
          disclosure: { strategy: "when_asked", topics: ["medications"] },
        },
        {
          id: "fact-allergy-none",
          category: "allergy",
          topics: ["allergies"],
          groundTruth: { finding: "absent", description: "No known drug allergies." },
          awareness: "knows",
          layPhrasing: { answer: "No medication allergies." },
          disclosure: { strategy: "when_asked", topics: ["allergies"] },
        },
        {
          id: "fact-fhx-dep",
          category: "family_history",
          topics: ["family_history"],
          groundTruth: { finding: "present", description: "Older sister treated successfully for depression." },
          awareness: "knows",
          layPhrasing: { answer: "My older sister went through depression a few years ago." },
          disclosure: { strategy: "when_asked", topics: ["family_history"] },
        },
        {
          id: "fact-shx-stress",
          category: "social_history",
          topics: ["social_history"],
          groundTruth: { finding: "present", description: "Minimal alcohol, non-smoker, socially withdrawn since breakup." },
          awareness: "knows",
          layPhrasing: { answer: "I barely see friends lately; I don't smoke and rarely drink." },
          disclosure: { strategy: "when_asked", topics: ["social_history", "alcohol"] },
        },
      ],
      essentialFactIds: ["fact-cc-mood", "fact-onset-sleep", "fact-assoc-anhedonia", "fact-neg-si"],
      redFlags: [],
      openingLine: "Hello doctor. My family doctor suggested I come here because I've been feeling so low and exhausted.",
    };
  }

  // Default GP / specialist general outpatient template
  return {
    department: dept,
    ...(dept === "specialist" ? { specialty: request.specialty || "Internal Medicine" } : {}),
    title: "Persistent cough, low-grade fever, and fatigue",
    setting: dept === "specialist" ? `${request.specialty || "Specialist"} Outpatient Clinic` : "Family practice clinic, routine visit",
    referralReason: "Booked an appointment for a five-day worsening cough, fatigue, and mild fever.",
    priorHistory: ["Seasonal allergic rhinitis"],
    vitals: { bp: "122/78", hr: 86, rr: 17, tempC: 37.9, spo2: 98 },
    defaultAge: 34,
    occupation: "High school teacher",
    background: "Active non-smoker who teaches indoors; several colleagues recently had upper respiratory infections.",
    expectedDiagnosis: "Acute viral bronchitis",
    differentials: ["Community-acquired pneumonia", "Post-viral reactive airways"],
    nextStep: "Perform focused lung auscultation, assess oxygen saturation, and provide supportive care with return precautions.",
    urgency: "routine",
    objectives: [
      {
        id: "lo-resp-hpi",
        area: "information_gathering",
        skill: "focused_history",
        description: "Elicits symptom onset, cough quality, fever pattern, and red flags.",
      },
      {
        id: "lo-resp-plan",
        area: "clinical_reasoning",
        skill: "immediate_next_step",
        description: "Differentiates viral bronchitis from pneumonia and recommends focused exam.",
      },
    ],
    facts: [
      {
        id: "fact-cc-cough",
        category: "chief_complaint",
        topics: ["cough"],
        groundTruth: { finding: "present", description: "Worsening dry-to-mildly-productive cough for five days." },
        awareness: "knows",
        layPhrasing: { answer: "I've had this nagging cough for five days and feel worn out." },
        disclosure: { strategy: "volunteer" },
      },
      {
        id: "fact-onset-5d",
        category: "onset",
        topics: ["onset"],
        groundTruth: { finding: "present", description: "Started with a scratchy throat five days ago, worse at night." },
        awareness: "knows",
        layPhrasing: { answer: "It began as a scratchy throat five days ago and keeps me up at night." },
        disclosure: { strategy: "when_asked", topics: ["onset", "timing"] },
      },
      {
        id: "fact-assoc-fever",
        category: "associated_symptom",
        topics: ["fever"],
        groundTruth: { finding: "present", description: "Low-grade fever up to 38.0 C and mild body aches." },
        awareness: "knows",
        layPhrasing: { answer: "I've had a mild fever around 38 and some body aches." },
        disclosure: { strategy: "when_asked", topics: ["fever", "associated_symptoms"] },
      },
      {
        id: "fact-neg-sob",
        category: "associated_symptom",
        topics: ["shortness_of_breath"],
        groundTruth: { finding: "absent", description: "No shortness of breath at rest, hemoptysis, or chest pain." },
        awareness: "knows",
        layPhrasing: { answer: "No trouble catching my breath and no blood when I cough." },
        disclosure: { strategy: "when_asked", topics: ["shortness_of_breath", "chest_pain"] },
      },
      {
        id: "fact-pmh-rhinitis",
        category: "past_medical_history",
        topics: ["past_medical_history"],
        groundTruth: { finding: "present", description: "Mild seasonal allergic rhinitis; no asthma or COPD." },
        awareness: "knows",
        layPhrasing: { answer: "Just mild hay fever in spring, never had asthma." },
        disclosure: { strategy: "when_asked", topics: ["past_medical_history", "asthma"] },
      },
      {
        id: "fact-med-cetirizine",
        category: "medication",
        topics: ["medications"],
        groundTruth: { finding: "present", description: "Occasional paracetamol for aches and cetirizine in spring." },
        awareness: "knows",
        layPhrasing: { answer: "I've taken paracetamol a couple of times, nothing regular right now." },
        disclosure: { strategy: "when_asked", topics: ["medications"] },
      },
      {
        id: "fact-allergy-none",
        category: "allergy",
        topics: ["allergies"],
        groundTruth: { finding: "absent", description: "No known drug allergies." },
        awareness: "knows",
        layPhrasing: { answer: "No drug allergies." },
        disclosure: { strategy: "when_asked", topics: ["allergies"] },
      },
      {
        id: "fact-fhx-none",
        category: "family_history",
        topics: ["family_history"],
        groundTruth: { finding: "absent", description: "No significant family history of chronic lung disease." },
        awareness: "knows",
        layPhrasing: { answer: "Everyone in my family is generally healthy." },
        disclosure: { strategy: "when_asked", topics: ["family_history"] },
      },
      {
        id: "fact-shx-teacher",
        category: "social_history",
        topics: ["social_history"],
        groundTruth: { finding: "present", description: "Non-smoker; recent exposure to sick students at school." },
        awareness: "knows",
        layPhrasing: { answer: "I don't smoke, though half my classroom has been coughing this week." },
        disclosure: { strategy: "when_asked", topics: ["social_history", "smoking", "contacts"] },
      },
    ],
    essentialFactIds: ["fact-cc-cough", "fact-onset-5d", "fact-assoc-fever", "fact-neg-sob"],
    redFlags: [],
    openingLine: "Hello doctor, thanks for fitting me in. I've had this persistent cough and fever for five days.",
  };
}

/**
 * Builds a schema-valid, dynamically hydrated `PatientCaseV1` customized to the
 * user's requested department, specialty, difficulty, age, sex, behaviour, and
 * chief complaint/prompt hint. Used as the instant Tier 3 fallback so the UI
 * never hangs or errors out on LLM timeouts.
 */
export function buildHydratedFallbackCase(
  request: GenerationRequest,
  options: { now?: () => Date; makeId?: () => string } = {}
): {
  patientCase: DeepReadonly<PatientCaseV1>;
  medicalDigest: string;
  studentView: ReturnType<typeof toStudentView>;
  difficulty: ReturnType<typeof measureDifficulty>;
  corrections: string[];
} {
  const now = options.now ?? (() => new Date());
  const makeId =
    options.makeId ??
    (() => `preset-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`);

  const scenario = selectPresetScenario(request);
  const difficulty = Math.max(1, Math.min(10, Math.round(request.difficulty ?? 5)));
  const isPediatrics =
    (request.specialty?.toLowerCase().includes("pediatr") ?? false) ||
    (request.age !== undefined && request.age < 18);
  const age = request.age ?? (isPediatrics ? 7 : scenario.defaultAge);
  const sex: RequestableSex = request.sex ?? "female";
  const patientName = pickName(sex, age + difficulty + (request.promptHint?.length ?? 0));
  const personalityStyle = resolvePersonalityStyle(request.behaviours, difficulty);

  const customFocus = request.promptHint?.trim() || request.condition?.trim();
  const relationship: IntervieweeRelationship | undefined =
    request.intervieweeRelationship && request.intervieweeRelationship !== "self"
      ? request.intervieweeRelationship
      : age < 2
        ? "parent"
        : undefined;

  const facts: MedicalFact[] = scenario.facts.map((fact) => {
    const cloned: MedicalFact = structuredClone({ ...fact, reviewStatus: "illustrative" as const });
    if (customFocus && cloned.category === "chief_complaint") {
      cloned.groundTruth.description = `Presenting with ${customFocus}.`;
      cloned.layPhrasing.answer = relationship
        ? `We came in because ${patientName.split(" ")[0]} has been having ${customFocus}.`
        : `I came in today because I've been dealing with ${customFocus}.`;
    }
    if (relationship) {
      cloned.intervieweeKnowledge = "observed";
    }
    return cloned;
  });

  const intervieweeAge =
    relationship === "parent"
      ? Math.min(95, Math.max(age + 24, 30))
      : Math.min(90, Math.max(25, age));

  const interviewee: Interviewee | undefined = relationship
    ? {
        relationship,
        name: relationship === "parent" ? "Sarah Klein" : "Alex Klein",
        age: intervieweeAge,
        sex: "female",
        behaviour: {
          speakingStyle: {
            verbosity: personalityStyle.verbosity,
            register: "plain",
          },
          emotionalBaseline: personalityStyle.emotionalBaseline,
          disclosureWillingness: personalityStyle.disclosureWillingness,
          typicalReactions: [
            {
              trigger: "empathy_shown",
              emotion: "cooperative",
              description: "Relaxes and shares clearer observations when reassured.",
            },
          ],
        },
        voice: {
          profile: {
            timbre: "medium",
            speakingRate: 1.0,
            locale: "en-US",
            ageImpression: voiceAgeFor(intervieweeAge),
          },
          emotionalExpression: { intensity: 0.5 },
        },
      }
    : undefined;

  const openingLine = customFocus
    ? relationship
      ? `Hello doctor, thank you for seeing ${patientName.split(" ")[0]}. We came in about ${customFocus}.`
      : `Hello doctor, thanks for seeing me. I'm here today because of ${customFocus}.`
    : relationship
      ? `Hello doctor, thank you for seeing ${patientName.split(" ")[0]}. ${scenario.referralReason}`
      : scenario.openingLine;

  const rawDoc = {
    metadata: {
      title: customFocus ? `${customFocus} (${request.specialty ?? scenario.department})` : scenario.title,
      department: request.department ?? scenario.department,
      ...(request.specialty
        ? { specialty: request.specialty }
        : scenario.specialty
          ? { specialty: scenario.specialty }
          : {}),
    },
    profile: {
      name: patientName,
      age,
      sex,
      occupation: age < 6 ? "Preschool child" : age < 18 ? "School student" : scenario.occupation,
      personalBackground: scenario.background,
      preferredLanguage: "en",
    },
    difficulty,
    studentBrief: {
      setting: request.specialty ? `${request.specialty} clinic` : scenario.setting,
      referralReason: customFocus ? `Presenting for evaluation of ${customFocus}.` : scenario.referralReason,
      priorHistory: scenario.priorHistory,
      vitals: scenario.vitals,
    },
    learningObjectives: scenario.objectives,
    ...(interviewee ? { interviewee } : {}),
    medical: {
      facts,
      clinicalAssessment: {
        expectedDiagnosis: request.condition?.trim() || (customFocus ? `Evaluation of ${customFocus}` : scenario.expectedDiagnosis),
        differentialDiagnoses: scenario.differentials,
        correctNextStep: {
          description: scenario.nextStep,
          urgency: scenario.urgency,
        },
        essentialFactIds: scenario.essentialFactIds,
        redFlags: scenario.redFlags,
        reviewStatus: "illustrative",
      },
    },
    personalities: [
      {
        id: "default",
        type: personalityStyle.type,
        label: personalityStyle.label,
        openingLine,
        behaviour: {
          speakingStyle: {
            verbosity: personalityStyle.verbosity,
            register: "plain",
          },
          emotionalBaseline: personalityStyle.emotionalBaseline,
          disclosureWillingness: personalityStyle.disclosureWillingness,
          typicalReactions: [
            {
              trigger: "empathy_shown",
              emotion: "cooperative",
              description: "Opens up more comfortably when the clinician shows empathy.",
            },
          ],
        },
        voice: {
          profile: {
            timbre: sex === "male" ? "low" : "medium",
            speakingRate: 1.0,
            locale: "en-US",
            ageImpression: voiceAgeFor(age),
          },
          emotionalExpression: { intensity: 0.45 },
        },
      },
    ],
    defaultPersonalityId: "default",
  };

  const stamped = stampProvenance(rawDoc, request, {
    id: makeId(),
    now: now(),
    generator: "preset-fallback",
  });

  const loaded = loadPatientCase(stamped.doc);
  if (!loaded.ok) {
    throw new Error(
      `Preset fallback failed PatientCaseV1 validation: ${loaded.issues
        .map((i) => `${i.path}: ${i.message}`)
        .join("; ")}`
    );
  }

  return {
    patientCase: loaded.patientCase,
    medicalDigest: loaded.medicalDigest,
    studentView: toStudentView(stamped.doc),
    difficulty: measureDifficulty(stamped.doc),
    corrections: stamped.corrections,
  };
}

function defaultCreateClient(
  env: Record<string, string | undefined>,
  model: string,
  timeoutMs: number,
  maxOutputTokens: number
): { client: LlmClient; model: string } | null {
  if (!env.GEMINI_API_KEY?.trim()) return null;
  const config = readGeminiConfig({
    ...env,
    GEMINI_MODEL: model,
    GEMINI_THINKING_LEVEL: "minimal",
    GEMINI_TIMEOUT_MS: String(timeoutMs),
  });
  return {
    model: config.model,
    client: createGeminiClient(config, {
      temperature: GENERATION_TEMPERATURE,
      maxOutputTokens,
    }),
  };
}

/**
 * Runs the 3-tier fast patient generation cascade:
 *  1. Primary fast Gemini call (`gemini-3.5-flash-lite`, minimal thinking, 8s abort timeout)
 *  2. Fast compact-prompt retry (`gemini-3.5-flash-lite`, minimal thinking, 6s abort timeout)
 *  3. Instant dynamically hydrated `PatientCaseV1` preset fallback (never hangs or errors out)
 */
export async function generatePatientCaseWithCascade(
  request: GenerationRequest,
  options: FastCascadeOptions = {}
): Promise<FastCascadeResult> {
  const started = performance.now();
  const elapsed = () => Math.round(performance.now() - started);
  const env = options.env ?? process.env;
  const now = options.now ?? (() => new Date());
  const makeId = options.makeId;
  const allAttempts: GenerationResult["attempts"] = [];

  const emitProgress = (step: number, label: string) => {
    options.onProgress?.({
      step,
      totalSteps: GENERATION_TOTAL_STEPS,
      label,
      elapsedMs: elapsed(),
    });
  };

  // Tier 1: Fast primary Gemini generation (8s abort timeout, minimal thinking, 0 transport retries)
  const primaryModel = env.GEMINI_PATIENT_GEN_MODEL?.trim() || PRIMARY_GENERATION_MODEL;
  const primary = options.createPrimaryClient
    ? options.createPrimaryClient()
    : defaultCreateClient(env, primaryModel, PRIMARY_GENERATION_TIMEOUT_MS, PRIMARY_GENERATION_MAX_OUTPUT_TOKENS);

  if (primary) {
    const primaryRes = await generatePatientCase(request, {
      llm: primary.client,
      generator: `gemini:${primary.model}`,
      maxAttempts: 1,
      maxTransportRetries: 0,
      now,
      makeId,
      onProgress: options.onProgress,
    });
    allAttempts.push(...primaryRes.attempts);

    if (primaryRes.ok) {
      return {
        ok: true,
        tier: "primary",
        fallback: false,
        request: primaryRes.request,
        patientCase: primaryRes.patientCase,
        medicalDigest: primaryRes.medicalDigest,
        studentView: primaryRes.studentView,
        difficulty: primaryRes.difficulty,
        attempts: allAttempts,
        latencyMs: elapsed(),
        corrections: primaryRes.corrections,
        generator: primaryRes.generator,
        promptVersion: primaryRes.promptVersion,
      };
    }

    // Tier 2: Fast compact-prompt retry (6s abort timeout, minimal thinking, 0 transport retries)
    emitProgress(2, "Retrying with fast compact synthesis");
    const retryTier = options.createRetryClient
      ? options.createRetryClient()
      : defaultCreateClient(
          env,
          RETRY_GENERATION_MODEL,
          RETRY_GENERATION_TIMEOUT_MS,
          RETRY_GENERATION_MAX_OUTPUT_TOKENS
        );

    if (retryTier) {
      const retryRes = await generatePatientCase(request, {
        llm: retryTier.client,
        generator: `gemini:${retryTier.model}:compact`,
        maxAttempts: 1,
        maxTransportRetries: 0,
        compactPrompt: true,
        now,
        makeId,
        onProgress: (ev) => {
          // Avoid regressing step back to 1 during tier-2 retry
          if (ev.step >= 2) {
            options.onProgress?.({ ...ev, elapsedMs: elapsed() });
          }
        },
      });
      allAttempts.push(...retryRes.attempts);

      if (retryRes.ok) {
        return {
          ok: true,
          tier: "compact-retry",
          fallback: false,
          request: retryRes.request,
          patientCase: retryRes.patientCase,
          medicalDigest: retryRes.medicalDigest,
          studentView: retryRes.studentView,
          difficulty: retryRes.difficulty,
          attempts: allAttempts,
          latencyMs: elapsed(),
          corrections: retryRes.corrections,
          generator: retryRes.generator,
          promptVersion: retryRes.promptVersion,
        };
      }
    }
  } else {
    emitProgress(1, "Validating clinical parameters");
  }

  // Tier 3: Instant dynamically hydrated preset fallback (0ms network wait, guaranteed PatientCaseV1)
  emitProgress(3, "Preparing customized clinical preset");
  const fallback = buildHydratedFallbackCase(request, { now, makeId });
  emitProgress(4, "Calibrating voice & persona");

  return {
    ok: true,
    tier: "preset-fallback",
    fallback: true,
    request,
    patientCase: fallback.patientCase,
    medicalDigest: fallback.medicalDigest,
    studentView: fallback.studentView,
    difficulty: fallback.difficulty,
    attempts: allAttempts,
    latencyMs: elapsed(),
    corrections: fallback.corrections,
    generator: "preset-fallback",
    promptVersion: GENERATION_PROMPT_VERSION,
  };
}
