export type TranscriptRejectionReason =
  | "empty"
  | "punctuation_only"
  | "noise_marker"
  | "filler_only"
  | "non_english_script"
  | "low_latin_ratio";

export interface TranscriptFilterResult {
  accepted: boolean;
  text: string;
  reason?: TranscriptRejectionReason;
}

/**
 * Bracketed, parenthesized, or angle-bracketed ASR non-speech markers
 * (e.g. "[noise]", "(cough)", "<inaudible>", "[music]", "♪").
 */
const NOISE_MARKER_RE =
  /(?:\[\s*(?:noise|background\s+noise|inaudible|unintelligible|music|singing|cough|coughing|throat\s+clearing|sneeze|sneezing|laugh|laughter|laughing|sigh|sighing|breath|breathing|silence|crosstalk|applause|static|beep|buzz|click|clicking|foreign|speaking\s+[a-z]+|blank_audio|blank\s+audio)\s*\]|\(\s*(?:noise|background\s+noise|inaudible|unintelligible|music|singing|cough|coughing|throat\s+clearing|sneeze|sneezing|laugh|laughter|laughing|sigh|sighing|breath|breathing|silence|crosstalk|applause|static|beep|buzz|click|clicking|foreign|speaking\s+[a-z]+)\s*\)|<\s*(?:noise|inaudible|music|cough|laughter|sigh|silence|unk|crosstalk)\s*>|[♪♫♬♩]+)/gi;

/**
 * Standalone hesitation / non-lexical filler tokens that should not commit
 * a false clinician turn when heard alone in background chatter.
 * Deliberately excludes valid short English clinical responses such as
 * "Yes", "No", "Okay", "OK", "Sure", "Right", "Yeah", "Pain?".
 */
const STANDALONE_FILLER_RE =
  /^(?:uh+|um+|er+|erm+|ah+|eh+|oh+|hm+|hmm+|mm+|mhm+|uh-huh|uh\s+huh|shh+|tsk|pff+|achoo|cough)$/i;

const ANY_LETTER_OR_DIGIT_RE = /[\p{L}\p{N}]/u;
const LETTER_RE = /\p{L}/gu;
const LATIN_LETTER_RE = /\p{Script=Latin}/gu;

const MIN_LATIN_LETTER_RATIO = 0.7;

/**
 * Filters raw student/clinician ASR transcripts before committing them to the
 * conversation history or UI.
 *
 * Rejects:
 * - empty / whitespace-only strings
 * - punctuation-only strings
 * - pure noise / non-speech markers (e.g. `[noise]`, `(cough)`, `<noise>`, `♪`)
 * - standalone hesitation/noise fillers (`uh`, `hmm`, etc.)
 * - non-Latin / non-English script fragments (CJK, Cyrillic, Arabic, Devanagari,
 *   Hangul, Thai, etc.) or mixed fragments where Latin letters fall below 70%
 *
 * Preserves:
 * - valid English clinical questions, contractions, numbers, medical terms,
 *   and short valid English answers ("Yes", "No", "Okay", "Pain?").
 */
export function filterUserTranscript(rawText: string): TranscriptFilterResult {
  const initial = rawText.replace(/\s+/g, " ").trim();
  if (!initial) {
    return { accepted: false, text: "", reason: "empty" };
  }

  const strippedNoise = initial
    .replace(NOISE_MARKER_RE, " ")
    .replace(/\s+/g, " ")
    .trim();

  if (!strippedNoise) {
    return { accepted: false, text: "", reason: "noise_marker" };
  }

  if (!ANY_LETTER_OR_DIGIT_RE.test(strippedNoise)) {
    return { accepted: false, text: "", reason: "punctuation_only" };
  }

  // Strip surrounding punctuation to test standalone filler tokens
  const coreWords = strippedNoise
    .replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{N}]+$/gu, "")
    .trim();

  if (coreWords && STANDALONE_FILLER_RE.test(coreWords)) {
    return { accepted: false, text: "", reason: "filler_only" };
  }

  const allLetters = strippedNoise.match(LETTER_RE) ?? [];
  if (allLetters.length > 0) {
    const latinLetters = strippedNoise.match(LATIN_LETTER_RE) ?? [];
    if (latinLetters.length === 0) {
      return { accepted: false, text: "", reason: "non_english_script" };
    }
    const latinRatio = latinLetters.length / allLetters.length;
    if (latinRatio < MIN_LATIN_LETTER_RATIO) {
      return { accepted: false, text: "", reason: "low_latin_ratio" };
    }
  }

  return {
    accepted: true,
    text: strippedNoise,
  };
}

/**
 * Convenience boolean predicate for `filterUserTranscript`.
 */
export function isValidEnglishUserTranscript(rawText: string): boolean {
  return filterUserTranscript(rawText).accepted;
}
