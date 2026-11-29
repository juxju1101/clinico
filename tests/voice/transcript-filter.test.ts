import { describe, test } from "node:test";
import assert from "node:assert/strict";
import {
  filterUserTranscript,
  isValidEnglishUserTranscript,
} from "../../src/modules/voice/index";

describe("transcriptFilter — English-only & noise filtering", () => {
  test("rejects empty, whitespace-only, and punctuation-only transcripts", () => {
    for (const raw of ["", "   ", "\n\t", "...", "…", "?!.,—"]) {
      const res = filterUserTranscript(raw);
      assert.equal(res.accepted, false, `Expected reject for ${JSON.stringify(raw)}`);
      assert.equal(res.text, "");
    }
  });

  test("rejects pure noise and non-speech ASR markers", () => {
    const markers = [
      "[noise]",
      "(cough)",
      "<noise>",
      "[inaudible]",
      "[music]",
      "♪",
      "♫ ♪",
      "[background noise] (sigh)",
      "<crosstalk>",
    ];

    for (const raw of markers) {
      const res = filterUserTranscript(raw);
      assert.equal(res.accepted, false, `Expected reject for ${raw}`);
      assert.equal(res.reason, "noise_marker");
    }
  });

  test("rejects standalone hesitation/noise fillers", () => {
    for (const raw of ["uh", "umm", "hmm...", "hm", "ah!", "uhh"]) {
      const res = filterUserTranscript(raw);
      assert.equal(res.accepted, false, `Expected reject for ${raw}`);
      assert.equal(res.reason, "filler_only");
    }
  });

  test("rejects non-Latin / foreign-script fragments and low-Latin-ratio chatter", () => {
    const foreignFragments = [
      "こんにちは、お元気ですか",
      "你好，请问哪里不舒服",
      "Здравствуйте, как вы себя чувствуете",
      "مرحبا كيف حالك",
      "नमस्ते आप कैसे हैं",
      "안녕하세요",
      "สวัสดีครับ",
      "ok こんにちは世界",
    ];

    for (const raw of foreignFragments) {
      const res = filterUserTranscript(raw);
      assert.equal(res.accepted, false, `Expected reject for ${raw}`);
      assert.ok(
        res.reason === "non_english_script" || res.reason === "low_latin_ratio",
        `Unexpected reason ${res.reason} for ${raw}`
      );
    }
  });

  test("preserves valid English clinical questions, numbers, contractions, and short answers", () => {
    const validTurns = [
      "When did the chest pain start?",
      "Can you rate the pain from 1 to 10?",
      "Yes",
      "No",
      "Okay",
      "Pain?",
      "Don't you take lisinopril 10mg daily?",
      "8/10",
      "Does it radiate to your left arm or jaw?",
      "[noise] How long has the shortness of breath lasted?",
    ];

    for (const raw of validTurns) {
      const res = filterUserTranscript(raw);
      assert.equal(res.accepted, true, `Expected accept for ${raw}`);
      assert.equal(isValidEnglishUserTranscript(raw), true);
      assert.ok(res.text.length > 0);
    }

    // Inline noise marker should be stripped cleanly while preserving the English question
    const cleaned = filterUserTranscript(
      "[noise] How long has the shortness of breath lasted?"
    );
    assert.equal(
      cleaned.text,
      "How long has the shortness of breath lasted?"
    );
  });

  test("rejects Latin-script non-English languages (German, Spanish, French, Italian, Portuguese, Dutch, Polish, Turkish)", () => {
    const nonEnglishTurns = [
      "Hallo, wie geht es Ihnen heute?",
      "Ich habe starke Brustschmerzen.",
      "Danke",
      "Nein",
      "Hola, ¿cómo estás? Tengo dolor de pecho.",
      "Gracias",
      "Bonjour, avez-vous mal à la poitrine?",
      "Merci beaucoup",
      "Ciao, come stai? Hai febbre?",
      "Grazie mille",
      "Olá, você tem dor no peito?",
      "Obrigado",
      "Hallo, hoe gaat het met uw pijn?",
      "Ik heb hoofdpijn.",
      "Cześć, jak się masz? Czy boli pana głowa?",
      "Dziękuję",
      "Merhaba, nasılsınız? Göğüs ağrınız var mı?",
      "Teşekkürler",
    ];

    for (const raw of nonEnglishTurns) {
      const res = filterUserTranscript(raw);
      assert.equal(res.accepted, false, `Expected reject for ${raw}`);
      assert.equal(
        res.reason,
        "non_english_language",
        `Expected non_english_language for ${raw}, got ${res.reason}`
      );
    }
  });

  test("rejects gibberish, keyboard mash, and repeated nonsense syllables", () => {
    const gibberishInputs = [
      "asdfghjkl",
      "qwertyuiop",
      "zxcvbnm",
      "blablabla",
      "kjh dfg zxc",
      "grrrr",
      "bcfg hjk lmnpq",
      "hello asdfghjkl",
    ];

    for (const raw of gibberishInputs) {
      const res = filterUserTranscript(raw);
      assert.equal(res.accepted, false, `Expected reject for ${raw}`);
      assert.equal(
        res.reason,
        "nonsense_gibberish",
        `Expected nonsense_gibberish for ${raw}, got ${res.reason}`
      );
    }
  });

  test("preserves valid English clinical questions containing European names and medical terms", () => {
    const validClinicalTurns = [
      "Hello Mr. Müller, how are you feeling today?",
      "Hi José, when did your nausea start?",
      "Does Mrs. Kowalski have angina or dyspnea?",
      "Hello Mr. Weiß, where does it hurt?",
      "What is your blood pressure in mmHg?",
      "Have you had an ECG or CBC recently?",
      "Where?",
      "Sure",
      "Does it hurt in your left heel or right heel?",
      "Did your heel hurt when you bent it?",
      "Left heel?",
      "Keep it bent.",
      "I chose to stop.",
      "No comment.",
      "Ben, sit down.",
      "Signed out AMA?",
    ];

    for (const raw of validClinicalTurns) {
      const res = filterUserTranscript(raw);
      assert.equal(
        res.accepted,
        true,
        `Expected accept for ${raw}, got reason=${res.reason}`
      );
    }
  });

  test("preserves short English clinical follow-ups and avoids false non_english_language on 1-word ASR mishears", () => {
    const shortFollowUps = [
      "Tell me everything",
      "Why?",
      "How?",
      "When?",
      "Where?",
      "What?",
      "Go on",
      "Continue",
      "And then?",
      "Any allergies",
      "Any meds",
      "Since when",
    ];

    for (const raw of shortFollowUps) {
      const res = filterUserTranscript(raw);
      assert.equal(
        res.accepted,
        true,
        `Expected accept for short follow-up ${raw}, got reason=${res.reason}`
      );
    }

    const ambiguousSingleWords = ["Hoe", "Oui", "Wie", "Tu", "Der"];
    for (const raw of ambiguousSingleWords) {
      const res = filterUserTranscript(raw);
      assert.equal(
        res.accepted,
        true,
        `Expected ambiguous 1-word ASR mishear ${raw} not to falsely reject, got reason=${res.reason}`
      );
    }
  });
});
