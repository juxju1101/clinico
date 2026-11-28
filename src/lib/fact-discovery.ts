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
}

export interface DiscoveredFactMatch {
  factId: string;
  label: string;
  category: string;
  isCritical: boolean;
  evidenceQuote: string;
}

const PURE_GREETING_OR_FILLER_RE =
  /^(hi|hello|hey|good (morning|afternoon|evening)|hallo|guten (tag|morgen|abend)|thanks|thank you|danke|ok|okay|alright|sure|yes|no|yeah|nope|uh|um|hmm|mhm)[.!?\s]*$/i;

const CLINICAL_INQUIRY_CUE_RE =
  /\b(what|when|where|how|why|which|who|tell|describe|explain|walk me|any|have you|do you|did you|are you|were you|can you|could you|would you|feel|feeling|pain|ache|symptom|symptoms|history|med|medication|medications|pill|pills|allergy|allergies|fever|breath|breathing|shortness|chest|sleep|stress|work|family|smoking|smoke|alcohol|drink|onset|start|started|duration|long|radiat|worse|better|trigger|relief|nausea|vomit|dizzy|dizziness|sweat|sweating|schmerz|wann|seit|wie|wo|was|medikament|allergie|fieber|atem)\b/i;

const OPEN_HISTORY_PROMPT_RE =
  /\b(what brings you|brings you in|how can i help|what('?s| is) going on|tell me (more|about)|describe what|what symptoms|anything else|other symptoms|was führt sie|wie kann ich helfen)\b/i;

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
  "been",
  "were",
  "was",
  "are",
  "what",
  "when",
  "where",
  "which",
  "their",
  "there",
  "about",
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
  "denies",
  "history",
  "present",
  "symptoms",
  "symptom",
  "feels",
  "feeling",
  "started",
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
    "start",
    "started",
    "when",
    "long",
    "duration",
    "worse",
    "better",
    "radiat",
    "location",
    "where",
    "scale",
    "severity",
  ],
  red_flag: [
    "sweat",
    "sweating",
    "breath",
    "breathing",
    "shortness",
    "dizzy",
    "dizziness",
    "faint",
    "syncope",
    "fever",
    "chill",
    "blood",
    "bleed",
    "chest",
    "arm",
    "jaw",
    "nausea",
    "vomit",
    "numb",
    "weak",
    "vision",
    "weight",
  ],
  pmh: [
    "history",
    "medical",
    "condition",
    "diagnosed",
    "surgery",
    "hospital",
    "chronic",
    "previous",
    "past",
    "before",
  ],
  medications: [
    "med",
    "medicine",
    "medication",
    "medications",
    "pill",
    "pills",
    "drug",
    "prescription",
    "taking",
    "take",
    "dose",
    "inhaler",
    "ibuprofen",
    "aspirin",
  ],
  allergies: ["allergy", "allergies", "allergic", "reaction"],
  family_history: ["family", "mother", "father", "parent", "parents", "sibling", "brother", "sister"],
  social_history: [
    "smoke",
    "smoking",
    "cigarette",
    "alcohol",
    "drink",
    "drinking",
    "work",
    "job",
    "stress",
    "sleep",
    "diet",
    "exercise",
    "living",
    "home",
  ],
};

function isClinicianSpeaker(speaker: string): boolean {
  return speaker === "student" || speaker === "doctor";
}

function tokenizeMeaningful(text: string): string[] {
  const raw = text
    .toLowerCase()
    .replace(/[^a-z0-9äöüß\s]/gi, " ")
    .split(/\s+/)
    .filter((w) => w.length >= 4 && !STOPWORDS.has(w));
  return Array.from(new Set(raw));
}

function hasWordMatch(text: string, token: string): boolean {
  const escaped = token.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  return new RegExp(`\\b${escaped}`, "i").test(text);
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
 * 1. At least one substantive clinician inquiry preceded the patient's response
 *    (never on turn-0 greetings or unprompted background text).
 * 2. The clinician's inquiry is topically relevant to the fact (or is an open
 *    clinical history prompt) AND the patient's response matches meaningful
 *    fact tokens at word boundaries.
 */
export function extractDiscoveredFactsFromTranscript(
  transcript: DiscoveryTranscriptTurn[],
  unrevealedFacts: DiscoveryFactCandidate[]
): DiscoveredFactMatch[] {
  if (unrevealedFacts.length === 0 || transcript.length === 0) {
    return [];
  }

  // Pair each post-inquiry patient turn with its preceding substantive clinician inquiry
  const pairedExchanges: Array<{
    inquiryText: string;
    patientText: string;
  }> = [];
  let lastInquiryText: string | null = null;

  for (const turn of transcript) {
    if (isClinicianSpeaker(turn.speaker)) {
      if (isSubstantiveClinicianInquiry(turn.text)) {
        lastInquiryText = turn.text;
      }
      continue;
    }

    if (turn.speaker === "patient" && lastInquiryText !== null) {
      pairedExchanges.push({
        inquiryText: lastInquiryText,
        patientText: turn.text,
      });
    }
  }

  if (pairedExchanges.length === 0) {
    return [];
  }

  const newlyRevealed: DiscoveredFactMatch[] = [];

  for (const fact of unrevealedFacts) {
    const meaningfulTokens = tokenizeMeaningful(
      `${fact.label} ${fact.layDescription}`
    );
    if (meaningfulTokens.length === 0) continue;

    const categoryCues = CATEGORY_TOPIC_KEYWORDS[fact.category] ?? [];

    for (const exchange of pairedExchanges) {
      const patientMatched = meaningfulTokens.filter((tok) =>
        hasWordMatch(exchange.patientText, tok)
      );
      const patientThreshold = Math.min(2, meaningfulTokens.length);
      if (patientMatched.length < patientThreshold) {
        continue;
      }

      const inquiryRelevantToFact =
        OPEN_HISTORY_PROMPT_RE.test(exchange.inquiryText) ||
        meaningfulTokens.some((tok) => hasWordMatch(exchange.inquiryText, tok)) ||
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
