import { describe, test } from "node:test";
import assert from "node:assert/strict";
import {
  extractDiscoveredFactsFromTranscript,
  hasSubstantiveClinicianInquiry,
  isQuoteFromPreInquiryOnly,
  isSubstantiveClinicianInquiry,
  type DiscoveryFactCandidate,
} from "../../src/lib/fact-discovery";

const SAMPLE_FACTS: DiscoveryFactCandidate[] = [
  {
    id: "f-chest-pressure",
    category: "hpi",
    label: "Substernal chest pressure radiating to left arm",
    layDescription:
      "Heavy squeezing pressure in the center of the chest spreading down the left arm",
    isCritical: true,
  },
  {
    id: "f-diaphoresis",
    category: "red_flag",
    label: "Diaphoresis and shortness of breath",
    layDescription: "Cold sweats and feeling short of breath while walking",
    isCritical: true,
  },
  {
    id: "f-ibuprofen",
    category: "medications",
    label: "Daily ibuprofen use",
    layDescription: "Takes ibuprofen tablets every morning for knee ache",
    isCritical: false,
  },
];

describe("In-session fact discovery tightening", () => {
  test("does not mark facts discovered on turn 0 greeting or pure greeting exchange", () => {
    const turn0Only = [
      {
        speaker: "patient",
        text: "Hello doctor, I have had heavy chest pressure and cold sweats since this morning.",
      },
    ];
    assert.equal(hasSubstantiveClinicianInquiry(turn0Only), false);
    assert.deepEqual(
      extractDiscoveredFactsFromTranscript(turn0Only, SAMPLE_FACTS),
      []
    );

    const greetingExchange = [
      { speaker: "student", text: "Hello!" },
      {
        speaker: "patient",
        text: "Hi doctor, thanks for seeing me. I have cold sweats and chest pressure.",
      },
    ];
    assert.equal(isSubstantiveClinicianInquiry("Hello!"), false);
    assert.equal(hasSubstantiveClinicianInquiry(greetingExchange), false);
    assert.deepEqual(
      extractDiscoveredFactsFromTranscript(greetingExchange, SAMPLE_FACTS),
      []
    );
  });

  test("does not falsely mark unasked facts as discovered on generic or unrelated turns", () => {
    const unrelatedTranscript = [
      { speaker: "student", text: "How was your drive to the clinic today?" },
      {
        speaker: "patient",
        text: "Traffic was fine, though I felt a bit warm and took off my coat while walking inside.",
      },
    ];

    const discovered = extractDiscoveredFactsFromTranscript(
      unrelatedTranscript,
      SAMPLE_FACTS
    );
    assert.deepEqual(discovered, []);
  });

  test("marks fact discovered only when clinician asks a relevant inquiry and patient confirms", () => {
    const clinicalTranscript = [
      { speaker: "student", text: "Hi, good morning." },
      { speaker: "patient", text: "Good morning doctor." },
      {
        speaker: "student",
        text: "What brings you in today? Are you having any chest pain or pressure?",
      },
      {
        speaker: "patient",
        text: "Yes, I have heavy squeezing pressure right in my chest going down my left arm.",
      },
      {
        speaker: "student",
        text: "Are you taking any medications right now?",
      },
      {
        speaker: "patient",
        text: "I take ibuprofen tablets every morning for my knee.",
      },
    ];

    const discovered = extractDiscoveredFactsFromTranscript(
      clinicalTranscript,
      SAMPLE_FACTS
    );
    assert.deepEqual(
      discovered.map((d) => d.factId),
      ["f-chest-pressure", "f-ibuprofen"]
    );
  });

  test("isQuoteFromPreInquiryOnly rejects quotes that only appeared before first inquiry", () => {
    const transcript = [
      {
        speaker: "patient",
        text: "I have had cold sweats since waking up.",
      },
      {
        speaker: "student",
        text: "Hello, how can I help you today?",
      },
      {
        speaker: "patient",
        text: "My chest feels tight.",
      },
    ];

    assert.equal(
      isQuoteFromPreInquiryOnly("cold sweats since waking up", transcript),
      true
    );
    assert.equal(
      isQuoteFromPreInquiryOnly("My chest feels tight", transcript),
      false
    );
  });
});
