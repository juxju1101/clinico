export interface Icd10Resolution {
  code: string;
  label: string;
  wikipediaUrl: string;
}

interface Icd10Rule {
  pattern: RegExp;
  resolution: Icd10Resolution;
}

/**
 * Administrative, negative, or non-diagnosis EHR notes that must never receive
 * an ICD-10 code or Wikipedia diagnosis link.
 */
const NON_DIAGNOSIS_PATTERNS: readonly RegExp[] = [
  /^\s*(?:no|none|denies|negative)\b/i,
  /\b(?:none\s+(?:currently\s+)?documented|not\s+documented|no\s+prior)\b/i,
  /\b(?:no\s+known\s+(?:drug\s+)?allergies|nkda)\b/i,
  /\b(?:immunizations?|vaccinations?)\s+up\s+to\s+date\b/i,
  /\brecent\s+normal\b/i,
  /\b(?:sedentary|desk-based)\s+occupation\b/i,
  /\b(?:gather|ask|confirm)\s+(?:during|with)\b/i,
  /\bpending\b/i,
];

/**
 * Ordered from most specific to most general so specialized diagnoses match
 * before broader fallbacks (e.g., "type 1 diabetes" before "diabetes").
 */
const ICD10_RULES: readonly Icd10Rule[] = [
  // Cardiology & Vascular
  {
    pattern: /\b(?:essential|primary|mild)?\s*hypertension\b|\bhigh blood pressure\b/i,
    resolution: {
      code: "I10",
      label: "Essential (primary) hypertension",
      wikipediaUrl: "https://en.wikipedia.org/wiki/Hypertension",
    },
  },
  {
    pattern: /\batrial fibrillation\b|\ba-?fib\b/i,
    resolution: {
      code: "I48.91",
      label: "Atrial fibrillation",
      wikipediaUrl: "https://en.wikipedia.org/wiki/Atrial_fibrillation",
    },
  },
  {
    pattern: /\bcoronary artery disease\b|\bischemic heart disease\b|\bcad\b/i,
    resolution: {
      code: "I25.10",
      label: "Coronary artery disease",
      wikipediaUrl: "https://en.wikipedia.org/wiki/Coronary_artery_disease",
    },
  },
  {
    pattern: /\b(?:congestive\s+)?heart failure\b|\bchf\b/i,
    resolution: {
      code: "I50.9",
      label: "Heart failure",
      wikipediaUrl: "https://en.wikipedia.org/wiki/Heart_failure",
    },
  },
  {
    pattern: /\bmyocardial infarction\b|\bheart attack\b/i,
    resolution: {
      code: "I25.2",
      label: "Old myocardial infarction",
      wikipediaUrl: "https://en.wikipedia.org/wiki/Myocardial_infarction",
    },
  },
  {
    pattern: /\bangina(?:\s+pectoris)?\b/i,
    resolution: {
      code: "I20.9",
      label: "Angina pectoris",
      wikipediaUrl: "https://en.wikipedia.org/wiki/Angina",
    },
  },
  {
    pattern: /\bdeep vein thrombosis\b|\bdvt\b/i,
    resolution: {
      code: "I82.409",
      label: "Deep vein thrombosis",
      wikipediaUrl: "https://en.wikipedia.org/wiki/Deep_vein_thrombosis",
    },
  },
  {
    pattern: /\bpulmonary embolism\b/i,
    resolution: {
      code: "I26.99",
      label: "Pulmonary embolism",
      wikipediaUrl: "https://en.wikipedia.org/wiki/Pulmonary_embolism",
    },
  },

  // Endocrine & Metabolic
  {
    pattern: /\btype\s*1\s+diabetes(?:\s+mellitus)?\b|\bt1dm\b/i,
    resolution: {
      code: "E10.9",
      label: "Type 1 diabetes mellitus",
      wikipediaUrl: "https://en.wikipedia.org/wiki/Type_1_diabetes",
    },
  },
  {
    pattern: /\b(?:type\s*2\s+)?diabetes(?:\s+mellitus)?\b|\bt2dm\b/i,
    resolution: {
      code: "E11.9",
      label: "Type 2 diabetes mellitus",
      wikipediaUrl: "https://en.wikipedia.org/wiki/Type_2_diabetes",
    },
  },
  {
    pattern: /\bprediabetes\b/i,
    resolution: {
      code: "R73.03",
      label: "Prediabetes",
      wikipediaUrl: "https://en.wikipedia.org/wiki/Prediabetes",
    },
  },
  {
    pattern: /\bhyperlipidemia\b|\bdyslipidemia\b/i,
    resolution: {
      code: "E78.5",
      label: "Hyperlipidemia",
      wikipediaUrl: "https://en.wikipedia.org/wiki/Hyperlipidemia",
    },
  },
  {
    pattern: /\bhypercholesterolemia\b/i,
    resolution: {
      code: "E78.00",
      label: "Hypercholesterolemia",
      wikipediaUrl: "https://en.wikipedia.org/wiki/Hypercholesterolemia",
    },
  },
  {
    pattern: /\bhypothyroidism\b/i,
    resolution: {
      code: "E03.9",
      label: "Hypothyroidism",
      wikipediaUrl: "https://en.wikipedia.org/wiki/Hypothyroidism",
    },
  },
  {
    pattern: /\bhyperthyroidism\b/i,
    resolution: {
      code: "E05.90",
      label: "Hyperthyroidism",
      wikipediaUrl: "https://en.wikipedia.org/wiki/Hyperthyroidism",
    },
  },
  {
    pattern: /\b(?:borderline\s+elevated\s+bmi|overweight)\b/i,
    resolution: {
      code: "E66.3",
      label: "Overweight",
      wikipediaUrl: "https://en.wikipedia.org/wiki/Overweight",
    },
  },
  {
    pattern: /\bobesity\b/i,
    resolution: {
      code: "E66.9",
      label: "Obesity",
      wikipediaUrl: "https://en.wikipedia.org/wiki/Obesity",
    },
  },
  {
    pattern: /\bgout\b/i,
    resolution: {
      code: "M10.9",
      label: "Gout",
      wikipediaUrl: "https://en.wikipedia.org/wiki/Gout",
    },
  },

  // Respiratory
  {
    pattern: /\basthma\b/i,
    resolution: {
      code: "J45.909",
      label: "Asthma",
      wikipediaUrl: "https://en.wikipedia.org/wiki/Asthma",
    },
  },
  {
    pattern: /\bcopd\b|\bchronic obstructive pulmonary disease\b/i,
    resolution: {
      code: "J44.9",
      label: "Chronic obstructive pulmonary disease",
      wikipediaUrl:
        "https://en.wikipedia.org/wiki/Chronic_obstructive_pulmonary_disease",
    },
  },
  {
    pattern: /\b(?:viral\s+)?upper respiratory infection\b|\buri\b/i,
    resolution: {
      code: "J06.9",
      label: "Acute upper respiratory infection",
      wikipediaUrl:
        "https://en.wikipedia.org/wiki/Upper_respiratory_tract_infection",
    },
  },
  {
    pattern: /\bpneumonia\b/i,
    resolution: {
      code: "J18.9",
      label: "Pneumonia",
      wikipediaUrl: "https://en.wikipedia.org/wiki/Pneumonia",
    },
  },
  {
    pattern: /\bbronchitis\b/i,
    resolution: {
      code: "J20.9",
      label: "Acute bronchitis",
      wikipediaUrl: "https://en.wikipedia.org/wiki/Bronchitis",
    },
  },
  {
    pattern: /\ballergic rhinitis\b/i,
    resolution: {
      code: "J30.9",
      label: "Allergic rhinitis",
      wikipediaUrl: "https://en.wikipedia.org/wiki/Allergic_rhinitis",
    },
  },
  {
    pattern: /\b(?:obstructive\s+)?sleep apnea\b/i,
    resolution: {
      code: "G47.33",
      label: "Obstructive sleep apnea",
      wikipediaUrl: "https://en.wikipedia.org/wiki/Obstructive_sleep_apnea",
    },
  },

  // Psychiatric & Sleep
  {
    pattern: /\bmajor depressive disorder\b|\bdepression\b/i,
    resolution: {
      code: "F32.9",
      label: "Major depressive disorder",
      wikipediaUrl: "https://en.wikipedia.org/wiki/Major_depressive_disorder",
    },
  },
  {
    pattern: /\bgeneralized anxiety disorder\b|\banxiety disorder\b/i,
    resolution: {
      code: "F41.1",
      label: "Generalized anxiety disorder",
      wikipediaUrl:
        "https://en.wikipedia.org/wiki/Generalized_anxiety_disorder",
    },
  },
  {
    pattern: /\bpanic disorder\b/i,
    resolution: {
      code: "F41.0",
      label: "Panic disorder",
      wikipediaUrl: "https://en.wikipedia.org/wiki/Panic_disorder",
    },
  },
  {
    pattern: /\binsomnia\b/i,
    resolution: {
      code: "G47.00",
      label: "Insomnia",
      wikipediaUrl: "https://en.wikipedia.org/wiki/Insomnia",
    },
  },
  {
    pattern: /\bbipolar disorder\b/i,
    resolution: {
      code: "F31.9",
      label: "Bipolar disorder",
      wikipediaUrl: "https://en.wikipedia.org/wiki/Bipolar_disorder",
    },
  },
  {
    pattern: /\bptsd\b|\bpost-?traumatic stress disorder\b/i,
    resolution: {
      code: "F43.10",
      label: "Post-traumatic stress disorder",
      wikipediaUrl:
        "https://en.wikipedia.org/wiki/Post-traumatic_stress_disorder",
    },
  },
  {
    pattern: /\badhd\b|\battention-?deficit\s+hyperactivity disorder\b/i,
    resolution: {
      code: "F90.9",
      label: "Attention-deficit hyperactivity disorder",
      wikipediaUrl:
        "https://en.wikipedia.org/wiki/Attention_deficit_hyperactivity_disorder",
    },
  },

  // Orthopedic & Musculoskeletal
  {
    pattern: /\blumbar strain\b|\blow back strain\b/i,
    resolution: {
      code: "S39.012A",
      label: "Strain of muscle, fascia and tendon of lower back",
      wikipediaUrl: "https://en.wikipedia.org/wiki/Low_back_pain",
    },
  },
  {
    pattern: /\blow back pain\b|\blumbago\b/i,
    resolution: {
      code: "M54.50",
      label: "Low back pain",
      wikipediaUrl: "https://en.wikipedia.org/wiki/Low_back_pain",
    },
  },
  {
    pattern: /\bsciatica\b/i,
    resolution: {
      code: "M54.30",
      label: "Sciatica",
      wikipediaUrl: "https://en.wikipedia.org/wiki/Sciatica",
    },
  },
  {
    pattern: /\brheumatoid arthritis\b/i,
    resolution: {
      code: "M06.9",
      label: "Rheumatoid arthritis",
      wikipediaUrl: "https://en.wikipedia.org/wiki/Rheumatoid_arthritis",
    },
  },
  {
    pattern: /\bosteoarthritis\b/i,
    resolution: {
      code: "M19.90",
      label: "Osteoarthritis",
      wikipediaUrl: "https://en.wikipedia.org/wiki/Osteoarthritis",
    },
  },
  {
    pattern: /\bosteoporosis\b/i,
    resolution: {
      code: "M81.0",
      label: "Osteoporosis",
      wikipediaUrl: "https://en.wikipedia.org/wiki/Osteoporosis",
    },
  },

  // Pediatric
  {
    pattern: /\b(?:acute\s+)?otitis media\b|\bear infection\b/i,
    resolution: {
      code: "H66.90",
      label: "Otitis media",
      wikipediaUrl: "https://en.wikipedia.org/wiki/Otitis_media",
    },
  },
  {
    pattern: /\bcroup\b/i,
    resolution: {
      code: "J05.0",
      label: "Acute obstructive laryngitis (croup)",
      wikipediaUrl: "https://en.wikipedia.org/wiki/Croup",
    },
  },
  {
    pattern: /\bbronchiolitis\b/i,
    resolution: {
      code: "J21.9",
      label: "Acute bronchiolitis",
      wikipediaUrl: "https://en.wikipedia.org/wiki/Bronchiolitis",
    },
  },
  {
    pattern: /\bfebrile seizure\b/i,
    resolution: {
      code: "R56.00",
      label: "Febrile convulsions",
      wikipediaUrl: "https://en.wikipedia.org/wiki/Febrile_seizure",
    },
  },
  {
    pattern: /\batopic dermatitis\b|\beczema\b/i,
    resolution: {
      code: "L20.9",
      label: "Atopic dermatitis",
      wikipediaUrl: "https://en.wikipedia.org/wiki/Atopic_dermatitis",
    },
  },

  // Internal Medicine, GI, Renal, Urology, Neuro, Hematology
  {
    pattern: /\bgerd\b|\bgastroesophageal reflux disease\b|\bacid reflux\b/i,
    resolution: {
      code: "K21.9",
      label: "Gastro-esophageal reflux disease",
      wikipediaUrl:
        "https://en.wikipedia.org/wiki/Gastroesophageal_reflux_disease",
    },
  },
  {
    pattern: /\bpeptic ulcer disease\b/i,
    resolution: {
      code: "K27.9",
      label: "Peptic ulcer disease",
      wikipediaUrl: "https://en.wikipedia.org/wiki/Peptic_ulcer_disease",
    },
  },
  {
    pattern: /\bcholelithiasis\b|\bgallstones\b/i,
    resolution: {
      code: "K80.20",
      label: "Calculus of gallbladder (cholelithiasis)",
      wikipediaUrl: "https://en.wikipedia.org/wiki/Gallstone",
    },
  },
  {
    pattern: /\bappendicitis\b/i,
    resolution: {
      code: "K37",
      label: "Appendicitis",
      wikipediaUrl: "https://en.wikipedia.org/wiki/Appendicitis",
    },
  },
  {
    pattern: /\bchronic kidney disease\b|\bckd\b/i,
    resolution: {
      code: "N18.9",
      label: "Chronic kidney disease",
      wikipediaUrl: "https://en.wikipedia.org/wiki/Chronic_kidney_disease",
    },
  },
  {
    pattern: /\burinary tract infection\b|\buti\b/i,
    resolution: {
      code: "N39.0",
      label: "Urinary tract infection",
      wikipediaUrl: "https://en.wikipedia.org/wiki/Urinary_tract_infection",
    },
  },
  {
    pattern: /\bbenign prostatic hyperplasia\b|\bbph\b/i,
    resolution: {
      code: "N40.0",
      label: "Benign prostatic hyperplasia",
      wikipediaUrl:
        "https://en.wikipedia.org/wiki/Benign_prostatic_hyperplasia",
    },
  },
  {
    pattern: /\bmigraine\b/i,
    resolution: {
      code: "G43.909",
      label: "Migraine",
      wikipediaUrl: "https://en.wikipedia.org/wiki/Migraine",
    },
  },
  {
    pattern: /\bstroke\b|\bcerebrovascular accident\b|\bcva\b/i,
    resolution: {
      code: "I63.9",
      label: "Cerebral infarction (stroke)",
      wikipediaUrl: "https://en.wikipedia.org/wiki/Stroke",
    },
  },
  {
    pattern: /\bepilepsy\b|\bseizure disorder\b/i,
    resolution: {
      code: "G40.909",
      label: "Epilepsy",
      wikipediaUrl: "https://en.wikipedia.org/wiki/Epilepsy",
    },
  },
  {
    pattern: /\biron deficiency anemia\b/i,
    resolution: {
      code: "D50.9",
      label: "Iron deficiency anemia",
      wikipediaUrl: "https://en.wikipedia.org/wiki/Iron-deficiency_anemia",
    },
  },
  {
    pattern: /\banemia\b/i,
    resolution: {
      code: "D64.9",
      label: "Anemia",
      wikipediaUrl: "https://en.wikipedia.org/wiki/Anemia",
    },
  },
];

/**
 * Resolves a Past Medical History entry to an ICD-10-CM code and canonical
 * English Wikipedia article URL, or `null` for non-diagnosis administrative/negative notes.
 */
export function resolveIcd10Diagnosis(entry: string): Icd10Resolution | null {
  const normalized = entry.trim();
  if (!normalized) return null;

  for (const pattern of NON_DIAGNOSIS_PATTERNS) {
    if (pattern.test(normalized)) {
      return null;
    }
  }

  for (const rule of ICD10_RULES) {
    if (rule.pattern.test(normalized)) {
      return rule.resolution;
    }
  }

  return null;
}
