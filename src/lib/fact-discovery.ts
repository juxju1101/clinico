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
  /^(hi|hello|hey|good (morning|afternoon|evening)|hallo|guten (tag|morgen|abend)|thanks|thank you|danke|ok|okay|alright|sure|yes|no|yeah|nope|uh|um|hmm|mhm|i see|got it|(?:ok|okay|alright|sure)[,\s]+(?:got it|i see|thanks|thank you))[.!?\s]*$/i;

const PATIENT_CLARIFICATION_RE =
  /\b(what do you mean|what does that mean|sorry,?\s*what|could you (repeat|clarify|rephrase|explain)|say that again|didn't (quite )?(catch|hear|understand)|did not (quite )?(catch|hear|understand)|not sure what you mean|pardon\??|huh\??|wie bitte|was meinen sie)\b/i;

const OPEN_HISTORY_PROMPT_RE =
  /\b(what brings you|brings you in|how can i help|what('?s| is) going on|tell me (more|about|everything)|walk me through|what happened|what('?s| has) been happening|describe what|what symptoms|anything else|other symptoms|was führt sie|wie kann ich helfen)\b/i;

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

const EXPLICIT_NEGATION_RE =
  /\b(no|not|never|none|neither|nor|denies|deny|denied|negative|nothing|haven't had|haven't|hasn't|hadn't|don't|doesn't|didn't|won't|wouldn't|can't|cannot|without|free of|nope|nah)\b/i;

const FAMILY_HISTORY_INQUIRY_RE =
  /\b(family|father|dad|mother|mom|mum|parent|parents|sibling|siblings|brother|sister|grandparent|grandparents|runs in|hereditary|relatives?|genetic|know (?:anyone|someone)|anyone else|in your (?:house|home))\b/i;

const FAMILY_MEMBER_MENTION_RE =
  /\b(mother|mom|mum|father|dad|parent|parents|sibling|siblings|brother|sister|grandparent|grandparents|family)\b/i;

const PERSONAL_ONLY_HISTORY_INQUIRY_RE =
  /\b(?:have|did) you (?:ever )?(?:had|have|experienced?|suffered?)\b/i;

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
  "you",
  "your",
  "she",
  "her",
  "his",
  "him",
  "who",
  "how",
  "why",
  "can",
  "may",
  "not",
  "but",
  "out",
  "off",
  "all",
  "any",
  "now",
  "new",
  "old",
  "one",
  "two",
  "day",
  "way",
  "use",
  "get",
  "got",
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

const FAMILY_RELATION_TOKENS = new Set([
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
]);

function isClinicianSpeaker(speaker: string): boolean {
  return speaker === "student" || speaker === "doctor";
}

/**
 * Generic English inflection normalization (no clinical synonym dictionary).
 */
function normalizeToken(token: string): string {
  const lower = token.toLowerCase();
  if (lower.length >= 6 && lower.endsWith("ies")) {
    return `${lower.slice(0, -3)}y`;
  }
  if (lower.length >= 7 && lower.endsWith("ing")) {
    return lower.slice(0, -3);
  }
  if (lower.length >= 6 && lower.endsWith("ed")) {
    return lower.slice(0, -2);
  }
  if (lower.length >= 5 && lower.endsWith("s") && !lower.endsWith("ss")) {
    return lower.slice(0, -1);
  }
  return lower;
}

function tokenizeMeaningful(text: string): string[] {
  const raw = text
    .toLowerCase()
    .replace(/[_-]+/g, " ")
    .replace(/[^a-z0-9äöüß\s]/gi, " ")
    .split(/\s+/)
    .filter((w) => w.length >= 3 && !STOPWORDS.has(w))
    .map(normalizeToken);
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
    set.add(normalizeToken(w));
  }
  return set;
}

function hasWordMatch(text: string, token: string): boolean {
  const normToken = normalizeToken(token);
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
 * Returns true only when a clinician utterance represents a genuine inquiry
 * rather than a turn-0 greeting, acknowledgement, or short filler.
 */
export function isSubstantiveClinicianInquiry(text: string): boolean {
  const trimmed = text.trim();
  if (!trimmed) return false;
  if (PURE_GREETING_OR_FILLER_RE.test(trimmed)) return false;

  const words = trimmed.split(/\s+/).filter(Boolean);
  return words.length >= 2;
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

function getFallbackTokens(fact: DiscoveryFactCandidate) {
  const effectiveCategory = resolveEffectiveCategory(fact);
  const absent = isAbsentFact(fact);
  const topicText = (fact.topics ?? []).join(" ");
  const categoryWords = effectiveCategory.replace(/[_-]+/g, " ");
  const labelAndTopicTokens = tokenizeMeaningful(`${fact.label} ${topicText}`);
  const allTokens = tokenizeMeaningful(
    `${fact.label} ${fact.layDescription} ${topicText}`
  );
  const patientTokens = absent
    ? labelAndTopicTokens.length > 0
      ? labelAndTopicTokens
      : allTokens
    : allTokens;

  const inquiryTokens = Array.from(
    new Set([
      ...labelAndTopicTokens,
      ...tokenizeMeaningful(categoryWords),
    ])
  );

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

function isFallbackInquiryRelevant(
  fact: DiscoveryFactCandidate,
  inquiryText: string,
  patientText: string
): boolean {
  const {
    effectiveCategory,
    absent,
    patientTokens,
    inquiryTokens,
    primaryTopicTokens,
  } = getFallbackTokens(fact);
  const rawCatLower = fact.category.toLowerCase();

  if (
    effectiveCategory === "family_history" ||
    rawCatLower === "family_history"
  ) {
    if (FAMILY_HISTORY_INQUIRY_RE.test(inquiryText)) {
      return true;
    }
    if (
      !PERSONAL_ONLY_HISTORY_INQUIRY_RE.test(inquiryText) &&
      FAMILY_MEMBER_MENTION_RE.test(patientText)
    ) {
      const conditionTokens = primaryTopicTokens.filter(
        (tok) => !FAMILY_RELATION_TOKENS.has(tok)
      );
      const inquiryMatchedCondition =
        conditionTokens.some((tok) => hasWordMatch(inquiryText, tok)) ||
        inquiryTokens.some(
          (tok) =>
            !FAMILY_RELATION_TOKENS.has(tok) && hasWordMatch(inquiryText, tok)
        );
      const patientMatchedCondition = patientTokens.some(
        (tok) =>
          !FAMILY_RELATION_TOKENS.has(tok) && hasWordMatch(patientText, tok)
      );
      return inquiryMatchedCondition && patientMatchedCondition;
    }
    return false;
  }

  if (fact.awareness === "unknown_to_patient") {
    const specificTokens =
      primaryTopicTokens.length > 0 ? primaryTopicTokens : labelOrTopicTokens(fact);
    return specificTokens.some((tok) => hasWordMatch(inquiryText, tok));
  }

  const allowOpenPrompt =
    !absent &&
    rawCatLower !== "red_flag" &&
    OPEN_PROMPT_ALLOWED_CATEGORIES.has(effectiveCategory);

  return (
    (allowOpenPrompt && OPEN_HISTORY_PROMPT_RE.test(inquiryText)) ||
    inquiryTokens.some((tok) => hasWordMatch(inquiryText, tok))
  );
}

function labelOrTopicTokens(fact: DiscoveryFactCandidate): string[] {
  return tokenizeMeaningful(`${fact.label} ${(fact.topics ?? []).join(" ")}`);
}

/**
 * Offline/API-failure fallback using generic normalized substring/token matching
 * and clinician inquiry presence. Not used to gate or override LLM extractions.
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

    const { absent, patientTokens, primaryTopicTokens } =
      getFallbackTokens(fact);
    if (patientTokens.length === 0) continue;

    const normLabel = normalizeForQuoteMatch(fact.label);
    const normLay = normalizeForQuoteMatch(fact.layDescription);

    for (const exchange of pairedExchanges) {
      if (absent && !EXPLICIT_NEGATION_RE.test(exchange.patientText)) {
        continue;
      }

      if (
        !isFallbackInquiryRelevant(
          fact,
          exchange.inquiryText,
          exchange.patientText
        )
      ) {
        continue;
      }

      const normPatient = normalizeForQuoteMatch(exchange.patientText);
      const hasSubstringMatch =
        (normLabel.length >= 6 && normPatient.includes(normLabel)) ||
        (normLay.length >= 6 && normPatient.includes(normLay));

      const patientMatched = patientTokens.filter((tok) =>
        hasWordMatch(exchange.patientText, tok)
      );

      if (absent) {
        if (!hasSubstringMatch && patientMatched.length < 1) {
          const targetedTopicMatch = primaryTopicTokens.some((tok) =>
            hasWordMatch(exchange.inquiryText, tok)
          );
          if (!targetedTopicMatch) continue;

          const matchingAbsentFacts = unrevealedFacts.filter((other) => {
            if (other.onFile || !isAbsentFact(other)) return false;
            const otherTopics = getFallbackTokens(other).primaryTopicTokens;
            return otherTopics.some((tok) =>
              hasWordMatch(exchange.inquiryText, tok)
            );
          });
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
        if (!hasSubstringMatch && patientMatched.length < threshold) {
          continue;
        }
      } else {
        const patientThreshold = Math.min(2, patientTokens.length);
        if (!hasSubstringMatch && patientMatched.length < patientThreshold) {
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
