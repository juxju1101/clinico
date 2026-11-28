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
  onFile?: boolean;
}

export interface DiscoveredFactMatch {
  factId: string;
  label: string;
  category: string;
  isCritical: boolean;
  evidenceQuote: string;
}

const PURE_GREETING_OR_FILLER_RE =
  /^(hi|hello|hey|good (morning|afternoon|evening)|hallo|guten (tag|morgen|abend)|thanks|thank you|danke|ok|okay|alright|sure|yes|no|yeah|nope|uh|um|hmm|mhm|i see|got it)[.!?\s]*$/i;

const CLINICAL_INQUIRY_CUE_RE =
  /\b(what|when|where|how|why|which|who|tell|describe|explain|walk me|any|have you|do you|did you|are you|were you|can you|could you|would you|feel|feeling|pain|ache|symptom|symptoms|history|med|medication|medications|pill|pills|allergy|allergies|fever|breath|breathing|shortness|chest|sleep|stress|work|family|smoking|smoke|alcohol|drink|onset|start|started|duration|long|radiate|radiating|radiation|worse|better|trigger|relief|nausea|vomit|vomiting|dizzy|dizziness|sweat|sweating|schmerz|wann|seit|wie|wo|was|medikament|allergie|fieber|atem)\b/i;

const OPEN_HISTORY_PROMPT_RE =
  /\b(what brings you|brings you in|how can i help|what('?s| is) going on|tell me (more|about)|describe what|what symptoms|anything else|other symptoms|was führt sie|wie kann ich helfen)\b/i;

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
  /\b(no|not|never|none|neither|nor|denies|deny|denied|nothing|haven't|hasn't|hadn't|don't|doesn't|didn't|won't|wouldn't|can't|cannot|without|free of|nope|nah)\b/i;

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
    "surgery",
    "surgical",
    "operation",
    "operations",
    "hospital",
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
    "father",
    "parent",
    "parents",
    "sibling",
    "siblings",
    "brother",
    "sister",
    "hereditary",
    "runs in",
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

function tokenizeMeaningful(text: string): string[] {
  const raw = text
    .toLowerCase()
    .replace(/[_-]+/g, " ")
    .replace(/[^a-z0-9äöüß\s]/gi, " ")
    .split(/\s+/)
    .filter((w) => w.length >= 4 && !STOPWORDS.has(w));
  return Array.from(new Set(raw));
}

function hasWordMatch(text: string, token: string): boolean {
  const escaped = token.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  return new RegExp(`\\b${escaped}\\b`, "i").test(text);
}

function isAbsentFact(fact: DiscoveryFactCandidate): boolean {
  if (fact.finding === "absent") return true;
  if (fact.finding === "present") return false;
  return /^\s*(?:no|denies|explicitly denies|without|absent|negative for)\b/i.test(
    fact.label
  );
}

function normalizeForQuoteMatch(text: string): string {
  return text
    .toLowerCase()
    .replace(/[“”"']/g, "")
    .replace(/[‘’]/g, "")
    .replace(/[.…]+$/g, "")
    .replace(/[^a-z0-9äöüß\s]/gi, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function hasPhraseAtWordBoundary(haystack: string, needle: string): boolean {
  if (!haystack || !needle) return false;
  const escaped = needle.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  return new RegExp(`(?:^|\\s)${escaped}(?:$|\\s)`, "i").test(haystack);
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

  return words.length >= 3 && CLINICAL_INQUIRY_CUE_RE.test(trimmed);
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
 * Extracts newly discovered facts from a transcript only when:
 * 1. At least one substantive clinician inquiry immediately preceded the patient's
 *    response (non-sticky across filler turns, never on turn-0 greetings).
 * 2. The clinician's inquiry is topically relevant to the fact (with open-ended
 *    prompts restricted strictly to chief_complaint/hpi non-absent findings).
 * 3. The patient's response matches meaningful clinical tokens at strict word
 *    boundaries (and for absent findings, contains explicit negation + a clinical
 *    anchor for that specific finding).
 */
export function extractDiscoveredFactsFromTranscript(
  transcript: DiscoveryTranscriptTurn[],
  unrevealedFacts: DiscoveryFactCandidate[]
): DiscoveredFactMatch[] {
  if (unrevealedFacts.length === 0 || transcript.length === 0) {
    return [];
  }

  // Pair each post-inquiry patient turn with its immediately preceding substantive clinician inquiry.
  // Non-substantive clinician filler turns clear lastInquiryText so old topics are non-sticky.
  const pairedExchanges: Array<{
    inquiryText: string;
    patientText: string;
  }> = [];
  let lastInquiryText: string | null = null;

  for (const turn of transcript) {
    if (isClinicianSpeaker(turn.speaker)) {
      lastInquiryText = isSubstantiveClinicianInquiry(turn.text)
        ? turn.text
        : null;
      continue;
    }

    if (turn.speaker === "patient" && lastInquiryText !== null) {
      if (!PURE_GREETING_OR_FILLER_RE.test(turn.text.trim())) {
        pairedExchanges.push({
          inquiryText: lastInquiryText,
          patientText: turn.text,
        });
      }
    }
  }

  if (pairedExchanges.length === 0) {
    return [];
  }

  const newlyRevealed: DiscoveredFactMatch[] = [];

  for (const fact of unrevealedFacts) {
    if (fact.onFile) continue;

    const absent = isAbsentFact(fact);
    const topicText = (fact.topics ?? []).join(" ");
    const labelAndTopicTokens = tokenizeMeaningful(`${fact.label} ${topicText}`);
    const allTokens = tokenizeMeaningful(
      `${fact.label} ${fact.layDescription} ${topicText}`
    );

    const anchorTokens = absent
      ? labelAndTopicTokens.length > 0
        ? labelAndTopicTokens
        : allTokens
      : allTokens;

    if (anchorTokens.length === 0) continue;

    const categoryCues = CATEGORY_TOPIC_KEYWORDS[fact.category] ?? [];
    const allowOpenPrompt =
      !absent && OPEN_PROMPT_ALLOWED_CATEGORIES.has(fact.category);

    for (const exchange of pairedExchanges) {
      if (absent && !EXPLICIT_NEGATION_RE.test(exchange.patientText)) {
        continue;
      }

      const patientMatched = anchorTokens.filter((tok) =>
        hasWordMatch(exchange.patientText, tok)
      );
      const patientThreshold = absent
        ? 1
        : Math.min(2, anchorTokens.length);
      if (patientMatched.length < patientThreshold) {
        continue;
      }

      const inquiryRelevantToFact =
        (allowOpenPrompt && OPEN_HISTORY_PROMPT_RE.test(exchange.inquiryText)) ||
        anchorTokens.some((tok) => hasWordMatch(exchange.inquiryText, tok)) ||
        categoryCues.some((cue) => hasWordMatch(exchange.inquiryText, cue));

      if (!inquiryRelevantToFact) {
        continue;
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
  const rawLower = quote
    .trim()
    .replace(/^[“"']+|[”"']+$/g, "")
    .replace(/[.…]+$/g, "")
    .trim()
    .toLowerCase();
  const cleanQuote = normalizeForQuoteMatch(quote);
  if (!cleanQuote) return false;

  let seenInquiry = false;

  for (const turn of transcript) {
    if (isClinicianSpeaker(turn.speaker)) {
      if (isSubstantiveClinicianInquiry(turn.text)) {
        seenInquiry = true;
      }
      continue;
    }

    if (turn.speaker === "patient" && seenInquiry) {
      const turnLower = turn.text.toLowerCase();
      const cleanTurn = normalizeForQuoteMatch(turn.text);
      if (cleanQuote.length < 3) {
        if (cleanTurn === cleanQuote) return true;
        continue;
      }
      if (rawLower.length >= 4 && turnLower.includes(rawLower)) {
        return true;
      }
      if (hasPhraseAtWordBoundary(cleanTurn, cleanQuote)) {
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
      if (normTurn.includes(normQuote)) {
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
