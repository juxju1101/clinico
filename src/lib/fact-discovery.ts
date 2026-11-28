export interface DiscoveryTranscriptTurn {
  speaker: string;
  text: string;
}

export interface DiscoveryFactCandidate {
  id: string;
  category: string;
  label: string;
  layDescription: string;
  isCritical: boolean;
  finding?: "present" | "absent";
  topics?: string[];
  tags?: string[];
  awareness?: "knows" | "unknown_to_patient";
  onFile?: boolean;
}

export interface DiscoveredFactMatch {
  factId: string;
  label: string;
  category: string;
  isCritical: boolean;
  evidenceQuote: string;
}

export interface ConsultationExchange {
  exchangeIndex: number;
  inquiryText: string;
  patientText: string;
}

const PURE_GREETING_OR_FILLER_RE =
  /^(hi|hello|hey|good (morning|afternoon|evening)|hallo|guten (tag|morgen|abend)|thanks|thank you|danke|ok|okay|alright|sure|yes|no|yeah|nope|uh|um|hmm|mhm|i see|got it)[.!?\s]*$/i;

const PATIENT_CLARIFICATION_RE =
  /\b(what do you mean|what does that mean|sorry,?\s*what|could you (repeat|clarify|rephrase|explain)|say that again|didn't (quite )?(catch|hear|understand)|did not (quite )?(catch|hear|understand)|not sure what you mean|pardon\??|huh\??|wie bitte|was meinen sie)\b/i;

const CLINICAL_INQUIRY_CUE_RE =
  /\b(what|when|where|how|why|which|who|since|tell|describe|explain|walk me|any|have you|do you|did you|are you|were you|can you|could you|would you|feel|feeling|pain|ache|symptom|symptoms|history|med|meds|medication|medications|pill|pills|allergy|allergies|allergic|surgery|surgeries|surgical|operation|operations|fever|breath|breathing|shortness|chest|sleep|stress|work|family|smoking|smoke|alcohol|drink|onset|start|started|duration|long|radiate|radiating|radiation|worse|better|trigger|relief|nausea|vomit|vomiting|dizzy|dizziness|sweat|sweating|schmerz|wann|seit|wie|wo|was|medikament|allergie|fieber|atem)\b/i;

const OPEN_HISTORY_PROMPT_RE =
  /\b(what brings you|brings you in|how can i help|what('?s| is) going on|tell me (more|about|everything)|walk me through|what happened|what('?s| has) been happening|describe what|what symptoms|anything else|other symptoms|was führt sie|wie kann ich helfen)\b/i;

const GRANULAR_CATEGORIES = new Set([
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

const OPEN_PROMPT_ALLOWED_CATEGORIES = new Set([
  "chief_complaint",
  "hpi",
  "symptom",
  "onset",
  "severity",
  "timing",
  "aggravating_factor",
  "relieving_factor",
  "associated_symptom",
]);

const EXPLICIT_NEGATION_RE =
  /\b(no|not|never|none|neither|nor|denies|deny|denied|negative|nothing|haven't had|haven't|hasn't|hadn't|don't|doesn't|didn't|won't|wouldn't|can't|cannot|without|free of|nope|nah)\b/i;

const FAMILY_HISTORY_INQUIRY_RE =
  /\b(family|father|dad|mother|mom|mum|parent|parents|sibling|siblings|brother|sister|grandparent|grandparents|runs in|hereditary|relatives?|genetic|know (?:anyone|someone)|anyone else|in your (?:house|home))\b/i;

const FAMILY_MEMBER_MENTION_RE =
  /\b(mother|mom|mum|father|dad|parent|parents|sibling|siblings|brother|sister|grandparent|grandparents|family)\b/i;

const PERSONAL_ONLY_HISTORY_INQUIRY_RE =
  /\b(?:have|did) you (?:ever )?(?:had|have|experienced?|suffered?)\b/i;

const SHORT_CLINICAL_TOKENS = new Set([
  "jaw",
  "arm",
  "leg",
  "ear",
  "eye",
  "pee",
  "hot",
  "dry",
  "flu",
  "red",
  "bp",
  "ecg",
  "ekg",
]);

const CLINICAL_STEM_MAP: Record<string, string> = {
  cough: "cough",
  coughing: "cough",
  coughed: "cough",
  coughs: "cough",
  sweat: "sweat",
  sweating: "sweat",
  sweats: "sweat",
  sweaty: "sweat",
  diaphoresis: "sweat",
  nausea: "nausea",
  nauseous: "nausea",
  queasy: "nausea",
  breath: "breath",
  breathing: "breath",
  breathless: "breath",
  breathlessness: "breath",
  shortness: "breath",
  dyspnea: "breath",
  vomit: "vomit",
  vomiting: "vomit",
  vomited: "vomit",
  vomits: "vomit",
  surgery: "surgery",
  surgeries: "surgery",
  surgical: "surgery",
  operation: "surgery",
  operations: "surgery",
  operated: "surgery",
  allergy: "allergy",
  allergies: "allergy",
  allergic: "allergy",
  medication: "medication",
  medications: "medication",
  medicine: "medication",
  medicines: "medication",
  med: "medication",
  meds: "medication",
  pill: "medication",
  pills: "medication",
  tablet: "medication",
  tablets: "medication",
  smoke: "smoke",
  smokes: "smoke",
  smoking: "smoke",
  smoked: "smoke",
  mom: "mother",
  mum: "mother",
  dad: "father",
  asthmas: "asthma",
  inhalers: "inhaler",
};

const STOPWORDS = new Set([
  "the",
  "and",
  "for",
  "with",
  "that",
  "this",
  "from",
  "have",
  "has",
  "had",
  "having",
  "been",
  "were",
  "was",
  "are",
  "what",
  "when",
  "where",
  "which",
  "whose",
  "whom",
  "their",
  "there",
  "about",
  "around",
  "since",
  "after",
  "before",
  "during",
  "while",
  "only",
  "just",
  "very",
  "more",
  "most",
  "some",
  "such",
  "than",
  "then",
  "they",
  "them",
  "into",
  "onto",
  "upon",
  "also",
  "even",
  "both",
  "each",
  "much",
  "many",
  "over",
  "under",
  "does",
  "did",
  "doing",
  "done",
  "patient",
  "reports",
  "report",
  "reported",
  "denies",
  "deny",
  "denied",
  "explicitly",
  "history",
  "present",
  "absent",
  "symptoms",
  "symptom",
  "feel",
  "feels",
  "feeling",
  "think",
  "thinking",
  "thought",
  "really",
  "actually",
  "basically",
  "honestly",
  "frankly",
  "probably",
  "maybe",
  "usually",
  "always",
  "never",
  "none",
  "nothing",
  "anything",
  "something",
  "everything",
  "someone",
  "anyone",
  "everyone",
  "like",
  "fine",
  "okay",
  "alright",
  "good",
  "well",
  "sure",
  "yeah",
  "nope",
  "right",
  "normal",
  "little",
  "pretty",
  "quite",
  "kind",
  "sort",
  "thing",
  "things",
  "other",
  "another",
  "going",
  "getting",
  "looking",
  "trying",
  "talking",
  "asking",
  "saying",
  "said",
  "says",
  "tell",
  "told",
  "want",
  "wanted",
  "need",
  "needed",
  "take",
  "took",
  "taken",
  "taking",
  "make",
  "made",
  "making",
  "come",
  "came",
  "coming",
  "know",
  "knew",
  "known",
  "recent",
  "recently",
  "previous",
  "previously",
  "prior",
  "today",
  "yesterday",
  "morning",
  "afternoon",
  "evening",
  "night",
  "started",
  "start",
  "happened",
  "happen",
  "bother",
  "bothered",
  "hours",
  "days",
  "weeks",
  "months",
  "years",
  "time",
  "times",
  "mild",
  "moderate",
  "severe",
  "doctor",
  "clinic",
  "visit",
  "could",
  "would",
  "should",
  "might",
  "still",
  "either",
  "neither",
  "without",
  "though",
  "although",
  "because",
  "here",
  "your",
  "mine",
  "myself",
  "yourself",
  "himself",
  "herself",
  "themselves",
  "first",
  "last",
  "next",
  "back",
  "down",
  "away",
  "home",
  "haven",
  "hasn",
  "hadn",
  "didn",
  "doesn",
  "wouldn",
  "couldn",
  "shouldn",
  "wasn",
  "weren",
  "aren",
  "isn",
  "will",
  "cannot",
  "oder",
  "und",
  "mit",
  "von",
  "eine",
  "einer",
  "einem",
  "einen",
  "sich",
  "nicht",
  "auch",
  "noch",
  "nach",
  "seit",
  "beim",
  "über",
]);

const CATEGORY_TOPIC_KEYWORDS: Record<string, string[]> = {
  chief_complaint: [
    "reason",
    "visit",
    "brings",
    "main",
    "concern",
    "problem",
    "issue",
    "complaint",
    "wrong",
    "happened",
    "happening",
    "symptom",
    "symptoms",
    "feeling",
  ],
  symptom: [
    "symptom",
    "symptoms",
    "pain",
    "ache",
    "pressure",
    "tightness",
    "discomfort",
    "feel",
    "feeling",
    "where",
    "location",
    "describe",
    "notice",
    "noticed",
  ],
  onset: [
    "onset",
    "start",
    "started",
    "begin",
    "began",
    "when",
    "since",
    "first",
    "sudden",
    "suddenly",
    "gradual",
    "gradually",
    "doing",
    "how long",
  ],
  severity: [
    "severe",
    "severity",
    "scale",
    "rate",
    "bad",
    "intense",
    "intensity",
    "worst",
    "mild",
    "moderate",
    "1 to 10",
    "out of 10",
    "painful",
  ],
  timing: [
    "timing",
    "pattern",
    "constant",
    "intermittent",
    "comes and goes",
    "duration",
    "long",
    "often",
    "frequency",
    "frequent",
    "how long",
    "continuous",
    "episodic",
    "progress",
    "progressed",
    "changed",
  ],
  aggravating_factor: [
    "worse",
    "worsen",
    "worsens",
    "worsening",
    "aggravate",
    "aggravates",
    "aggravating",
    "trigger",
    "triggers",
    "exertion",
    "walking",
    "moving",
    "movement",
    "eating",
    "breathing",
    "coughing",
    "bring on",
    "brings on",
  ],
  relieving_factor: [
    "better",
    "relief",
    "relieve",
    "relieves",
    "relieving",
    "ease",
    "eases",
    "help",
    "helps",
    "improve",
    "improves",
    "rest",
    "resting",
    "sitting",
    "lying",
  ],
  associated_symptom: [
    "associated",
    "other",
    "else",
    "alongside",
    "accompany",
    "accompanying",
    "fever",
    "cough",
    "nausea",
    "vomiting",
    "sweating",
    "dizziness",
    "shortness",
    "breath",
    "breathing",
    "headache",
    "rash",
    "fatigue",
    "weakness",
  ],
  hpi: [
    "pain",
    "ache",
    "pressure",
    "tightness",
    "discomfort",
    "symptom",
    "symptoms",
    "start",
    "started",
    "when",
    "long",
    "duration",
    "worse",
    "better",
    "radiate",
    "radiates",
    "radiating",
    "radiation",
    "location",
    "where",
    "scale",
    "severity",
  ],
  red_flag: [
    "sweat",
    "sweats",
    "sweating",
    "breath",
    "breathing",
    "breathlessness",
    "shortness",
    "dizzy",
    "dizziness",
    "lightheaded",
    "faint",
    "fainted",
    "fainting",
    "syncope",
    "fever",
    "temperature",
    "chill",
    "chills",
    "blood",
    "bleed",
    "bleeding",
    "chest",
    "arm",
    "jaw",
    "shoulder",
    "nausea",
    "nauseous",
    "vomit",
    "vomiting",
    "vomited",
    "numb",
    "numbness",
    "weak",
    "weakness",
    "vision",
    "weight",
  ],
  pmh: [
    "history",
    "medical",
    "condition",
    "conditions",
    "diagnosed",
    "diagnosis",
    "chronic",
    "previous",
    "past",
    "before",
  ],
  past_medical_history: [
    "history",
    "medical",
    "condition",
    "conditions",
    "diagnosed",
    "diagnosis",
    "chronic",
    "previous",
    "past",
  ],
  surgical_history: ["surgery", "surgical", "operation", "operations", "hospital"],
  medications: [
    "med",
    "meds",
    "medicine",
    "medicines",
    "medication",
    "medications",
    "pill",
    "pills",
    "tablet",
    "tablets",
    "drug",
    "drugs",
    "prescription",
    "prescribed",
    "taking",
    "take",
    "dose",
    "inhaler",
    "ibuprofen",
    "aspirin",
    "refill",
  ],
  medication: [
    "med",
    "meds",
    "medicine",
    "medicines",
    "medication",
    "medications",
    "pill",
    "pills",
    "tablet",
    "tablets",
    "drug",
    "drugs",
    "prescription",
    "prescribed",
    "taking",
    "take",
    "dose",
    "inhaler",
    "ibuprofen",
    "aspirin",
  ],
  allergies: ["allergy", "allergies", "allergic", "reaction", "reactions"],
  allergy: ["allergy", "allergies", "allergic", "reaction", "reactions"],
  family_history: [
    "family",
    "mother",
    "mom",
    "mum",
    "father",
    "dad",
    "parent",
    "parents",
    "sibling",
    "siblings",
    "brother",
    "sister",
    "grandparent",
    "grandparents",
    "hereditary",
    "runs in",
    "relatives",
    "know anyone",
    "know someone",
    "anyone else",
    "in your house",
    "in your home",
  ],
  social_history: [
    "smoke",
    "smokes",
    "smoking",
    "cigarette",
    "cigarettes",
    "tobacco",
    "alcohol",
    "drink",
    "drinking",
    "work",
    "job",
    "occupation",
    "stress",
    "sleep",
    "diet",
    "exercise",
    "living",
    "home",
  ],
  lifestyle: [
    "smoke",
    "smokes",
    "smoking",
    "cigarette",
    "cigarettes",
    "alcohol",
    "drink",
    "drinking",
    "stress",
    "sleep",
    "diet",
    "exercise",
  ],
  review_of_systems: [
    "fever",
    "cough",
    "breathing",
    "shortness",
    "nausea",
    "sweating",
    "dizziness",
    "other symptoms",
    "associated",
  ],
};

function isClinicianSpeaker(speaker: string): boolean {
  return speaker === "student" || speaker === "doctor";
}

function normalizeClinicalToken(token: string): string {
  const lower = token.toLowerCase();
  return CLINICAL_STEM_MAP[lower] ?? lower;
}

function tokenizeMeaningful(text: string): string[] {
  const raw = text
    .toLowerCase()
    .replace(/[_-]+/g, " ")
    .replace(/[^a-z0-9äöüß\s]/gi, " ")
    .split(/\s+/)
    .filter((w) => (w.length >= 4 || SHORT_CLINICAL_TOKENS.has(w)) && !STOPWORDS.has(w))
    .map(normalizeClinicalToken);
  return Array.from(new Set(raw));
}

function extractNormalizedWordSet(text: string): Set<string> {
  const words = text
    .toLowerCase()
    .replace(/[_-]+/g, " ")
    .replace(/[^a-z0-9äöüß\s]/gi, " ")
    .split(/\s+/)
    .filter(Boolean);
  const set = new Set<string>();
  for (const w of words) {
    set.add(w);
    set.add(normalizeClinicalToken(w));
  }
  return set;
}

function hasWordMatch(text: string, token: string): boolean {
  const normToken = normalizeClinicalToken(token);
  if (!token.includes(" ")) {
    const wordSet = extractNormalizedWordSet(text);
    if (wordSet.has(normToken) || wordSet.has(token.toLowerCase())) {
      return true;
    }
  }
  const escaped = token.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  return new RegExp(`\\b${escaped}\\b`, "i").test(text);
}

function resolveEffectiveCategory(fact: DiscoveryFactCandidate): string {
  const tag0 = fact.tags?.[0]?.toLowerCase();
  if (tag0 && GRANULAR_CATEGORIES.has(tag0)) {
    return tag0;
  }
  const topic0 = fact.topics?.[0]?.toLowerCase();
  if (topic0 && GRANULAR_CATEGORIES.has(topic0)) {
    return topic0;
  }
  return fact.category.toLowerCase();
}

function isAbsentFact(fact: DiscoveryFactCandidate): boolean {
  if (fact.finding === "absent") return true;
  if (fact.finding === "present") return false;
  return /^\s*(?:no|denies|explicitly denies|without|absent|negative for)\b/i.test(
    fact.label
  );
}

const CONTRACTION_REPLACEMENTS: Array<[RegExp, string]> = [
  [/\bdidn't\b/gi, "did not"],
  [/\bdon't\b/gi, "do not"],
  [/\bdoesn't\b/gi, "does not"],
  [/\bhaven't\b/gi, "have not"],
  [/\bhasn't\b/gi, "has not"],
  [/\bhadn't\b/gi, "had not"],
  [/\bi've\b/gi, "i have"],
  [/\byou've\b/gi, "you have"],
  [/\bwe've\b/gi, "we have"],
  [/\bthey've\b/gi, "they have"],
  [/\bit's\b/gi, "it is"],
  [/\bthat's\b/gi, "that is"],
  [/\bthere's\b/gi, "there is"],
  [/\bwhat's\b/gi, "what is"],
  [/\bcan't\b/gi, "can not"],
  [/\bcannot\b/gi, "can not"],
  [/\bwon't\b/gi, "will not"],
  [/\bwouldn't\b/gi, "would not"],
  [/\bcouldn't\b/gi, "could not"],
  [/\bshouldn't\b/gi, "should not"],
  [/\bisn't\b/gi, "is not"],
  [/\bwasn't\b/gi, "was not"],
  [/\bweren't\b/gi, "were not"],
  [/\baren't\b/gi, "are not"],
  [/\bi'm\b/gi, "i am"],
  [/\byou're\b/gi, "you are"],
  [/\bthey're\b/gi, "they are"],
  [/\bi'll\b/gi, "i will"],
  [/\bi'd\b/gi, "i would"],
];

export function normalizeForQuoteMatch(text: string): string {
  let normalized = text
    .toLowerCase()
    .replace(/[‘’]/g, "'")
    .replace(/[“”"]/g, "");
  for (const [pattern, replacement] of CONTRACTION_REPLACEMENTS) {
    normalized = normalized.replace(pattern, replacement);
  }
  return normalized
    .replace(/'/g, "")
    .replace(/[.…]+$/g, "")
    .replace(/[^a-z0-9äöüß\s]/gi, " ")
    .replace(/\s+/g, " ")
    .trim();
}

export function isQuoteVerifiedInExchange(
  quote: string,
  patientText: string
): boolean {
  const rawSegments = quote.split(/(?:\.\.\.|…)+/);
  const segments = rawSegments
    .map((seg) => normalizeForQuoteMatch(seg))
    .filter((seg) => seg.length > 0);
  if (segments.length === 0) return false;

  const cleanTurn = normalizeForQuoteMatch(patientText);
  if (!cleanTurn) return false;

  if (segments.length === 1 && segments[0].length < 3) {
    return cleanTurn === segments[0];
  }

  let searchFrom = 0;
  for (const segment of segments) {
    const slice = cleanTurn.slice(searchFrom);
    const escaped = segment.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    const re = new RegExp(`(?:^|\\s)${escaped}(?:$|\\s)`, "i");
    const match = re.exec(slice);
    if (!match) return false;
    searchFrom +=
      match.index + match[0].length - (match[0].endsWith(" ") ? 1 : 0);
  }

  return true;
}

/**
 * Returns true only when a clinician utterance represents a genuine clinical
 * inquiry rather than a turn-0 greeting, acknowledgement, or short filler.
 */
export function isSubstantiveClinicianInquiry(text: string): boolean {
  const trimmed = text.trim();
  if (!trimmed) return false;
  if (PURE_GREETING_OR_FILLER_RE.test(trimmed)) return false;

  const words = trimmed.split(/\s+/).filter(Boolean);
  if (trimmed.includes("?") && words.length >= 2) {
    return true;
  }

  return words.length >= 2 && CLINICAL_INQUIRY_CUE_RE.test(trimmed);
}

/**
 * Returns true when the transcript contains at least one substantive
 * clinician inquiry turn.
 */
export function hasSubstantiveClinicianInquiry(
  transcript: DiscoveryTranscriptTurn[]
): boolean {
  return transcript.some(
    (t) => isClinicianSpeaker(t.speaker) && isSubstantiveClinicianInquiry(t.text)
  );
}

/**
 * Pairs each post-inquiry patient turn with its immediately preceding clinician
 * inquiry, supporting a sticky 1-turn clarification window when the patient asks
 * for clarification (e.g. "What do you mean?") and the clinician clarifies.
 */
export function buildConsultationExchanges(
  transcript: DiscoveryTranscriptTurn[]
): ConsultationExchange[] {
  const exchanges: ConsultationExchange[] = [];
  let lastInquiryText: string | null = null;
  let clarificationWindowOpen = false;

  for (const turn of transcript) {
    if (isClinicianSpeaker(turn.speaker)) {
      const trimmed = turn.text.trim();
      const isFiller = !trimmed || PURE_GREETING_OR_FILLER_RE.test(trimmed);
      const isSubstantive = isSubstantiveClinicianInquiry(trimmed);

      if (clarificationWindowOpen && lastInquiryText !== null && !isFiller) {
        clarificationWindowOpen = false;
        const wordCount = trimmed.split(/\s+/).filter(Boolean).length;
        // Short clarifications or follow-up fragments inherit the prior inquiry context
        if (!isSubstantive || wordCount <= 5) {
          lastInquiryText = `${lastInquiryText} ${trimmed}`;
        } else {
          lastInquiryText = trimmed;
        }
        continue;
      }

      clarificationWindowOpen = false;
      lastInquiryText = isSubstantive ? trimmed : null;
      continue;
    }

    if (turn.speaker === "patient" && lastInquiryText !== null) {
      const trimmed = turn.text.trim();
      if (PATIENT_CLARIFICATION_RE.test(trimmed)) {
        clarificationWindowOpen = true;
        continue;
      }
      clarificationWindowOpen = false;
      if (!PURE_GREETING_OR_FILLER_RE.test(trimmed)) {
        exchanges.push({
          exchangeIndex: exchanges.length,
          inquiryText: lastInquiryText,
          patientText: turn.text,
        });
      }
    }
  }

  return exchanges;
}

const GENERIC_CATEGORY_TOKENS = new Set([
  "past",
  "medical",
  "surgical",
  "social",
  "family",
  "review",
  "systems",
  "chief",
  "complaint",
  "onset",
  "severity",
  "timing",
  "aggravating",
  "factor",
  "relieving",
  "associated",
  "lifestyle",
  "drug",
  "drugs",
]);

function getFactTokenBundle(fact: DiscoveryFactCandidate) {
  const effectiveCategory = resolveEffectiveCategory(fact);
  const absent = isAbsentFact(fact);
  const topicText = (fact.topics ?? []).join(" ");
  const labelAndTopicTokens = tokenizeMeaningful(`${fact.label} ${topicText}`);
  const allTokens = tokenizeMeaningful(
    `${fact.label} ${fact.layDescription} ${topicText}`
  );
  const patientTokens = absent
    ? labelAndTopicTokens.length > 0
      ? labelAndTopicTokens
      : allTokens
    : allTokens;
  const inquiryTokens = labelAndTopicTokens;

  // Primary topic tokens exclude generic category words for strict absent/unknown matching
  const rawTopicTokens = tokenizeMeaningful(topicText).filter(
    (tok) => !GENERIC_CATEGORY_TOKENS.has(tok) && tok !== effectiveCategory
  );
  const primaryTopicTokens =
    rawTopicTokens.length > 0
      ? rawTopicTokens
      : tokenizeMeaningful(fact.label).filter(
          (tok) => !GENERIC_CATEGORY_TOKENS.has(tok)
        );

  return {
    effectiveCategory,
    absent,
    patientTokens,
    inquiryTokens,
    primaryTopicTokens,
  };
}

function getCategoryCues(
  effectiveCategory: string,
  rawCategory: string
): string[] {
  const cues = new Set<string>(CATEGORY_TOPIC_KEYWORDS[effectiveCategory] ?? []);
  const rawLower = rawCategory.toLowerCase();
  if (rawLower === "red_flag" && effectiveCategory !== "red_flag") {
    for (const c of CATEGORY_TOPIC_KEYWORDS.red_flag ?? []) {
      cues.add(c);
    }
  } else if (cues.size === 0) {
    for (const c of CATEGORY_TOPIC_KEYWORDS[rawLower] ?? []) {
      cues.add(c);
    }
  }
  return Array.from(cues);
}

const FAMILY_RELATION_TOKENS = new Set([
  "family",
  "mother",
  "father",
  "parent",
  "parents",
  "sibling",
  "siblings",
  "brother",
  "sister",
  "grandparent",
  "grandparents",
]);

function isInquiryRelevantToFact(
  fact: DiscoveryFactCandidate,
  inquiryText: string,
  patientText?: string
): boolean {
  const {
    effectiveCategory,
    absent,
    patientTokens,
    inquiryTokens,
    primaryTopicTokens,
  } = getFactTokenBundle(fact);
  const rawCatLower = fact.category.toLowerCase();

  // Family history requires a family/indirect-contact inquiry cue, OR a relevant
  // symptom/condition inquiry (not a strictly personal "have you ever had..." question)
  // when the patient explicitly names a family member together with the condition.
  if (
    effectiveCategory === "family_history" ||
    rawCatLower === "family_history"
  ) {
    if (FAMILY_HISTORY_INQUIRY_RE.test(inquiryText)) {
      return true;
    }
    if (
      patientText &&
      !PERSONAL_ONLY_HISTORY_INQUIRY_RE.test(inquiryText) &&
      FAMILY_MEMBER_MENTION_RE.test(patientText)
    ) {
      const conditionTokens = primaryTopicTokens.filter(
        (tok) => !FAMILY_RELATION_TOKENS.has(tok)
      );
      const inquiryMatchedCondition =
        conditionTokens.some((tok) => hasWordMatch(inquiryText, tok)) ||
        inquiryTokens.some(
          (tok) => !FAMILY_RELATION_TOKENS.has(tok) && hasWordMatch(inquiryText, tok)
        );
      const patientMatchedCondition = patientTokens.some(
        (tok) => !FAMILY_RELATION_TOKENS.has(tok) && hasWordMatch(patientText, tok)
      );
      return inquiryMatchedCondition && patientMatchedCondition;
    }
    return false;
  }

  // Unknown-to-patient facts require the clinician to specifically ask about that test/value/number
  if (fact.awareness === "unknown_to_patient") {
    const specificTokens =
      primaryTopicTokens.length > 0 ? primaryTopicTokens : inquiryTokens;
    return specificTokens.some((tok) => hasWordMatch(inquiryText, tok));
  }

  const allowOpenPrompt =
    !absent &&
    rawCatLower !== "red_flag" &&
    OPEN_PROMPT_ALLOWED_CATEGORIES.has(effectiveCategory);
  const categoryCues = getCategoryCues(effectiveCategory, rawCatLower);

  return (
    (allowOpenPrompt && OPEN_HISTORY_PROMPT_RE.test(inquiryText)) ||
    inquiryTokens.some((tok) => hasWordMatch(inquiryText, tok)) ||
    categoryCues.some((cue) => hasWordMatch(inquiryText, cue))
  );
}

export function isAbsentDiscoveryFact(fact: DiscoveryFactCandidate): boolean {
  return isAbsentFact(fact);
}

export function patientHasClinicalAnchorForFact(
  fact: DiscoveryFactCandidate,
  patientText: string
): boolean {
  const { patientTokens } = getFactTokenBundle(fact);
  return patientTokens.some((tok) => hasWordMatch(patientText, tok));
}

export function inquiryExplicitlyNamesFactTopic(
  fact: DiscoveryFactCandidate,
  inquiryText: string
): boolean {
  const { primaryTopicTokens, effectiveCategory } = getFactTokenBundle(fact);
  if (primaryTopicTokens.some((tok) => hasWordMatch(inquiryText, tok))) {
    return true;
  }
  if (
    effectiveCategory === "surgical_history" ||
    effectiveCategory === "allergies" ||
    effectiveCategory === "allergy" ||
    effectiveCategory === "medications" ||
    effectiveCategory === "medication"
  ) {
    return (CATEGORY_TOPIC_KEYWORDS[effectiveCategory] ?? []).some((cue) =>
      hasWordMatch(inquiryText, cue)
    );
  }
  return false;
}

/**
 * Verifies that a single fact was legitimately discovered in a specific
 * clinician-patient exchange with a verified quote and topical inquiry alignment.
 */
export function verifyFactDiscoveryInExchange(
  fact: DiscoveryFactCandidate,
  exchange: ConsultationExchange,
  evidenceQuote: string,
  contextFacts?: DiscoveryFactCandidate[]
): boolean {
  if (fact.onFile) return false;
  if (!isQuoteVerifiedInExchange(evidenceQuote, exchange.patientText)) {
    return false;
  }
  if (!isInquiryRelevantToFact(fact, exchange.inquiryText, exchange.patientText)) {
    return false;
  }

  const { absent, patientTokens } = getFactTokenBundle(fact);
  if (absent) {
    if (!EXPLICIT_NEGATION_RE.test(exchange.patientText)) {
      return false;
    }
    const patientMatched = patientTokens.filter((tok) =>
      hasWordMatch(exchange.patientText, tok)
    );
    if (patientMatched.length >= 1) {
      return true;
    }
    // No clinical anchor in patient reply: require targeted inquiry naming this fact's primary topic
    if (!inquiryExplicitlyNamesFactTopic(fact, exchange.inquiryText)) {
      return false;
    }
    if (contextFacts) {
      const matchingAbsentFacts = contextFacts.filter(
        (other) =>
          !other.onFile &&
          isAbsentFact(other) &&
          inquiryExplicitlyNamesFactTopic(other, exchange.inquiryText)
      );
      if (matchingAbsentFacts.length > 1) {
        return false;
      }
    }
    return true;
  }

  return true;
}

/**
 * Extracts newly discovered facts from a transcript only when:
 * 1. At least one substantive clinician inquiry preceded the patient's
 *    response (non-sticky across filler turns, with a 1-turn clarification window).
 * 2. The clinician's inquiry is topically relevant to the fact (with open-ended
 *    prompts restricted strictly to chief_complaint/hpi non-absent findings).
 * 3. The patient's response matches meaningful clinical tokens at strict word
 *    boundaries (and for absent findings, contains explicit negation + either a
 *    clinical anchor in the reply or a targeted single-topic inquiry).
 */
export function extractDiscoveredFactsFromTranscript(
  transcript: DiscoveryTranscriptTurn[],
  unrevealedFacts: DiscoveryFactCandidate[]
): DiscoveredFactMatch[] {
  if (unrevealedFacts.length === 0 || transcript.length === 0) {
    return [];
  }

  const pairedExchanges = buildConsultationExchanges(transcript);
  if (pairedExchanges.length === 0) {
    return [];
  }

  const newlyRevealed: DiscoveredFactMatch[] = [];

  for (const fact of unrevealedFacts) {
    if (fact.onFile) continue;

    const { absent, patientTokens } = getFactTokenBundle(fact);
    if (patientTokens.length === 0) continue;

    for (const exchange of pairedExchanges) {
      if (absent && !EXPLICIT_NEGATION_RE.test(exchange.patientText)) {
        continue;
      }

      if (!isInquiryRelevantToFact(fact, exchange.inquiryText, exchange.patientText)) {
        continue;
      }

      const patientMatched = patientTokens.filter((tok) =>
        hasWordMatch(exchange.patientText, tok)
      );

      if (absent) {
        if (patientMatched.length < 1) {
          // Allow targeted single-topic inquiry when patient gives an explicit negation ("No, never.")
          if (!inquiryExplicitlyNamesFactTopic(fact, exchange.inquiryText)) {
            continue;
          }
          const matchingAbsentFacts = unrevealedFacts.filter(
            (other) =>
              !other.onFile &&
              isAbsentFact(other) &&
              inquiryExplicitlyNamesFactTopic(other, exchange.inquiryText)
          );
          if (matchingAbsentFacts.length !== 1) {
            continue;
          }
        }
      } else if (fact.awareness === "unknown_to_patient") {
        const hasUncertaintyPhrase =
          /\b(don't know|do not know|not sure|no idea|can't remember|cannot remember|never told|haven't been told|unknown)\b/i.test(
            exchange.patientText
          );
        const threshold = hasUncertaintyPhrase
          ? 1
          : Math.min(2, patientTokens.length);
        if (patientMatched.length < threshold) {
          continue;
        }
      } else {
        const patientThreshold = Math.min(2, patientTokens.length);
        if (patientMatched.length < patientThreshold) {
          continue;
        }
      }

      newlyRevealed.push({
        factId: fact.id,
        label: fact.label,
        category: fact.category,
        isCritical: fact.isCritical,
        evidenceQuote: exchange.patientText.slice(0, 140),
      });
      break;
    }
  }

  return newlyRevealed;
}

/**
 * Verifies that an evidence quote genuinely appears in a patient turn that
 * occurred AFTER at least one substantive clinician inquiry.
 * Rejects both pre-inquiry-only quotes AND hallucinated quotes.
 */
export function isQuoteVerifiedInPostInquiryTurn(
  quote: string,
  transcript: DiscoveryTranscriptTurn[]
): boolean {
  let seenInquiry = false;

  for (const turn of transcript) {
    if (isClinicianSpeaker(turn.speaker)) {
      if (isSubstantiveClinicianInquiry(turn.text)) {
        seenInquiry = true;
      }
      continue;
    }

    if (turn.speaker === "patient" && seenInquiry) {
      if (isQuoteVerifiedInExchange(quote, turn.text)) {
        return true;
      }
    }
  }

  return false;
}

/**
 * Returns true if an evidence quote only appears in patient turns that occurred
 * before the first substantive clinician inquiry (e.g. turn-0 greeting).
 */
export function isQuoteFromPreInquiryOnly(
  quote: string,
  transcript: DiscoveryTranscriptTurn[]
): boolean {
  const normQuote = quote.trim().toLowerCase();
  if (!normQuote) return true;

  let seenInquiry = false;
  let foundPreInquiry = false;
  let foundPostInquiry = false;

  for (const turn of transcript) {
    if (isClinicianSpeaker(turn.speaker)) {
      if (isSubstantiveClinicianInquiry(turn.text)) {
        seenInquiry = true;
      }
      continue;
    }

    if (turn.speaker === "patient") {
      const normTurn = turn.text.toLowerCase();
      if (
        normTurn.includes(normQuote) ||
        isQuoteVerifiedInExchange(quote, turn.text)
      ) {
        if (seenInquiry) {
          foundPostInquiry = true;
        } else {
          foundPreInquiry = true;
        }
      }
    }
  }

  return foundPreInquiry && !foundPostInquiry;
}
