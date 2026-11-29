export type TranscriptRejectionReason =
  | "empty"
  | "punctuation_only"
  | "noise_marker"
  | "filler_only"
  | "non_english_script"
  | "low_latin_ratio"
  | "non_english_language"
  | "nonsense_gibberish";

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
const WORD_TOKEN_RE = /[\p{L}\p{N}]+(?:['’-][\p{L}\p{N}]+)*/gu;
const NON_ENGLISH_DIACRITIC_RE =
  /[äöüßàáâãåæçèéêëìíîïðñòóôõøùúûüýÿćčďđěğıİĺľłńňőœřśşšţťůűźżžąę¿¡]/i;
const HARD_FOREIGN_CHAR_RE = /[ß¿¡łŁğĞşŞıİąęźżńś]/;

const MIN_LATIN_LETTER_RATIO = 0.7;

/**
 * High-confidence English anchor words (no overlap with common German, Spanish,
 * French, Italian, Portuguese, Dutch, Polish, or Turkish stopwords).
 */
const ENGLISH_ANCHOR_WORDS = new Set<string>([
  "the", "is", "are", "was", "were", "do", "does", "did", "have", "has", "had",
  "can", "could", "would", "should", "will", "shall", "you", "your", "yours",
  "my", "mine", "our", "ours", "we", "they", "their", "them", "he", "she",
  "his", "her", "its", "what", "when", "where", "why", "how", "which", "who",
  "whom", "whose", "this", "that", "these", "those", "there", "here", "with",
  "from", "for", "about", "since", "before", "after", "during", "while",
  "until", "because", "although", "though", "please", "thank", "thanks",
  "sorry", "hello", "hi", "hey", "good", "morning", "afternoon", "evening",
  "night", "yes", "yeah", "yep", "nope", "okay", "ok", "sure", "right",
  "fine", "well", "pain", "hurt", "hurts", "hurting", "ache", "aching",
  "chest", "head", "headache", "stomach", "belly", "abdomen", "back", "neck",
  "throat", "ear", "eye", "leg", "arm", "shoulder", "knee", "foot", "hand",
  "finger", "fever", "cough", "coughing", "breath", "breathing", "short",
  "shortness", "dizzy", "dizziness", "nausea", "nauseous", "vomit",
  "vomiting", "diarrhea", "tired", "fatigue", "weak", "weakness", "sleep",
  "sleeping", "eat", "eating", "drink", "drinking", "feel", "feeling", "felt",
  "take", "taking", "took", "taken", "medicine", "medication", "medications",
  "pill", "pills", "drug", "drugs", "allergy", "allergies", "allergic",
  "doctor", "nurse", "hospital", "clinic", "emergency", "symptom",
  "symptoms", "problem", "issue", "history", "medical", "family", "smoke",
  "smoking", "alcohol", "rate", "scale", "start", "started", "begin",
  "began", "worse", "better", "same", "sharp", "dull", "tight", "tightness",
  "pressure", "burning", "radiating", "radiate", "spread", "spreading", "any",
  "some", "much", "many", "long", "often", "ever", "never", "always",
  "sometimes", "usually", "today", "yesterday", "ago", "days", "weeks",
  "months", "years", "hours", "minutes", "tell", "ask", "show", "check",
  "examine", "listen", "look", "need", "want", "help", "understand", "mean",
  "angina", "dyspnea", "syncope", "edema", "palpitations", "rate", "describe",
  "left", "right", "keep", "stop", "sit", "down", "signed",
  "go", "on", "continue", "and", "then", "everything", "anything", "something",
  "nothing", "else", "more", "me", "i", "med", "meds", "really", "actually",
  "clarify", "elaborate", "explain", "still",
]);

/**
 * Unambiguous non-English Latin-script words across German, Spanish, French,
 * Italian, Portuguese, Dutch, Polish, and Turkish. Carefully curated to avoid
 * colliding with English words or clinical terms.
 */
const STRONG_FOREIGN_WORDS = new Set<string>([
  // German
  "ich", "und", "der", "das", "ein", "eine", "einen", "einem", "einer",
  "ist", "sind", "waren", "haben", "habe", "wird", "werden", "nicht", "kein",
  "keine", "mit", "für", "auf", "aus", "bei", "nach", "zum", "zur",
  "wie", "wer", "wo", "wann", "warum", "weil", "aber", "oder", "wenn", "dann",
  "bitte", "danke", "hallo", "guten", "morgen", "abend", "tschüss", "schmerz",
  "schmerzen", "kopfschmerzen", "bauchschmerzen", "brustschmerzen", "fieber",
  "atmen", "husten", "übelkeit", "mich", "dich", "sich", "uns", "euch",
  "ihnen", "wir", "ihr", "mein", "meine", "dein", "deine", "sehr", "heute",
  "gestern", "seit", "schon", "noch", "kann", "können", "muss", "müssen",
  "soll", "wollen", "möchte", "möchten", "geht", "gehts", "weh", "nein",
  "jawohl", "dir", "mir", "schlecht", "deutsch", "englisch",
  // Spanish
  "hola", "gracias", "buenos", "días", "buenas", "tardes", "noches", "cómo",
  "estás", "está", "qué", "dónde", "cuándo", "porque", "pero", "también",
  "muy", "mucho", "mucha", "tengo", "tiene", "tienes", "tenemos", "dolor",
  "cabeza", "pecho", "fiebre", "náuseas", "mareos", "respiración",
  "desde", "hace", "algo", "nada", "todo", "toda", "todos", "bien", "usted",
  "nosotros", "ellos", "ellas", "esta", "este", "esto", "esos", "esas",
  "aquí", "allí", "ahora", "siempre", "nunca", "puedo", "puede", "puedes",
  "quiero", "necesito", "médico", "enfermo", "enferma", "siento", "duele",
  "eres", "somos", "están", "voy", "sobre", "entre", "hasta", "hacia",
  "según", "durante", "español",
  // French
  "bonjour", "bonsoir", "merci", "salut", "allez", "vous", "ça",
  "oui", "je", "tu", "elle", "nous", "ils", "elles", "suis", "êtes",
  "sommes", "sont", "avez", "avons", "ont", "avec", "dans", "sous",
  "mais", "donc", "très", "beaucoup", "peu", "moins", "où", "quand",
  "pourquoi", "quel", "quelle", "quels", "quelles", "douleur", "tête",
  "poitrine", "ventre", "fièvre", "toux", "nausées", "essoufflement",
  "depuis", "malade", "médecin", "docteur", "hôpital", "médicament",
  "médicaments", "aujourd'hui", "hier", "demain", "toujours", "jamais",
  "rien", "quelque", "tous", "toute", "toutes", "cette", "ces",
  "votre", "notre", "leur", "leurs", "quoi", "parce", "français",
  // Italian
  "ciao", "buongiorno", "buonasera", "grazie", "prego", "stai",
  "quando", "perché", "cosa", "sono", "sei", "siamo", "siete", "abbiamo",
  "avete", "hanno", "dolore", "testa", "petto", "pancia", "febbre", "tosse",
  "respiro", "medico", "dottore", "ospedale", "medicina", "farmaco",
  "farmaci", "molto", "poco", "bene", "oggi", "ieri", "domani", "sempre",
  "niente", "nulla", "tutto", "tutti", "questo", "questa", "questi",
  "queste", "quello", "quella", "mio", "mia", "miei", "tuo", "tua", "suo",
  "sua", "nostro", "vostro", "loro", "senza", "tra", "fra", "troppo",
  "anche", "però", "quindi", "allora", "italiano",
  // Portuguese
  "olá", "obrigado", "obrigada", "boa", "tarde", "noite", "estão", "você",
  "vocês", "eu", "ela", "nós", "eles", "elas", "tenho", "tem", "temos",
  "têm", "estou", "estamos", "cabeça", "peito", "barriga", "febre", "tosse",
  "náusea", "falta", "médica", "remédio", "muito", "muita", "pouco", "bem",
  "hoje", "ontem", "amanhã", "nunca", "tudo", "todas", "isso", "isto",
  "aquilo", "esse", "essa", "meu", "minha", "seu", "sua", "nosso", "nossa",
  "onde", "qual", "quais", "quem", "não", "português",
  // Dutch
  "bedankt", "dankjewel", "goedemorgen", "goedemiddag", "goedenavond", "hoe",
  "gaat", "mij", "jou", "wij", "jullie", "zij", "zijn",
  "heb", "hebt", "heeft", "hebben", "pijn", "hoofdpijn", "buikpijn",
  "borstpijn", "koorts", "hoest", "misselijk", "benauwd", "dokter",
  "medicijn", "medicijnen", "vandaag", "gisteren", "morgen", "altijd",
  "nooit", "niets", "alles", "deze", "mijn", "jouw", "onze", "hun", "niet",
  "geen", "maar", "omdat", "wanneer", "waar", "waarom", "veel",
  "weinig", "goed", "slecht", "alstublieft", "ook", "een", "nederlands",
  // Polish
  "cześć", "dzień", "dobry", "dziękuję", "proszę", "przepraszam", "się",
  "masz", "jest", "są", "mam", "mamy", "macie", "mają", "boli", "ból",
  "głowy", "brzucha", "klatki", "piersiowej", "gorączka", "kaszel",
  "nudności", "duszność", "lekarz", "szpital", "leki", "dzisiaj", "wczoraj",
  "jutro", "zawsze", "nigdy", "nic", "wszystko", "bardzo", "dużo", "mało",
  "dobrze", "źle", "tak", "nie", "ponieważ", "kiedy", "gdzie",
  "dlaczego", "kto", "czy", "mój", "moja", "moje", "twój", "twoja", "pani",
  "polsku",
  // Turkish
  "merhaba", "teşekkürler", "teşekkür", "ederim", "günaydın", "iyi",
  "akşamlar", "nasılsın", "nasılsınız", "iyiyim", "ağrı", "ağrısı", "baş",
  "göğüs", "karın", "ateş", "öksürük", "bulantı", "nefes", "darlığı",
  "hastane", "ilaç", "bugün", "dün", "yarın", "zaman", "hiçbir", "şey",
  "çok", "güzel", "kötü", "evet", "hayır", "çünkü", "neden",
  "niçin", "nerede", "nasıl", "benim", "senin", "sizin", "bizim",
  "yok", "değil", "lütfen", "türkçe",
]);

/**
 * Secondary foreign words that may occasionally collide with short English words
 * or names; counted only alongside other non-English signals.
 */
const WEAK_FOREIGN_WORDS = new Set<string>([
  "die", "war", "hat", "gut", "tag", "mal", "las", "los", "para", "pas",
  "sur", "pour", "qui", "que", "mon", "ma", "che", "sta", "dor", "por",
  "bom", "dia", "sim", "het", "ik", "wat", "wie", "wel", "dat", "met", "van",
  "jak", "co", "az", "ne", "var", "hai", "und", "est", "von", "il", "vos", "sem",
]);

/**
 * Unmistakable standalone non-English words without diacritics that should
 * still be rejected when spoken as a 1-word utterance, while avoiding false
 * rejections on ambiguous short 1-word ASR mishears (e.g. "hoe", "wie", "oui").
 */
const UNMISTAKABLE_SINGLE_FOREIGN_WORDS = new Set<string>([
  "danke", "nein", "hallo", "bitte", "jawohl",
  "hola", "gracias", "buenos", "buenas",
  "bonjour", "bonsoir", "merci", "salut",
  "ciao", "grazie", "prego", "buongiorno", "buonasera",
  "obrigado", "obrigada",
  "bedankt", "dankjewel", "goedemorgen", "goedemiddag", "goedenavond", "alstublieft",
  "przepraszam",
  "merhaba",
  "deutsch", "italiano", "nederlands", "polsku",
]);

const KNOWN_ZERO_VOWEL_CLINICAL_ABBREVS = new Set<string>([
  "dr", "drs", "mr", "mrs", "ms", "st", "rd", "nd", "th", "mg", "mcg", "ml",
  "kg", "lb", "lbs", "mmhg", "bpm", "hr", "hrs", "yr", "yrs", "wk", "wks",
  "mo", "mos", "pt", "pts", "bp", "rr", "ecg", "ekg", "cbc", "bmp", "cmp",
  "tsh", "hiv", "copd", "chf", "cad", "gerd", "dvt", "uti", "mri", "pcp",
  "gp", "rn", "md", "np", "pa", "rx", "hx", "dx", "tx", "sx", "fx", "pmh",
  "fh", "sh", "ros", "hpi", "cc", "er", "ed", "icu", "ent", "prn", "bid",
  "tid", "qid", "qd", "iv", "im", "sc", "po", "sl", "btw", "fyi", "nth",
  "hba1c", "spo2",
]);

const KEYBOARD_MASH_SUBSTRING_RE =
  /(?:qzx|zxc|xcv|bnm|asdf|sdfg|dfgh|fghj|ghjk|hjkl|qwer|werty|uiop|lkjh|kjhg|jhgf|hgfd|gfds|fdsa|mnbv|nbvc|bvcx|vcxz|zq|qz|jx|xj|vx|zx|qx|jq|qj|kx|xk)/i;

const REPEATED_CHAR_RUN_RE = /(.)\1{2,}/i;
const CONSECUTIVE_CONSONANTS_RE = /[bcdfghjklmnpqrstvwxz]{6,}/i;
const REPEATED_SYLLABLE_RE = /^([a-z]{2,3})\1{2,}$/i;
const REPEATED_BLAH_RE = /^(?:bla|blah){2,}$/i;
const VOWEL_RE = /[aeiouyàáâãäåæèéêëìíîïòóôõöøùúûüýÿ]/i;
const ALL_VOWEL_COUNT_RE = /[aeiouyàáâãäåæèéêëìíîïòóôõöøùúûüýÿ]/gi;

function isAllCapsAcronym(token: string): boolean {
  return /^[A-Z]{2,6}$/.test(token);
}

function isGibberishWord(rawToken: string): boolean {
  // Ignore pure numeric or numeric+unit tokens like "8/10", "10mg", "120"
  if (/\d/.test(rawToken)) {
    return false;
  }

  const lower = rawToken.toLowerCase().replace(/['’-]/g, "");
  if (lower.length === 0) return false;

  if (KNOWN_ZERO_VOWEL_CLINICAL_ABBREVS.has(lower)) {
    return false;
  }

  if (KEYBOARD_MASH_SUBSTRING_RE.test(lower)) {
    return true;
  }

  if (CONSECUTIVE_CONSONANTS_RE.test(lower)) {
    return true;
  }

  if (REPEATED_SYLLABLE_RE.test(lower) || REPEATED_BLAH_RE.test(lower)) {
    return true;
  }

  if (
    !isAllCapsAcronym(rawToken) &&
    lower.length >= 3 &&
    REPEATED_CHAR_RUN_RE.test(lower)
  ) {
    return true;
  }

  if (!isAllCapsAcronym(rawToken) && lower.length >= 3 && !VOWEL_RE.test(lower)) {
    return true;
  }

  return false;
}

function isNonsenseGibberish(text: string): boolean {
  const rawTokens = text.match(WORD_TOKEN_RE) ?? [];
  if (rawTokens.length === 0) return false;

  const alphaTokens = rawTokens.filter((t) => /\p{L}/u.test(t));
  if (alphaTokens.length === 0) return false;

  let gibberishCount = 0;
  let allAcronymsOrAbbrevs = true;

  for (const token of alphaTokens) {
    const lower = token.toLowerCase().replace(/['’-]/g, "");
    if (!isAllCapsAcronym(token) && !KNOWN_ZERO_VOWEL_CLINICAL_ABBREVS.has(lower)) {
      allAcronymsOrAbbrevs = false;
    }
    if (isGibberishWord(token)) {
      gibberishCount += 1;
    }
  }

  if (alphaTokens.length === 1 && gibberishCount === 1) {
    return true;
  }

  if (gibberishCount > 0 && gibberishCount / alphaTokens.length >= 0.5) {
    return true;
  }

  const totalLetters = (text.match(LETTER_RE) ?? []).length;
  if (!allAcronymsOrAbbrevs && totalLetters >= 6) {
    const vowelCount = (text.match(ALL_VOWEL_COUNT_RE) ?? []).length;
    if (vowelCount / totalLetters < 0.14) {
      return true;
    }
  }

  return false;
}

function isNonEnglishLatinLanguage(text: string): boolean {
  const rawTokens = text.match(WORD_TOKEN_RE) ?? [];
  const alphaTokens = rawTokens.filter((t) => /\p{L}/u.test(t));
  if (alphaTokens.length === 0) return false;

  let englishAnchorHits = 0;
  const uniqueStrongForeignWords = new Set<string>();
  let weakForeignHits = 0;
  let diacriticNonNameHits = 0;
  let hardForeignCharHits = 0;

  for (const token of alphaTokens) {
    const lower = token.toLowerCase();
    const isCapitalizedName =
      token.length >= 2 &&
      token[0] === token[0].toUpperCase() &&
      token[0] !== token[0].toLowerCase() &&
      token.slice(1) === token.slice(1).toLowerCase();

    if (ENGLISH_ANCHOR_WORDS.has(lower)) {
      englishAnchorHits += 1;
    }

    const isStrongForeign = STRONG_FOREIGN_WORDS.has(lower);
    const isWeakForeign = WEAK_FOREIGN_WORDS.has(lower);

    if (isStrongForeign) {
      uniqueStrongForeignWords.add(lower);
    } else if (isWeakForeign) {
      weakForeignHits += 1;
    }

    if (HARD_FOREIGN_CHAR_RE.test(token)) {
      hardForeignCharHits += 1;
    }

    if (
      NON_ENGLISH_DIACRITIC_RE.test(token) &&
      (isStrongForeign || isWeakForeign || !isCapitalizedName)
    ) {
      diacriticNonNameHits += 1;
    }
  }

  const uniqueStrongForeignHits = uniqueStrongForeignWords.size;

  if (alphaTokens.length === 1) {
    const singleToken = alphaTokens[0];
    const hasDiacritic =
      NON_ENGLISH_DIACRITIC_RE.test(singleToken) ||
      HARD_FOREIGN_CHAR_RE.test(singleToken);
    if (!hasDiacritic) {
      return UNMISTAKABLE_SINGLE_FOREIGN_WORDS.has(singleToken.toLowerCase());
    }
  }

  if (HARD_FOREIGN_CHAR_RE.test(text) && englishAnchorHits === 0) {
    return true;
  }

  if (
    uniqueStrongForeignHits >= 2 &&
    (englishAnchorHits === 0 || uniqueStrongForeignHits >= englishAnchorHits)
  ) {
    return true;
  }

  if (uniqueStrongForeignHits === 1 && englishAnchorHits === 0) {
    return true;
  }

  if (
    uniqueStrongForeignHits >= 1 &&
    weakForeignHits >= 1 &&
    englishAnchorHits <= 1
  ) {
    return true;
  }

  if (
    englishAnchorHits === 0 &&
    (weakForeignHits >= 2 ||
      diacriticNonNameHits >= 2 ||
      (hardForeignCharHits >= 1 &&
        uniqueStrongForeignHits + weakForeignHits >= 1))
  ) {
    return true;
  }

  return false;
}

/**
 * Filters raw student/clinician ASR transcripts and text inputs before
 * committing them to the conversation history or UI.
 *
 * Rejects:
 * - empty / whitespace-only strings
 * - punctuation-only strings
 * - pure noise / non-speech markers (e.g. `[noise]`, `(cough)`, `<noise>`, `♪`)
 * - standalone hesitation/noise fillers (`uh`, `hmm`, etc.)
 * - non-Latin / non-English script fragments (CJK, Cyrillic, Arabic, Devanagari,
 *   Hangul, Thai, etc.) or mixed fragments where Latin letters fall below 70%
 * - Latin-script non-English languages (German, Spanish, French, Italian,
 *   Portuguese, Dutch, Polish, Turkish)
 * - gibberish / keyboard-mash / nonsense inputs
 *
 * Preserves:
 * - valid English clinical questions, contractions, numbers, medical terms,
 *   European patient names inside English sentences, and short valid English
 *   answers ("Yes", "No", "Okay", "Pain?").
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

  if (isNonEnglishLatinLanguage(strippedNoise)) {
    return { accepted: false, text: "", reason: "non_english_language" };
  }

  if (isNonsenseGibberish(strippedNoise)) {
    return { accepted: false, text: "", reason: "nonsense_gibberish" };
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
