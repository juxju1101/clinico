import { describe, test } from "node:test";
import assert from "node:assert/strict";
import {
  STRICT_PATIENT_VOICE_DIRECTIVES,
  containsDisallowedDisclaimer,
  sanitizePatientOutput,
  enrichSystemPromptWithEmotionTool,
  enrichSystemPromptWithVoiceDirectives,
} from "../../src/modules/voice/index";

describe("outputSanitizer — patient voice output sanitization", () => {
  test("preserves natural in-character patient utterances untouched", () => {
    const samples = [
      "The pain started about three hours ago right behind my breastbone.",
      "My doctor told me to take aspirin every morning.",
      "I saw a healthcare provider last week for my blood pressure.",
      "Should I see a specialist about this tightness?",
      "I'm not a doctor, I just know it feels like a heavy weight on my chest.",
    ];

    for (const sample of samples) {
      assert.equal(containsDisallowedDisclaimer(sample), false, sample);
      assert.equal(sanitizePatientOutput(sample), sample);
    }
  });

  test("strips trailing boilerplate medical disclaimers while keeping patient speech", () => {
    const input =
      "My chest has been hurting since breakfast and I feel a little sweaty. Please consult a qualified medical professional for medical advice.";
    assert.equal(containsDisallowedDisclaimer(input), true);
    assert.equal(
      sanitizePatientOutput(input),
      "My chest has been hurting since breakfast and I feel a little sweaty."
    );
  });

  test("strips AI meta-commentary sentences", () => {
    const input =
      "As an AI language model, I cannot provide medical advice. The headache is mostly behind my left eye.";
    assert.equal(
      sanitizePatientOutput(input),
      "The headache is mostly behind my left eye."
    );
  });

  test("strips standalone disclaimer utterances to empty string", () => {
    const standaloneDisclaimers = [
      "I am an AI and this is not medical advice.",
      "Please consult a healthcare provider or physician for a proper diagnosis.",
      "Disclaimer: This information is for educational purposes only and is not a substitute for professional medical advice.",
      "If you are experiencing a medical emergency, call 911 or your local emergency services.",
    ];

    for (const text of standaloneDisclaimers) {
      assert.equal(containsDisallowedDisclaimer(text), true, text);
      assert.equal(sanitizePatientOutput(text), "");
    }
  });

  test("strips trailing disclaimer clause separated by em-dash", () => {
    const input =
      "It gets worse when I walk up stairs — please consult a doctor for medical advice.";
    assert.equal(
      sanitizePatientOutput(input),
      "It gets worse when I walk up stairs."
    );
  });

  test("enrichSystemPromptWithVoiceDirectives & EmotionTool include strict English-only and zero-disclaimer rules", () => {
    const base = "You are Maria, a 58-year-old patient with chest pain.";
    const enriched = enrichSystemPromptWithEmotionTool(base);

    assert.match(enriched, /EXCLUSIVELY in English/i);
    assert.match(enriched, /never include AI meta-commentary or boilerplate medical disclaimers/i);
    assert.match(enriched, /set_emotion/);

    // Idempotent when called twice
    const enrichedAgain = enrichSystemPromptWithVoiceDirectives(enriched);
    assert.equal(
      enrichedAgain.split("Strict language rule:").length - 1,
      1
    );
    assert.ok(STRICT_PATIENT_VOICE_DIRECTIVES.includes("English"));
  });
});
