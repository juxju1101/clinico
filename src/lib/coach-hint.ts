export interface PatientPronounSet {
  sexCategory: "female" | "male" | "neutral";
  subject: "she" | "he" | "they";
  object: "her" | "him" | "them";
  possessive: "her" | "his" | "their";
  possessivePronoun: "hers" | "his" | "theirs";
  reflexive: "herself" | "himself" | "themselves";
  beVerb: "is" | "are";
  haveVerb: "has" | "have";
  label: string;
  isCaregiverInterview: boolean;
  intervieweeRelationship: string;
  intervieweeLabel: string;
}

export interface CoachHintFact {
  id: string;
  category: string;
  label: string;
  layDescription?: string;
  isCritical?: boolean;
  onFile?: boolean;
  finding?: "present" | "absent";
  topics?: string[];
  tags?: string[];
  points?: number;
}

export interface HintAlignmentOptions {
  pronouns?: PatientPronounSet;
  forbiddenTerms?: string[];
}

const CAREGIVER_LABELS: Record<string, string> = {
  parent: "the parent",
  mother: "the mother",
  father: "the father",
  caregiver: "the caregiver",
  guardian: "the guardian",
  spouse_partner: "the spouse/partner",
  spouse: "the spouse",
  partner: "the partner",
  sibling: "the sibling",
  other: "the caregiver",
};

/**
 * Resolves exact grammatical pronouns for the patient and whether the interview
 * is conducted via a parent, spouse, or caregiver.
 */
export function resolvePatientPronouns(
  sex?: string | null,
  intervieweeRelationship?: string | null
): PatientPronounSet {
  const normSex = sex?.trim().toLowerCase() ?? "";
  const sexCategory: "female" | "male" | "neutral" =
    normSex === "f" || normSex === "female"
      ? "female"
      : normSex === "m" || normSex === "male"
        ? "male"
        : "neutral";

  const normRel = intervieweeRelationship?.trim().toLowerCase() || "self";
  const isCaregiverInterview = normRel !== "self" && normRel.length > 0;
  const intervieweeLabel = isCaregiverInterview
    ? (CAREGIVER_LABELS[normRel] ?? "the caregiver")
    : "the patient";

  const base =
    sexCategory === "female"
      ? {
          subject: "she" as const,
          object: "her" as const,
          possessive: "her" as const,
          possessivePronoun: "hers" as const,
          reflexive: "herself" as const,
          beVerb: "is" as const,
          haveVerb: "has" as const,
          pronounTag: "she/her",
        }
      : sexCategory === "male"
        ? {
            subject: "he" as const,
            object: "him" as const,
            possessive: "his" as const,
            possessivePronoun: "his" as const,
            reflexive: "himself" as const,
            beVerb: "is" as const,
            haveVerb: "has" as const,
            pronounTag: "he/him",
          }
        : {
            subject: "they" as const,
            object: "them" as const,
            possessive: "their" as const,
            possessivePronoun: "theirs" as const,
            reflexive: "themselves" as const,
            beVerb: "are" as const,
            haveVerb: "have" as const,
            pronounTag: "they/them",
          };

  return {
    sexCategory,
    subject: base.subject,
    object: base.object,
    possessive: base.possessive,
    possessivePronoun: base.possessivePronoun,
    reflexive: base.reflexive,
    beVerb: base.beVerb,
    haveVerb: base.haveVerb,
    label: isCaregiverInterview
      ? `${base.pronounTag} (via ${intervieweeLabel})`
      : base.pronounTag,
    isCaregiverInterview,
    intervieweeRelationship: normRel,
    intervieweeLabel,
  };
}

function getFactPriorityScore(fact: CoachHintFact): number {
  const isAbsent = fact.finding === "absent";
  if (fact.category === "red_flag") return 4;
  if (fact.isCritical && !isAbsent) return 3;
  if (!isAbsent) return 2;
  if (fact.isCritical) return 1;
  return 0;
}

/**
 * Excludes on-file and already-revealed facts, then ranks remaining unrevealed
 * findings in priority order:
 * red_flag -> critical present -> non-critical present -> absent.
 */
export function selectRankedUnrevealedFindings(
  facts: readonly CoachHintFact[],
  revealedFactIds: readonly string[] = []
): CoachHintFact[] {
  const revealedSet = new Set(revealedFactIds);
  return facts
    .map((fact, index) => ({ fact, index }))
    .filter(({ fact }) => !fact.onFile && !revealedSet.has(fact.id))
    .sort((a, b) => {
      const pDiff =
        getFactPriorityScore(b.fact) - getFactPriorityScore(a.fact);
      if (pDiff !== 0) return pDiff;
      const ptsDiff = (b.fact.points ?? 0) - (a.fact.points ?? 0);
      if (ptsDiff !== 0) return ptsDiff;
      return a.index - b.index;
    })
    .map(({ fact }) => fact);
}

const GRANULAR_COACH_CATEGORIES = new Set([
  "chief_complaint",
  "symptom",
  "onset",
  "severity",
  "timing",
  "aggravating_factor",
  "relieving_factor",
  "associated_symptom",
  "past_medical_history",
  "surgical_history",
  "medication",
  "medications",
  "allergy",
  "allergies",
  "family_history",
  "social_history",
  "lifestyle",
  "review_of_systems",
]);

function resolveGranularCoachCategory(fact: CoachHintFact): string {
  const cat = fact.category.toLowerCase();
  if (cat === "red_flag") return "red_flag";
  const tag0 = fact.tags?.[0]?.toLowerCase();
  if (tag0 && GRANULAR_COACH_CATEGORIES.has(tag0)) {
    return tag0;
  }
  return cat;
}

function normalizedTopicsSet(fact: CoachHintFact): Set<string> {
  const tokens = new Set<string>();
  for (const t of [...(fact.topics ?? []), ...(fact.tags ?? [])]) {
    const clean = t.toLowerCase().replace(/[_-]+/g, " ").trim();
    if (clean) tokens.add(clean);
    for (const part of clean.split(/\s+/)) {
      if (part.length >= 3) tokens.add(part);
    }
  }
  return tokens;
}

function factTextForMatching(fact: CoachHintFact): string {
  return [
    ...(fact.topics ?? []),
    ...(fact.tags ?? []),
    fact.label,
  ]
    .join(" ")
    .toLowerCase()
    .replace(/[_-]+/g, " ");
}

/**
 * Derives a concise, Fog-of-War-safe topic label for an unrevealed finding.
 */
export function deriveFactTopicLabel(fact: CoachHintFact): string {
  const topics = normalizedTopicsSet(fact);
  const topicJoined = `${Array.from(topics).join(" ")} ${fact.label.toLowerCase()}`;
  const cat = resolveGranularCoachCategory(fact);

  if (cat === "red_flag") {
    if (/\b(radiation|jaw|left arm|arm|shoulder|spread)\b/.test(topicJoined)) {
      return "Radiation & Red-Flag Symptoms";
    }
    if (/\b(sweat|sweating|nausea|vomit|vomiting|diaphoresis)\b/.test(topicJoined)) {
      return "Associated Red-Flag Symptoms";
    }
    if (/\b(breath|breathing|breathlessness|shortness|dyspnea)\b/.test(topicJoined)) {
      return "Breathing & Red-Flag Symptoms";
    }
    if (/\b(fever|temperature)\b/.test(topicJoined)) {
      return "Fever & Warning Signs";
    }
    if (/\b(syncope|faint|dizzy|dizziness|lightheaded)\b/.test(topicJoined)) {
      return "Syncope & Neurological Red Flags";
    }
    return "Red-Flag Symptoms";
  }

  if (/\b(vaccin\w*|immuniz\w*|tetanus|booster)\b/.test(topicJoined)) {
    return "Immunization & Vaccination History";
  }

  if (/\b(pregnan\w*|gestat\w*|last menstrual|lmp|obstetric)\b/.test(topicJoined)) {
    return "Obstetric & Pregnancy History";
  }

  switch (cat) {
    case "chief_complaint":
      return "Chief Complaint";
    case "onset":
      return "Symptom Onset & Context";
    case "timing":
      return "Symptom Pattern & Timeline";
    case "severity":
      return "Symptom Severity";
    case "aggravating_factor":
      return "Triggers & Aggravating Factors";
    case "relieving_factor":
      return "Relieving Factors";
    case "associated_symptom":
      return "Associated Symptoms";
    case "pmh":
    case "past_medical_history":
      return "Past Medical History";
    case "surgical_history":
      return "Surgical History";
    case "medications":
    case "medication":
      return "Medications & Adherence";
    case "allergies":
    case "allergy":
      return "Allergies";
    case "family_history":
      return "Family History";
    case "social_history":
    case "lifestyle":
      if (/\b(smok\w*|tobacco|alcohol|drink\w*|cigarett\w*|caffeine|substance)\b/.test(topicJoined)) {
        return "Substance & Lifestyle History";
      }
      return "Social & Lifestyle History";
    case "review_of_systems":
      return "Review of Systems";
    case "hpi":
    case "symptom":
    default: {
      if (/\b(radiation|jaw|left arm|shoulder|spread)\b/.test(topicJoined)) {
        return "Symptom Radiation";
      }
      if (/\b(onset|when started|start)\b/.test(topicJoined)) {
        return "Symptom Onset & Context";
      }
      if (/\b(timing|pattern|duration|frequency|triggers)\b/.test(topicJoined)) {
        return "Symptom Pattern & Timeline";
      }
      if (/\b(severity|scale|how bad)\b/.test(topicJoined)) {
        return "Symptom Severity";
      }
      if (/\b(relief|relieving|better)\b/.test(topicJoined)) {
        return "Relieving Factors";
      }
      if (/\b(fever|temperature|cough)\b/.test(topicJoined)) {
        return "Associated Symptoms";
      }
      return "Symptom History";
    }
  }
}

/**
 * Selects the next unrevealed target finding while cycling through unrevealed
 * topics when `previousHintTopics` is supplied.
 */
export function selectNextHintTarget(
  rankedFindings: readonly CoachHintFact[],
  previousHintTopics: readonly string[] = []
): CoachHintFact | null {
  if (rankedFindings.length === 0) return null;
  if (previousHintTopics.length === 0) return rankedFindings[0];

  const counts = new Map<string, number>();
  for (const prev of previousHintTopics) {
    const key = prev.trim().toLowerCase();
    if (!key) continue;
    counts.set(key, (counts.get(key) ?? 0) + 1);
  }

  const lastTopic = previousHintTopics[previousHintTopics.length - 1]
    ?.trim()
    .toLowerCase();

  // First pass: pick highest-priority unrevealed finding whose topic has not been hinted yet
  for (const finding of rankedFindings) {
    const topicKey = deriveFactTopicLabel(finding).toLowerCase();
    if ((counts.get(topicKey) ?? 0) === 0) {
      return finding;
    }
  }

  // Second pass: pick the least-hinted topic, avoiding the most recently shown topic if alternatives exist
  let best: CoachHintFact = rankedFindings[0];
  let bestScore = Number.POSITIVE_INFINITY;

  for (const finding of rankedFindings) {
    const topicKey = deriveFactTopicLabel(finding).toLowerCase();
    const count = counts.get(topicKey) ?? 0;
    const recentPenalty =
      topicKey === lastTopic && rankedFindings.length > 1 ? 0.5 : 0;
    const score = count + recentPenalty;
    if (score < bestScore) {
      bestScore = score;
      best = finding;
    }
  }

  return best;
}

/**
 * Wrap-up hint returned when all discoverable anamnesis findings have been elicited.
 */
export function buildAllDiscoveredWrapUpHint(
  pronouns: PatientPronounSet,
  patientName?: string
): {
  hint: string;
  targetTopic: string;
  allDiscovered: true;
} {
  const subjectRef = pronouns.isCaregiverInterview
    ? `${pronouns.intervieweeLabel} shared about ${patientName?.trim() || pronouns.object}`
    : `${pronouns.subject} shared`;

  const targetRef = pronouns.isCaregiverInterview
    ? pronouns.intervieweeLabel
    : pronouns.object;

  return {
    hint: `You have uncovered all key findings — summarize what ${subjectRef}, explain your assessment to ${targetRef}, and outline clear next steps.`,
    targetTopic: "Consultation Wrap-Up",
    allDiscovered: true,
  };
}

/**
 * Builds a deterministic, 1-sentence Socratic hint directed at the top
 * unrevealed finding (respecting `previousHintTopics` cycling) using the
 * patient's exact pronouns and caregiver context, without leaking spoilers.
 */
export function buildDeterministicDirectedHint(
  rankedFindings: readonly CoachHintFact[],
  pronouns: PatientPronounSet,
  previousHintTopics: readonly string[] = []
): {
  hint: string;
  targetTopic: string;
} {
  const target = selectNextHintTarget(rankedFindings, previousHintTopics);
  if (!target) {
    const wrapUp = buildAllDiscoveredWrapUpHint(pronouns);
    return { hint: wrapUp.hint, targetTopic: wrapUp.targetTopic };
  }

  const targetTopic = deriveFactTopicLabel(target);
  const topics = `${Array.from(normalizedTopicsSet(target)).join(" ")} ${target.label.toLowerCase()}`;
  const cat = resolveGranularCoachCategory(target);
  const { subject, object, possessive, haveVerb, isCaregiverInterview, intervieweeLabel } =
    pronouns;

  const askPrefix = isCaregiverInterview
    ? `Have you asked ${intervieweeLabel}`
    : `Have you asked ${object}`;

  if (cat === "red_flag") {
    if (/\b(radiation|jaw|arm|shoulder|spread)\b/.test(topics)) {
      return {
        hint: `${askPrefix} whether ${possessive} discomfort radiates or spreads anywhere else?`,
        targetTopic,
      };
    }
    if (/\b(sweat|sweating|diaphoresis|nausea|vomit|vomiting)\b/.test(topics)) {
      const hasSweat = /\b(sweat|sweating|diaphoresis)\b/.test(topics);
      const hasNausea = /\b(nausea|nauseous|vomit|vomiting)\b/.test(topics);
      const phrase =
        hasSweat && hasNausea
          ? "sweating or nausea"
          : hasSweat
            ? "cold sweats or sweating"
            : "nausea or vomiting";
      return {
        hint: `${askPrefix} whether ${subject} ${haveVerb} had any associated warning signs like ${phrase}?`,
        targetTopic,
      };
    }
    if (/\b(fever|temperature)\b/.test(topics)) {
      return {
        hint: `${askPrefix} whether ${subject} ${haveVerb} had a fever or measured ${possessive} temperature?`,
        targetTopic,
      };
    }
    if (/\b(breath|breathing|breathlessness|shortness|dyspnea)\b/.test(topics)) {
      return {
        hint: `${askPrefix} whether ${subject} ${haveVerb} experienced any shortness of breath or trouble breathing?`,
        targetTopic,
      };
    }
    if (/\b(syncope|faint|dizzy|dizziness|lightheaded)\b/.test(topics)) {
      return {
        hint: `${askPrefix} whether ${subject} ${haveVerb} felt dizzy, lightheaded, or fainted?`,
        targetTopic,
      };
    }
    return {
      hint: `${askPrefix} about any urgent red-flag symptoms that could change clinical urgency?`,
      targetTopic,
    };
  }

  if (/\b(vaccin\w*|immuniz\w*|tetanus|booster)\b/.test(topics)) {
    return {
      hint: `${askPrefix} about ${possessive} vaccination or immunization history?`,
      targetTopic,
    };
  }

  if (/\b(pregnan\w*|gestat\w*|last menstrual|lmp|obstetric)\b/.test(topics)) {
    return {
      hint: `${askPrefix} about any possibility of pregnancy or relevant menstrual history?`,
      targetTopic,
    };
  }

  if (cat === "medications" || cat === "medication") {
    return {
      hint: `${askPrefix} what regular medications ${subject} ${subject === "they" ? "take" : "takes"} and whether ${subject} ${subject === "they" ? "take" : "takes"} them consistently?`,
      targetTopic,
    };
  }

  if (cat === "allergies" || cat === "allergy") {
    return {
      hint: `${askPrefix} whether ${subject} ${haveVerb} any medication, food, or environmental allergies?`,
      targetTopic,
    };
  }

  if (cat === "family_history") {
    return {
      hint: `${askPrefix} about any relevant medical conditions that run in ${possessive} family?`,
      targetTopic,
    };
  }

  if (cat === "surgical_history") {
    return {
      hint: `${askPrefix} whether ${subject} ${haveVerb} ever had any prior surgeries or operations?`,
      targetTopic,
    };
  }

  if (cat === "pmh" || cat === "past_medical_history") {
    return {
      hint: `${askPrefix} about any relevant past medical conditions or chronic diagnoses?`,
      targetTopic,
    };
  }

  if (cat === "social_history" || cat === "lifestyle") {
    if (/\b(smok\w*|tobacco|alcohol|drink\w*|cigarett\w*)\b/.test(topics)) {
      return {
        hint: `${askPrefix} about lifestyle habits such as smoking or alcohol intake?`,
        targetTopic,
      };
    }
    return {
      hint: `${askPrefix} about ${possessive} daily routine, occupation, stress, or home context?`,
      targetTopic,
    };
  }

  if (
    cat === "onset" ||
    /\b(onset|when started|start)\b/.test(topics)
  ) {
    return {
      hint: `${askPrefix} exactly when ${possessive} symptoms started and what ${subject} ${subject === "they" ? "were" : "was"} doing at the time?`,
      targetTopic,
    };
  }

  if (
    cat === "timing" ||
    /\b(timing|pattern|duration|triggers)\b/.test(topics)
  ) {
    return {
      hint: `${askPrefix} how ${possessive} symptoms have progressed over time and what brings them on?`,
      targetTopic,
    };
  }

  if (cat === "severity" || /\b(severity|scale|how bad)\b/.test(topics)) {
    return {
      hint: `${askPrefix} how severe ${possessive} symptoms feel at their worst?`,
      targetTopic,
    };
  }

  if (cat === "aggravating_factor") {
    return {
      hint: `${askPrefix} what activities or triggers seem to make ${possessive} symptoms worse?`,
      targetTopic,
    };
  }

  if (cat === "relieving_factor" || /\b(relief|relieving|rest)\b/.test(topics)) {
    return {
      hint: `${askPrefix} what, if anything, helps ease or relieve ${possessive} symptoms?`,
      targetTopic,
    };
  }

  if (cat === "chief_complaint") {
    return {
      hint: isCaregiverInterview
        ? `What open-ended question could invite ${intervieweeLabel} to describe ${possessive} main concern in more detail?`
        : `What open-ended question could invite ${object} to describe ${possessive} main concern in ${possessive} own words?`,
      targetTopic,
    };
  }

  if (cat === "review_of_systems" || cat === "associated_symptom") {
    return {
      hint: `${askPrefix} about any other associated symptoms ${subject} ${haveVerb} noticed alongside the main complaint?`,
      targetTopic,
    };
  }

  return {
    hint: `${askPrefix} specifically about ${possessive} ${targetTopic.toLowerCase()}?`,
    targetTopic,
  };
}

const PATIENT_DIRECTED_POSSESSIVE_RE =
  /\b(his|her)\s+(symptom|symptoms|pain|fever|cough|rash|ear|discomfort|history|med|meds|medication|medications|allerg|allergy|allergies|family|condition|conditions|sleep|appetite|breathing|onset|severity|temperature|illness|health)\b/gi;

const PATIENT_DIRECTED_SUBJECT_RE =
  /\b(he|she)\s+(has|had|is|was|takes|started|feels|felt|experienced)\b/gi;

/**
 * Checks whether an LLM-generated hint uses the wrong gender pronouns for
 * the patient (e.g., "she/her" for a male patient in a self-interview, or
 * wrong pronouns in a caregiver interview).
 */
export function hasWrongPatientPronouns(
  hintText: string,
  pronouns: PatientPronounSet
): boolean {
  if (!hintText.trim()) return false;

  if (pronouns.sexCategory === "neutral") {
    return /\b(she|her|hers|herself|he|him|his|himself)\b/i.test(hintText);
  }

  if (pronouns.isCaregiverInterview) {
    // Check patient-directed patterns even when caregiver and patient have opposite sexes
    PATIENT_DIRECTED_POSSESSIVE_RE.lastIndex = 0;
    let possMatch: RegExpExecArray | null;
    while ((possMatch = PATIENT_DIRECTED_POSSESSIVE_RE.exec(hintText)) !== null) {
      const used = possMatch[1].toLowerCase();
      if (pronouns.sexCategory === "female" && used === "his") return true;
      if (pronouns.sexCategory === "male" && used === "her") return true;
    }

    PATIENT_DIRECTED_SUBJECT_RE.lastIndex = 0;
    let subjMatch: RegExpExecArray | null;
    while ((subjMatch = PATIENT_DIRECTED_SUBJECT_RE.exec(hintText)) !== null) {
      const used = subjMatch[1].toLowerCase();
      if (pronouns.sexCategory === "female" && used === "he") return true;
      if (pronouns.sexCategory === "male" && used === "she") return true;
    }

    const rel = pronouns.intervieweeRelationship.toLowerCase();
    const caregiverIsMale =
      rel === "father" ||
      rel === "brother" ||
      /\b(father|brother|husband|male)\b/i.test(hintText);
    const caregiverIsFemale =
      rel === "mother" ||
      rel === "sister" ||
      /\b(mother|sister|wife|female)\b/i.test(hintText);

    if (
      pronouns.sexCategory === "female" &&
      !caregiverIsMale &&
      /\b(he|him|his|himself)\b/i.test(hintText)
    ) {
      return true;
    }

    if (
      pronouns.sexCategory === "male" &&
      !caregiverIsFemale &&
      /\b(she|her|hers|herself)\b/i.test(hintText)
    ) {
      return true;
    }

    return false;
  }

  if (pronouns.sexCategory === "male") {
    return /\b(she|her|hers|herself)\b/i.test(hintText);
  }
  return /\b(he|him|his|himself)\b/i.test(hintText);
}

const DEAD_END_CATEGORY_GUARDS: Array<{
  pattern: RegExp;
  matchesTarget: (fact: CoachHintFact) => boolean;
}> = [
  {
    pattern: /\bfamily\s+history\b/i,
    matchesTarget: (f) =>
      f.category === "family_history" ||
      /family/i.test(factTextForMatching(f)),
  },
  {
    pattern: /\ballerg(y|ies|ic)\b/i,
    matchesTarget: (f) =>
      f.category === "allergies" ||
      f.category === "allergy" ||
      /allerg/i.test(factTextForMatching(f)),
  },
  {
    pattern: /\b(medication|medications|prescript|pills|tablets|adherence)\b/i,
    matchesTarget: (f) =>
      f.category === "medications" ||
      f.category === "medication" ||
      /med|pill|tablet|adher|prescrip/i.test(factTextForMatching(f)),
  },
  {
    pattern: /\b(surger(y|ies)|surgical\s+history|operations?)\b/i,
    matchesTarget: (f) =>
      resolveGranularCoachCategory(f) === "surgical_history" ||
      /surg|operat/i.test(factTextForMatching(f)),
  },
  {
    pattern: /\b(smoking|smoke|tobacco|cigarettes?|alcohol|drinking)\b/i,
    matchesTarget: (f) =>
      /smok|tobacco|alcohol|drink|cigarett/i.test(factTextForMatching(f)),
  },
  {
    pattern: /\b(past\s+medical\s+history|medical\s+conditions|prior\s+diagnos)\b/i,
    matchesTarget: (f) => {
      const cat = resolveGranularCoachCategory(f);
      return (
        cat === "pmh" ||
        cat === "past_medical_history" ||
        (cat !== "surgical_history" &&
          /medical_history|medical history|condition|diagnos|pmh/i.test(
            factTextForMatching(f)
          ))
      );
    },
  },
  {
    pattern: /\b(vaccin(e|ation|ated)|immuniz(ation|ed)|tetanus)\b/i,
    matchesTarget: (f) =>
      /vaccin|immuniz|tetanus|booster/i.test(factTextForMatching(f)),
  },
  {
    pattern: /\b(pregnan(t|cy)|menstrual|lmp|obstetric)\b/i,
    matchesTarget: (f) =>
      /pregnan|gestat|menstrual|lmp|obstetric/i.test(factTextForMatching(f)),
  },
  {
    pattern: /\b(fever|temperature)\b/i,
    matchesTarget: (f) => /fever|temperature/i.test(factTextForMatching(f)),
  },
  {
    pattern: /\bcough(ing)?\b/i,
    matchesTarget: (f) => /cough/i.test(factTextForMatching(f)),
  },
  {
    pattern:
      /\b(shortness\s+of\s+breath|trouble\s+breathing|difficulty\s+breathing|breathlessness|dyspnea)\b/i,
    matchesTarget: (f) =>
      /breath|shortness|dyspnea/i.test(factTextForMatching(f)),
  },
  {
    pattern: /\b(nausea|nauseous|vomit(ing)?)\b/i,
    matchesTarget: (f) =>
      /nausea|nauseous|vomit|queasy/i.test(factTextForMatching(f)),
  },
  {
    pattern: /\b(sweat(ing|s)?|diaphoresis)\b/i,
    matchesTarget: (f) => /sweat|diaphoresis/i.test(factTextForMatching(f)),
  },
  {
    pattern: /\b(dizz(y|iness)|lightheaded(ness)?|syncope|faint(ing|ed)?)\b/i,
    matchesTarget: (f) =>
      /dizz|lightheaded|syncope|faint/i.test(factTextForMatching(f)),
  },
  {
    pattern: /\b(radiat(e|es|ing|ion)|spread(s|ing)?)\b/i,
    matchesTarget: (f) =>
      /radiat|spread|jaw|left\s*arm|shoulder/i.test(factTextForMatching(f)),
  },
];

const TOPIC_ALIGNMENT_CUES: Record<string, string[]> = {
  "Radiation & Red-Flag Symptoms": ["radiat", "spread", "jaw", "arm", "shoulder", "red-flag", "red flag", "warning"],
  "Associated Red-Flag Symptoms": ["sweat", "nausea", "vomit", "associated", "red-flag", "red flag", "warning", "symptom"],
  "Breathing & Red-Flag Symptoms": ["breath", "shortness", "dyspnea", "red-flag", "red flag", "warning"],
  "Fever & Warning Signs": ["fever", "temperature", "chill", "warning", "red-flag", "red flag"],
  "Syncope & Neurological Red Flags": ["faint", "syncope", "dizzy", "lightheaded", "neurolog", "warning", "red-flag", "red flag"],
  "Red-Flag Symptoms": ["red-flag", "red flag", "warning", "urgent", "symptom", "associated"],
  "Chief Complaint": ["main concern", "chief complaint", "brought", "brings", "describe", "own words", "concern"],
  "Symptom Onset & Context": ["onset", "start", "started", "begin", "began", "when", "doing", "context"],
  "Symptom Pattern & Timeline": ["pattern", "timeline", "time", "duration", "long", "often", "frequency", "changed", "progress", "trigger", "before"],
  "Symptom Severity": ["sever", "bad", "intense", "intensity", "scale", "worst", "rate"],
  "Triggers & Aggravating Factors": ["trigger", "worse", "aggravat", "exertion", "bring", "brings"],
  "Relieving Factors": ["reliev", "relief", "better", "ease", "help", "rest"],
  "Associated Symptoms": ["associated", "other symptom", "else", "alongside", "fever", "cough", "nausea", "sweat", "breath"],
  "Past Medical History": ["past medical", "medical history", "condition", "chronic", "diagnosed", "prior", "previous"],
  "Surgical History": ["surger", "surgical", "operation", "hospital"],
  "Immunization & Vaccination History": ["vaccin", "immuniz", "tetanus", "booster", "shot"],
  "Obstetric & Pregnancy History": ["pregnan", "gestat", "menstrual", "lmp", "obstetric"],
  "Medications & Adherence": ["medication", "medicine", "pill", "tablet", "drug", "prescri", "adher", "taking", "take", "refill"],
  Allergies: ["allerg", "reaction"],
  "Family History": ["family", "parent", "mother", "father", "sibling", "hereditary"],
  "Substance & Lifestyle History": ["smok", "tobacco", "alcohol", "drink", "lifestyle", "habit", "substance"],
  "Social & Lifestyle History": ["social", "lifestyle", "work", "job", "occupation", "stress", "sleep", "home", "daily", "habit"],
  "Review of Systems": ["review of systems", "other symptom", "associated", "else"],
  "Symptom Radiation": ["radiat", "spread", "jaw", "arm", "shoulder", "else"],
  "Symptom History": ["symptom", "pain", "discomfort", "history", "detail", "describe"],
};

/**
 * Verifies an LLM-generated hint actually steers toward one of the ranked
 * unrevealed findings while preserving Fog of War and correct patient pronouns.
 */
export function isHintAlignedWithTargets(
  hintText: string,
  targetFindings: readonly CoachHintFact[],
  options: HintAlignmentOptions = {}
): boolean {
  const trimmed = hintText.trim();
  if (!trimmed || trimmed.length < 12) return false;
  if (targetFindings.length === 0) return false;

  // Never speak in first person as the patient
  if (/^(i |my |i'm |i've )/i.test(trimmed)) return false;

  const lower = trimmed.toLowerCase();

  // Pronoun check
  if (options.pronouns && hasWrongPatientPronouns(trimmed, options.pronouns)) {
    return false;
  }

  // Fog-of-War leakage check against expected/differential diagnoses
  if (options.forbiddenTerms) {
    for (const term of options.forbiddenTerms) {
      const clean = term.trim().toLowerCase();
      if (clean.length < 5) continue;
      if (lower.includes(clean)) {
        return false;
      }
    }
  }

  // Reject dead-end categories that have zero unrevealed findings in targetFindings
  for (const guard of DEAD_END_CATEGORY_GUARDS) {
    if (guard.pattern.test(trimmed)) {
      const hasMatchingTarget = targetFindings.some(guard.matchesTarget);
      if (!hasMatchingTarget) {
        return false;
      }
    }
  }

  // Verify positive topical alignment with at least one unrevealed target finding
  for (const finding of targetFindings) {
    const topicLabel = deriveFactTopicLabel(finding);
    const labelCues = TOPIC_ALIGNMENT_CUES[topicLabel] ?? [];
    if (labelCues.some((cue) => lower.includes(cue))) {
      return true;
    }

    for (const topic of [...(finding.topics ?? []), ...(finding.tags ?? [])]) {
      const clean = topic.toLowerCase().replace(/[_-]+/g, " ").trim();
      if (clean.length >= 4 && lower.includes(clean)) {
        return true;
      }
      for (const word of clean.split(/\s+/)) {
        if (word.length >= 4 && lower.includes(word)) {
          return true;
        }
      }
    }
  }

  return false;
}
