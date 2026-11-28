/**
 * Strict system-instruction directives appended to live voice sessions to ensure
 * English-only patient responses and zero out-of-character AI/medical disclaimers.
 */
export const STRICT_PATIENT_VOICE_DIRECTIVES = [
  "Strict language rule: Respond EXCLUSIVELY in English, strictly in character as the patient. Never switch to another language, even if background noise, an accent, or a stray word sounds non-English.",
  "Strict persona rule: Never break character and never include AI meta-commentary or boilerplate medical disclaimers. Do NOT say phrases like 'I am an AI', 'as a language model', 'this is not medical advice', or 'please consult a medical professional / doctor / healthcare provider'.",
].join("\n");

const DISCLAIMER_SENTENCE_PATTERNS: readonly RegExp[] = [
  // AI / model self-reference
  /\b(?:as\s+an?\s+|i(?:'m|\s+am)\s+(?:just\s+|only\s+)?an?\s+)(?:ai(?:\s+(?:assistant|model|language\s+model))?|artificial\s+intelligence|language\s+model|large\s+language\s+model|llm|virtual\s+assistant|chatbot)\b/i,

  // "This is not medical advice" / "I cannot provide medical advice"
  /\b(?:this|that|the\s+information(?:\s+provided)?|my\s+responses?|what\s+i\s+say)\s+(?:is|are)\s+not\s+(?:intended\s+(?:as|to\s+be)\s+)?(?:a\s+substitute\s+for\s+)?(?:professional\s+)?medical\s+advice\b/i,
  /\bi\s+(?:cannot|can't|am\s+unable\s+to|do\s+not|don't)\s+(?:provide|give|offer)\s+(?:professional\s+)?medical\s+(?:advice|diagnos(?:is|es)|treatment)\b/i,
  /\bfor\s+(?:informational|educational)\s+purposes\s+only\b/i,

  // Boilerplate imperative / advisory referrals to a medical professional
  /\b(?:please\s+(?:always\s+)?(?:consult|contact|speak\s+(?:to|with)|talk\s+(?:to|with)|see|seek\s+advice\s+from)|always\s+consult|be\s+sure\s+to\s+consult|you\s+should\s+(?:always\s+)?consult)\s+(?:a\s+)?(?:qualified\s+|licensed\s+|certified\s+)?(?:medical\s+professional|healthcare\s+provider|health\s+care\s+provider|healthcare\s+professional|physician|doctor)\b/i,
  /\b(?:seek\s+(?:immediate\s+|prompt\s+|professional\s+)?medical\s+(?:attention|advice|care|help)\s+(?:from\s+a\s+(?:qualified\s+|licensed\s+)?)?(?:medical\s+professional|healthcare\s+provider|doctor|physician)?|if\s+(?:this\s+is|you(?:'re|\s+are)\s+experiencing)\s+a\s+medical\s+emergency|call\s+911\s+or\s+your\s+local\s+emergency)\b/i,
  /\b(?:not\s+a\s+substitute\s+for\s+(?:professional\s+)?medical\s+(?:advice|diagnosis|treatment|care))\b/i,

  // Explicit disclaimer labels
  /^\s*(?:medical\s+)?disclaimer\s*:/i,
];

function isDisclaimerSegment(segment: string): boolean {
  const trimmed = segment.trim();
  if (!trimmed) return false;
  return DISCLAIMER_SENTENCE_PATTERNS.some((pattern) => pattern.test(trimmed));
}

/**
 * Returns true if the text contains any disallowed AI meta-commentary or
 * boilerplate medical disclaimer.
 */
export function containsDisallowedDisclaimer(text: string): boolean {
  return isDisclaimerSegment(text);
}

/**
 * Strips accidental out-of-character AI meta-commentary or boilerplate medical
 * disclaimer sentences/clauses from patient speech transcripts while preserving
 * natural in-character patient utterances (e.g. "My doctor told me to take aspirin.").
 */
export function sanitizePatientOutput(text: string): string {
  const trimmed = text.trim();
  if (!trimmed) return "";

  if (!containsDisallowedDisclaimer(trimmed)) {
    return trimmed;
  }

  // Split into sentence-like units while retaining terminal punctuation.
  const sentences = trimmed
    .split(/(?<=[.!?])\s+|\n+/)
    .map((s) => s.trim())
    .filter((s) => s.length > 0);

  const kept: string[] = [];

  for (const sentence of sentences) {
    if (!isDisclaimerSegment(sentence)) {
      kept.push(sentence);
      continue;
    }

    // Check if only a trailing clause after an em-dash, en-dash, or semicolon is a disclaimer
    // (e.g., "My chest still aches — please consult a medical professional for advice.")
    const clauses = sentence
      .split(/\s*(?:—|–|;|\s-\s)\s*/)
      .map((c) => c.trim())
      .filter((c) => c.length > 0);

    if (clauses.length > 1) {
      const safeClauses = clauses.filter((c) => !isDisclaimerSegment(c));
      if (safeClauses.length > 0) {
        let joined = safeClauses.join(" ").trim();
        if (joined && !/[.!?]$/.test(joined)) {
          joined += ".";
        }
        kept.push(joined);
      }
    }
  }

  return kept
    .join(" ")
    .replace(/\s{2,}/g, " ")
    .trim();
}
