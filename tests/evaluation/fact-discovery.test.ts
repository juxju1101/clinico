import { describe, test } from "node:test";
import assert from "node:assert/strict";
import {
  extractDiscoveredFactsFromTranscript,
  hasSubstantiveClinicianInquiry,
  isQuoteFromPreInquiryOnly,
  isQuoteVerifiedInPostInquiryTurn,
  isSubstantiveClinicianInquiry,
  type DiscoveryFactCandidate,
} from "../../src/lib/fact-discovery";
import { POST as extractFactsPost } from "../../src/app/api/engine/extract-facts/route";

const SAMPLE_FACTS: DiscoveryFactCandidate[] = [
  {
    id: "f-chest-pressure",
    category: "hpi",
    label: "Substernal chest pressure radiating to left arm",
    layDescription:
      "Heavy squeezing pressure in the center of the chest spreading down the left arm",
    isCritical: true,
    finding: "present",
    topics: ["chest_pain", "radiation", "left_arm"],
  },
  {
    id: "f-diaphoresis",
    category: "red_flag",
    label: "Diaphoresis and shortness of breath",
    layDescription: "Cold sweats and feeling short of breath while walking",
    isCritical: true,
    finding: "present",
    topics: ["sweating", "shortness_of_breath"],
  },
  {
    id: "f-ibuprofen",
    category: "medications",
    label: "Daily ibuprofen use",
    layDescription: "Takes ibuprofen tablets every morning for knee ache",
    isCritical: false,
    finding: "present",
    topics: ["medications", "ibuprofen"],
  },
  {
    id: "f-family-cad",
    category: "family_history",
    label: "Father had myocardial infarction at age 52",
    layDescription: "My father had a heart attack when he was fifty-two",
    isCritical: false,
    finding: "present",
    topics: ["family_history", "heart_attack"],
  },
  {
    id: "f-no-surgery",
    category: "surgical_history",
    label: "No previous surgical operations",
    layDescription: "No operations, nothing like that",
    isCritical: false,
    finding: "absent",
    topics: ["surgery", "operations"],
  },
  {
    id: "f-no-fever",
    category: "hpi",
    label: "Explicitly denies fever or cough",
    layDescription: "No fever, no cough, nothing like a chest infection",
    isCritical: false,
    finding: "absent",
    topics: ["fever", "cough"],
  },
  {
    id: "f-onfile-allergy",
    category: "allergies",
    label: "Penicillin allergy",
    layDescription: "Allergic to penicillin",
    isCritical: true,
    onFile: true,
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

  test("generic conversational filler ('nothing like that', 'I am fine') never unlocks absent or present findings", () => {
    const fillerTranscript = [
      { speaker: "student", text: "What brings you in today?" },
      { speaker: "patient", text: "I just feel fine overall, nothing like that really." },
      { speaker: "student", text: "Have you had any past surgeries?" },
      { speaker: "patient", text: "Nothing like that, everything is okay really." },
    ];

    const discovered = extractDiscoveredFactsFromTranscript(
      fillerTranscript,
      SAMPLE_FACTS
    );
    assert.deepEqual(discovered, []);
  });

  test("open-ended prompt unlocks chief_complaint/hpi present findings ONLY, never medications/family_history/absent findings", () => {
    const openPromptTranscript = [
      { speaker: "student", text: "What brings you in today?" },
      {
        speaker: "patient",
        text: "I have heavy squeezing pressure in my chest going down my left arm. Also I take ibuprofen tablets every morning, my father had a heart attack at fifty-two, and I have no fever.",
      },
    ];

    const discovered = extractDiscoveredFactsFromTranscript(
      openPromptTranscript,
      SAMPLE_FACTS
    );
    assert.deepEqual(
      discovered.map((d) => d.factId),
      ["f-chest-pressure"]
    );
  });

  test("strict word-boundary matching prevents substring false positives", () => {
    const substringFacts: DiscoveryFactCandidate[] = [
      {
        id: "f-arm-pain",
        category: "hpi",
        label: "Arm pain",
        layDescription: "Pain in left arm",
        isCritical: true,
        finding: "present",
      },
    ];
    const transcript = [
      { speaker: "student", text: "What brings you in today?" },
      {
        speaker: "patient",
        text: "I sat in my freshly painted armchair this morning.",
      },
    ];

    assert.deepEqual(
      extractDiscoveredFactsFromTranscript(transcript, substringFacts),
      []
    );
  });

  test("non-sticky inquiry pairing clears previous inquiry across filler turns", () => {
    const transcript = [
      {
        speaker: "student",
        text: "Are you taking any medications right now?",
      },
      {
        speaker: "patient",
        text: "Wait, let me check my purse for a second.",
      },
      {
        speaker: "student",
        text: "Okay, got it.",
      },
      {
        speaker: "patient",
        text: "Actually I take ibuprofen tablets every morning for my knee.",
      },
    ];

    assert.deepEqual(
      extractDiscoveredFactsFromTranscript(transcript, SAMPLE_FACTS),
      []
    );
  });

  test("absent findings require explicit negation AND a clinical anchor matching that finding", () => {
    const absentNoAnchor = [
      {
        speaker: "student",
        text: "Have you ever had any surgeries or operations?",
      },
      {
        speaker: "patient",
        text: "No, never.",
      },
    ];
    assert.deepEqual(
      extractDiscoveredFactsFromTranscript(absentNoAnchor, SAMPLE_FACTS),
      []
    );

    const absentWithAnchor = [
      {
        speaker: "student",
        text: "Have you ever had any surgeries or operations?",
      },
      {
        speaker: "patient",
        text: "No, I have never had any operations or surgeries.",
      },
    ];
    assert.deepEqual(
      extractDiscoveredFactsFromTranscript(absentWithAnchor, SAMPLE_FACTS).map(
        (d) => d.factId
      ),
      ["f-no-surgery"]
    );
  });

  test("marks fact discovered only when clinician asks a relevant inquiry and patient confirms, excluding onFile facts", () => {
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
      {
        speaker: "student",
        text: "Do you have any allergies?",
      },
      {
        speaker: "patient",
        text: "Yes, I am allergic to penicillin.",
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

  test("isQuoteVerifiedInPostInquiryTurn rejects pre-inquiry AND hallucinated quotes, accepts genuine post-inquiry quotes", () => {
    const transcript = [
      {
        speaker: "patient",
        text: "I have had cold sweats since waking up.",
      },
      {
        speaker: "student",
        text: "What brings you in today?",
      },
      {
        speaker: "patient",
        text: "My chest feels tight, and it spreads down my left arm.",
      },
    ];

    // Pre-inquiry only -> rejected
    assert.equal(
      isQuoteVerifiedInPostInquiryTurn("cold sweats since waking up", transcript),
      false
    );
    // Hallucinated quote not in transcript -> rejected
    assert.equal(
      isQuoteVerifiedInPostInquiryTurn("I take lisinopril every day", transcript),
      false
    );
    // Genuine post-inquiry quote -> accepted
    assert.equal(
      isQuoteVerifiedInPostInquiryTurn(
        "My chest feels tight, and it spreads down my left arm",
        transcript
      ),
      true
    );
    // Punctuation-normalized post-inquiry quote -> accepted
    assert.equal(
      isQuoteVerifiedInPostInquiryTurn("my chest feels tight", transcript),
      true
    );
    // Mid-word substring match -> rejected ("pain" inside "painted")
    const paintedTranscript = [
      { speaker: "student", text: "What brings you in today?" },
      {
        speaker: "patient",
        text: "I freshly painted my porch chair yesterday.",
      },
    ];
    assert.equal(
      isQuoteVerifiedInPostInquiryTurn("pain", paintedTranscript),
      false
    );
  });

  test("POST /api/engine/extract-facts accepts fallback facts, skips turn-0 greetings, and avoids false positives", async () => {
    const prevDeepSeek = process.env.DEEPSEEK_API_KEY;
    const prevGemini = process.env.GEMINI_API_KEY;
    const prevOpenAi = process.env.OPENAI_API_KEY;
    delete process.env.DEEPSEEK_API_KEY;
    delete process.env.GEMINI_API_KEY;
    delete process.env.OPENAI_API_KEY;

    try {
      const req = new Request("http://localhost/api/engine/extract-facts", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          facts: SAMPLE_FACTS,
          revealedFactIds: [],
          transcript: [
            { speaker: "student", text: "What brings you in today?" },
            {
              speaker: "patient",
              text: "I just feel fine, nothing like that really.",
            },
            {
              speaker: "student",
              text: "Are you taking any medications right now?",
            },
            {
              speaker: "patient",
              text: "I take ibuprofen tablets every morning for my knee.",
            },
          ],
        }),
      });
      const res = await extractFactsPost(req);
      assert.equal(res.status, 200);
      const data = (await res.json()) as {
        newlyRevealedFacts: Array<{ factId: string }>;
        allRevealedFactIds: string[];
      };
      assert.deepEqual(
        data.newlyRevealedFacts.map((f) => f.factId),
        ["f-ibuprofen"]
      );
      assert.deepEqual(data.allRevealedFactIds, ["f-ibuprofen"]);
    } finally {
      if (prevDeepSeek !== undefined) process.env.DEEPSEEK_API_KEY = prevDeepSeek;
      if (prevGemini !== undefined) process.env.GEMINI_API_KEY = prevGemini;
      if (prevOpenAi !== undefined) process.env.OPENAI_API_KEY = prevOpenAi;
    }
  });
});
