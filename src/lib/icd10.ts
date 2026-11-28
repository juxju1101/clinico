export interface Icd10Resolution {
  code: string;
  label: string;
  wikipediaUrl: string;
}

interface Icd10Entry {
  pattern: RegExp;
  code: string;
  label: string;
  wikipediaSlug?: string;
}

interface Icd10Rule {
  pattern: RegExp;
  resolution: Icd10Resolution;
}

export function buildWikipediaUrl(topic: string): string {
  const cleaned = topic
    .trim()
    .replace(/\s*\([^)]*\)\s*/g, " ")
    .replace(/\s+/g, " ")
    .trim();
  const slug = cleaned.replace(/ /g, "_");
  return `https://en.wikipedia.org/wiki/${encodeURIComponent(slug).replace(/%2F/g, "/")}`;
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
const ICD10_ENTRIES: readonly Icd10Entry[] = [
  // Cardiology & Vascular
  {
    pattern: /\b(?:essential|primary|mild)?\s*hypertension\b|\bhigh blood pressure\b/i,
    code: "I10",
    label: "Essential (primary) hypertension",
    wikipediaSlug: "Hypertension",
  },
  {
    pattern: /\batrial fibrillation\b|\ba-?fib\b/i,
    code: "I48.91",
    label: "Atrial fibrillation",
  },
  {
    pattern: /\bcoronary artery disease\b|\bischemic heart disease\b|\bcad\b/i,
    code: "I25.10",
    label: "Coronary artery disease",
  },
  {
    pattern: /\b(?:congestive\s+)?heart failure\b|\bchf\b/i,
    code: "I50.9",
    label: "Heart failure",
  },
  {
    pattern: /\bmyocardial infarction\b|\bheart attack\b/i,
    code: "I25.2",
    label: "Old myocardial infarction",
    wikipediaSlug: "Myocardial_infarction",
  },
  {
    pattern: /\bangina(?:\s+pectoris)?\b/i,
    code: "I20.9",
    label: "Angina pectoris",
    wikipediaSlug: "Angina",
  },
  {
    pattern: /\bdeep vein thrombosis\b|\bdvt\b/i,
    code: "I82.409",
    label: "Deep vein thrombosis",
  },
  {
    pattern: /\bpulmonary embolism\b/i,
    code: "I26.99",
    label: "Pulmonary embolism",
  },
  {
    pattern: /\bperipheral artery disease\b|\bperipheral arterial disease\b|\bpad\b/i,
    code: "I73.9",
    label: "Peripheral artery disease",
  },
  {
    pattern: /\baortic stenosis\b/i,
    code: "I35.0",
    label: "Aortic stenosis",
  },
  {
    pattern: /\bmitral valve prolapse\b/i,
    code: "I34.1",
    label: "Mitral valve prolapse",
  },
  {
    pattern: /\bpericarditis\b/i,
    code: "I30.9",
    label: "Pericarditis",
  },
  {
    pattern: /\bendocarditis\b/i,
    code: "I33.0",
    label: "Endocarditis",
  },
  {
    pattern: /\bchronic venous insufficiency\b|\bvenous insufficiency\b/i,
    code: "I87.2",
    label: "Chronic venous insufficiency",
  },
  {
    pattern: /\bsyncope\b/i,
    code: "R55",
    label: "Syncope",
    wikipediaSlug: "Syncope_(medicine)",
  },

  // Endocrine & Metabolic
  {
    pattern: /\btype\s*1\s+diabetes(?:\s+mellitus)?\b|\bt1dm\b/i,
    code: "E10.9",
    label: "Type 1 diabetes mellitus",
    wikipediaSlug: "Type_1_diabetes",
  },
  {
    pattern: /\bgestational diabetes\b/i,
    code: "O24.419",
    label: "Gestational diabetes",
  },
  {
    pattern: /\b(?:type\s*2\s+)?diabetes(?:\s+mellitus)?\b|\bt2dm\b/i,
    code: "E11.9",
    label: "Type 2 diabetes mellitus",
    wikipediaSlug: "Type_2_diabetes",
  },
  {
    pattern: /\bprediabetes\b/i,
    code: "R73.03",
    label: "Prediabetes",
  },
  {
    pattern: /\bhyperlipidemia\b|\bdyslipidemia\b/i,
    code: "E78.5",
    label: "Hyperlipidemia",
  },
  {
    pattern: /\bhypercholesterolemia\b/i,
    code: "E78.00",
    label: "Hypercholesterolemia",
  },
  {
    pattern: /\bhashimoto(?:'s)?\s+thyroiditis\b/i,
    code: "E06.3",
    label: "Hashimoto's thyroiditis",
  },
  {
    pattern: /\bgraves(?:'|\s+)?\s+disease\b/i,
    code: "E05.00",
    label: "Graves' disease",
  },
  {
    pattern: /\bhypothyroidism\b/i,
    code: "E03.9",
    label: "Hypothyroidism",
  },
  {
    pattern: /\bhyperthyroidism\b/i,
    code: "E05.90",
    label: "Hyperthyroidism",
  },
  {
    pattern: /\bcushing(?:'s)?\s+(?:syndrome|disease)\b/i,
    code: "E24.9",
    label: "Cushing's syndrome",
  },
  {
    pattern: /\baddison(?:'s)?\s+disease\b|\badrenal insufficiency\b/i,
    code: "E27.1",
    label: "Addison's disease",
  },
  {
    pattern: /\bmetabolic syndrome\b/i,
    code: "E88.810",
    label: "Metabolic syndrome",
  },
  {
    pattern: /\bvitamin d deficiency\b/i,
    code: "E55.9",
    label: "Vitamin D deficiency",
  },
  {
    pattern: /\b(?:borderline\s+elevated\s+bmi|overweight)\b/i,
    code: "E66.3",
    label: "Overweight",
  },
  {
    pattern: /\bobesity\b/i,
    code: "E66.9",
    label: "Obesity",
  },
  {
    pattern: /\bgout\b/i,
    code: "M10.9",
    label: "Gout",
  },

  // Gynecology & Obstetrics
  {
    pattern: /\bpolycystic ovary syndrome\b|\bpcos\b/i,
    code: "E28.2",
    label: "Polycystic ovary syndrome",
  },
  {
    pattern: /\bendometriosis\b/i,
    code: "N80.9",
    label: "Endometriosis",
  },
  {
    pattern: /\buterine fibroids?\b|\bleiomyoma\b/i,
    code: "D25.9",
    label: "Uterine fibroid",
  },
  {
    pattern: /\bpelvic inflammatory disease\b|\bpid\b/i,
    code: "N73.9",
    label: "Pelvic inflammatory disease",
  },
  {
    pattern: /\bdysmenorrhea\b/i,
    code: "N94.6",
    label: "Dysmenorrhea",
  },
  {
    pattern: /\bmenorrhagia\b|\babnormal uterine bleeding\b/i,
    code: "N92.0",
    label: "Menorrhagia",
  },
  {
    pattern: /\bovarian cyst\b/i,
    code: "N83.209",
    label: "Ovarian cyst",
  },
  {
    pattern: /\bectopic pregnancy\b/i,
    code: "O00.90",
    label: "Ectopic pregnancy",
  },
  {
    pattern: /\bpre-?eclampsia\b/i,
    code: "O14.90",
    label: "Pre-eclampsia",
  },
  {
    pattern: /\b(?:peri)?menopause\b/i,
    code: "N95.1",
    label: "Menopause",
  },

  // Hematology & Oncology
  {
    pattern: /\biron deficiency anemia\b/i,
    code: "D50.9",
    label: "Iron deficiency anemia",
    wikipediaSlug: "Iron-deficiency_anemia",
  },
  {
    pattern: /\b(?:vitamin b12|b12) deficiency anemia\b|\bpernicious anemia\b/i,
    code: "D51.9",
    label: "Vitamin B12 deficiency anemia",
  },
  {
    pattern: /\bfolate deficiency(?: anemia)?\b/i,
    code: "D52.9",
    label: "Folate deficiency",
  },
  {
    pattern: /\bsickle cell (?:disease|anemia)\b/i,
    code: "D57.1",
    label: "Sickle cell disease",
  },
  {
    pattern: /\bthalassemia\b/i,
    code: "D56.9",
    label: "Thalassemia",
  },
  {
    pattern: /\banemia\b/i,
    code: "D64.9",
    label: "Anemia",
  },
  {
    pattern: /\bthrombocytopenia\b/i,
    code: "D69.6",
    label: "Thrombocytopenia",
  },
  {
    pattern: /\bhemophilia\b/i,
    code: "D66",
    label: "Hemophilia",
  },
  {
    pattern: /\bvon willebrand disease\b/i,
    code: "D68.0",
    label: "Von Willebrand disease",
  },
  {
    pattern: /\bleukemia\b/i,
    code: "C95.90",
    label: "Leukemia",
  },
  {
    pattern: /\blymphoma\b/i,
    code: "C85.90",
    label: "Lymphoma",
  },

  // Respiratory
  {
    pattern: /\basthma\b/i,
    code: "J45.909",
    label: "Asthma",
  },
  {
    pattern: /\bcopd\b|\bchronic obstructive pulmonary disease\b/i,
    code: "J44.9",
    label: "Chronic obstructive pulmonary disease",
  },
  {
    pattern: /\b(?:viral\s+)?upper respiratory infection\b|\buri\b/i,
    code: "J06.9",
    label: "Acute upper respiratory infection",
    wikipediaSlug: "Upper_respiratory_tract_infection",
  },
  {
    pattern: /\bpneumonia\b/i,
    code: "J18.9",
    label: "Pneumonia",
  },
  {
    pattern: /\bbronchitis\b/i,
    code: "J20.9",
    label: "Acute bronchitis",
    wikipediaSlug: "Bronchitis",
  },
  {
    pattern: /\ballergic rhinitis\b/i,
    code: "J30.9",
    label: "Allergic rhinitis",
  },
  {
    pattern: /\bsinusitis\b/i,
    code: "J32.9",
    label: "Sinusitis",
  },
  {
    pattern: /\bpulmonary fibrosis\b/i,
    code: "J84.10",
    label: "Pulmonary fibrosis",
  },
  {
    pattern: /\bbronchiectasis\b/i,
    code: "J47.9",
    label: "Bronchiectasis",
  },
  {
    pattern: /\bpleural effusion\b/i,
    code: "J90",
    label: "Pleural effusion",
  },
  {
    pattern: /\bpneumothorax\b/i,
    code: "J93.9",
    label: "Pneumothorax",
  },
  {
    pattern: /\btuberculosis\b/i,
    code: "A15.9",
    label: "Tuberculosis",
  },
  {
    pattern: /\b(?:obstructive\s+)?sleep apnea\b/i,
    code: "G47.33",
    label: "Obstructive sleep apnea",
  },

  // Psychiatric & Neurological
  {
    pattern: /\bmajor depressive disorder\b|\bdepression\b/i,
    code: "F32.9",
    label: "Major depressive disorder",
  },
  {
    pattern: /\bgeneralized anxiety disorder\b|\banxiety disorder\b/i,
    code: "F41.1",
    label: "Generalized anxiety disorder",
  },
  {
    pattern: /\bsocial anxiety disorder\b/i,
    code: "F40.10",
    label: "Social anxiety disorder",
  },
  {
    pattern: /\bpanic disorder\b/i,
    code: "F41.0",
    label: "Panic disorder",
  },
  {
    pattern: /\bobsessive-?compulsive disorder\b|\bocd\b/i,
    code: "F42.9",
    label: "Obsessive-compulsive disorder",
    wikipediaSlug: "Obsessive–compulsive_disorder",
  },
  {
    pattern: /\binsomnia\b/i,
    code: "G47.00",
    label: "Insomnia",
  },
  {
    pattern: /\bbipolar disorder\b/i,
    code: "F31.9",
    label: "Bipolar disorder",
  },
  {
    pattern: /\bptsd\b|\bpost-?traumatic stress disorder\b/i,
    code: "F43.10",
    label: "Post-traumatic stress disorder",
  },
  {
    pattern: /\badhd\b|\battention-?deficit\s+hyperactivity disorder\b/i,
    code: "F90.9",
    label: "Attention-deficit hyperactivity disorder",
  },
  {
    pattern: /\bschizophrenia\b/i,
    code: "F20.9",
    label: "Schizophrenia",
  },
  {
    pattern: /\bautism spectrum disorder\b/i,
    code: "F84.0",
    label: "Autism spectrum",
  },
  {
    pattern: /\balcohol use disorder\b/i,
    code: "F10.20",
    label: "Alcohol use disorder",
  },
  {
    pattern: /\bparkinson(?:'s)?\s+disease\b/i,
    code: "G20.A1",
    label: "Parkinson's disease",
  },
  {
    pattern: /\bmultiple sclerosis\b/i,
    code: "G35",
    label: "Multiple sclerosis",
  },
  {
    pattern: /\balzheimer(?:'s)?\s+disease\b/i,
    code: "G30.9",
    label: "Alzheimer's disease",
  },
  {
    pattern: /\bperipheral neuropathy\b/i,
    code: "G62.9",
    label: "Peripheral neuropathy",
  },
  {
    pattern: /\btransient ischemic attack\b|\btia\b/i,
    code: "G45.9",
    label: "Transient ischemic attack",
  },
  {
    pattern: /\btension headache\b/i,
    code: "G44.209",
    label: "Tension headache",
  },
  {
    pattern: /\bcluster headache\b/i,
    code: "G44.009",
    label: "Cluster headache",
  },
  {
    pattern: /\bmigraine\b/i,
    code: "G43.909",
    label: "Migraine",
  },
  {
    pattern: /\bstroke\b|\bcerebrovascular accident\b|\bcva\b/i,
    code: "I63.9",
    label: "Cerebral infarction (stroke)",
    wikipediaSlug: "Stroke",
  },
  {
    pattern: /\bepilepsy\b|\bseizure disorder\b/i,
    code: "G40.909",
    label: "Epilepsy",
  },

  // Orthopedic & Musculoskeletal & Rheumatologic
  {
    pattern: /\blumbar strain\b|\blow back strain\b/i,
    code: "S39.012A",
    label: "Strain of muscle, fascia and tendon of lower back",
    wikipediaSlug: "Low_back_pain",
  },
  {
    pattern: /\blow back pain\b|\blumbago\b/i,
    code: "M54.50",
    label: "Low back pain",
  },
  {
    pattern: /\bsciatica\b/i,
    code: "M54.30",
    label: "Sciatica",
  },
  {
    pattern: /\brheumatoid arthritis\b/i,
    code: "M06.9",
    label: "Rheumatoid arthritis",
  },
  {
    pattern: /\bpsoriatic arthritis\b/i,
    code: "L40.50",
    label: "Psoriatic arthritis",
  },
  {
    pattern: /\bosteoarthritis\b/i,
    code: "M19.90",
    label: "Osteoarthritis",
  },
  {
    pattern: /\bosteoporosis\b/i,
    code: "M81.0",
    label: "Osteoporosis",
  },
  {
    pattern: /\bfibromyalgia\b/i,
    code: "M79.7",
    label: "Fibromyalgia",
  },
  {
    pattern: /\bsystemic lupus erythematosus\b|\blupus\b|\bsle\b/i,
    code: "M32.9",
    label: "Lupus",
  },
  {
    pattern: /\bankylosing spondylitis\b/i,
    code: "M45.9",
    label: "Ankylosing spondylitis",
  },
  {
    pattern: /\bcarpal tunnel syndrome\b/i,
    code: "G56.00",
    label: "Carpal tunnel syndrome",
  },
  {
    pattern: /\brotator cuff (?:tear|tendinitis|syndrome)\b/i,
    code: "M75.100",
    label: "Rotator cuff tear",
  },
  {
    pattern: /\bplantar fasciitis\b/i,
    code: "M72.2",
    label: "Plantar fasciitis",
  },
  {
    pattern: /\bscoliosis\b/i,
    code: "M41.9",
    label: "Scoliosis",
  },
  {
    pattern: /\bcervicalgia\b|\bneck pain\b/i,
    code: "M54.2",
    label: "Neck pain",
  },

  // Pediatric
  {
    pattern: /\b(?:acute\s+)?otitis media\b|\bear infection\b/i,
    code: "H66.90",
    label: "Otitis media",
  },
  {
    pattern: /\bcroup\b/i,
    code: "J05.0",
    label: "Acute obstructive laryngitis (croup)",
    wikipediaSlug: "Croup",
  },
  {
    pattern: /\bbronchiolitis\b/i,
    code: "J21.9",
    label: "Acute bronchiolitis",
    wikipediaSlug: "Bronchiolitis",
  },
  {
    pattern: /\bfebrile seizure\b/i,
    code: "R56.00",
    label: "Febrile convulsions",
    wikipediaSlug: "Febrile_seizure",
  },
  {
    pattern: /\batopic dermatitis\b|\beczema\b/i,
    code: "L20.9",
    label: "Atopic dermatitis",
  },

  // Gastrointestinal & Hepatobiliary
  {
    pattern: /\bgerd\b|\bgastroesophageal reflux disease\b|\bacid reflux\b/i,
    code: "K21.9",
    label: "Gastro-esophageal reflux disease",
    wikipediaSlug: "Gastroesophageal_reflux_disease",
  },
  {
    pattern: /\bpeptic ulcer disease\b/i,
    code: "K27.9",
    label: "Peptic ulcer disease",
  },
  {
    pattern: /\birritable bowel syndrome\b|\bibs\b/i,
    code: "K58.9",
    label: "Irritable bowel syndrome",
  },
  {
    pattern: /\bcrohn(?:'s)?\s+disease\b/i,
    code: "K50.90",
    label: "Crohn's disease",
  },
  {
    pattern: /\bulcerative colitis\b/i,
    code: "K51.90",
    label: "Ulcerative colitis",
  },
  {
    pattern: /\bceliac disease\b|\bcoeliac disease\b/i,
    code: "K90.0",
    label: "Coeliac disease",
  },
  {
    pattern: /\bgastritis\b/i,
    code: "K29.70",
    label: "Gastritis",
  },
  {
    pattern: /\bdiverticulitis\b/i,
    code: "K57.92",
    label: "Diverticulitis",
  },
  {
    pattern: /\bdiverticulosis\b/i,
    code: "K57.90",
    label: "Diverticulosis",
  },
  {
    pattern: /\bcholecystitis\b/i,
    code: "K81.9",
    label: "Cholecystitis",
  },
  {
    pattern: /\bcholelithiasis\b|\bgallstones?\b/i,
    code: "K80.20",
    label: "Calculus of gallbladder (cholelithiasis)",
    wikipediaSlug: "Gallstone",
  },
  {
    pattern: /\bpancreatitis\b/i,
    code: "K85.90",
    label: "Pancreatitis",
  },
  {
    pattern: /\bcirrhosis\b/i,
    code: "K74.60",
    label: "Cirrhosis",
  },
  {
    pattern: /\bfatty liver\b|\bnafld\b|\bmasld\b/i,
    code: "K76.0",
    label: "Fatty liver disease",
  },
  {
    pattern: /\bhepatitis b\b/i,
    code: "B18.1",
    label: "Hepatitis B",
  },
  {
    pattern: /\bhepatitis c\b/i,
    code: "B18.2",
    label: "Hepatitis C",
  },
  {
    pattern: /\bappendicitis\b/i,
    code: "K37",
    label: "Appendicitis",
  },
  {
    pattern: /\bhemorrhoids?\b/i,
    code: "K64.9",
    label: "Hemorrhoid",
  },

  // Renal, Urology, Dermatology, Ophthalmology, ENT
  {
    pattern: /\bchronic kidney disease\b|\bckd\b/i,
    code: "N18.9",
    label: "Chronic kidney disease",
  },
  {
    pattern: /\bkidney stones?\b|\bnephrolithiasis\b/i,
    code: "N20.0",
    label: "Kidney stone disease",
  },
  {
    pattern: /\bpyelonephritis\b/i,
    code: "N12",
    label: "Pyelonephritis",
  },
  {
    pattern: /\burinary tract infection\b|\buti\b/i,
    code: "N39.0",
    label: "Urinary tract infection",
  },
  {
    pattern: /\bbenign prostatic hyperplasia\b|\bbph\b/i,
    code: "N40.0",
    label: "Benign prostatic hyperplasia",
  },
  {
    pattern: /\bpsoriasis\b/i,
    code: "L40.9",
    label: "Psoriasis",
  },
  {
    pattern: /\brosacea\b/i,
    code: "L71.9",
    label: "Rosacea",
  },
  {
    pattern: /\bacne(?:\s+vulgaris)?\b/i,
    code: "L70.0",
    label: "Acne",
  },
  {
    pattern: /\bglaucoma\b/i,
    code: "H40.9",
    label: "Glaucoma",
  },
  {
    pattern: /\bcataracts?\b/i,
    code: "H26.9",
    label: "Cataract",
  },
  {
    pattern: /\bmacular degeneration\b/i,
    code: "H35.30",
    label: "Macular degeneration",
  },
  {
    pattern: /\bbppv\b|\bbenign paroxysmal positional vertigo\b/i,
    code: "H81.10",
    label: "Benign paroxysmal positional vertigo",
  },
  {
    pattern: /\btinnitus\b/i,
    code: "H93.19",
    label: "Tinnitus",
  },
];

const ICD10_RULES: readonly Icd10Rule[] = ICD10_ENTRIES.map((entry) => ({
  pattern: entry.pattern,
  resolution: {
    code: entry.code,
    label: entry.label,
    wikipediaUrl: buildWikipediaUrl(entry.wikipediaSlug ?? entry.label),
  },
}));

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
