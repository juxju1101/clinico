import { describe, test } from "node:test";
import assert from "node:assert/strict";
import {
  buildConsultationExchanges,
  extractDiscoveredFactsFromTranscript,
  hasSubstantiveClinicianInquiry,
  isQuoteFromPreInquiryOnly,
  isQuoteVerifiedInExchange,
  isQuoteVerifiedInPostInquiryTurn,
  isSubstantiveClinicianInquiry,
  type DiscoveryFactCandidate,
} from "../../src/lib/fact-discovery";
import { evaluateWithHeuristicFallback } from "../../src/lib/session-evaluation";
import { deduplicateFacts } from "../../src/modules/patient-generation/normalize";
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

  test("generic conversational filler ('nothing like that', 'I am fine') after non-targeted prompts never unlocks absent or present findings", () => {
    const fillerTranscript = [
      { speaker: "student", text: "What brings you in today?" },
      { speaker: "patient", text: "I just feel fine overall, nothing like that really." },
      { speaker: "student", text: "Do you have any other symptoms?" },
      { speaker: "patient", text: "No, I feel fine, nothing like that really." },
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

  test("absent findings unlock on targeted single-topic inquiry OR explicit negation with anchor, without cascading", () => {
    const absentSingleTopic = [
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
      extractDiscoveredFactsFromTranscript(absentSingleTopic, SAMPLE_FACTS).map(
        (d) => d.factId
      ),
      ["f-no-surgery"]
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

    // Multi-absent anti-cascade check: generic "No, I feel fine" never unlocks 5 unrelated absent facts
    const manyAbsentFacts: DiscoveryFactCandidate[] = [
      {
        id: "abs-surgery",
        category: "surgical_history",
        label: "No prior surgeries",
        layDescription: "Never had surgery",
        isCritical: false,
        finding: "absent",
        topics: ["surgery"],
      },
      {
        id: "abs-allergy",
        category: "allergies",
        label: "No allergies",
        layDescription: "No known drug allergies",
        isCritical: false,
        finding: "absent",
        topics: ["allergies"],
      },
      {
        id: "abs-fever",
        category: "associated_symptom",
        label: "Denies fever",
        layDescription: "No fever",
        isCritical: false,
        finding: "absent",
        topics: ["fever"],
      },
      {
        id: "abs-cough",
        category: "associated_symptom",
        label: "Denies cough",
        layDescription: "No cough",
        isCritical: false,
        finding: "absent",
        topics: ["cough"],
      },
      {
        id: "abs-smoking",
        category: "social_history",
        label: "Denies smoking",
        layDescription: "Does not smoke",
        isCritical: false,
        finding: "absent",
        topics: ["smoking"],
      },
    ];
    const genericDenialTranscript = [
      { speaker: "student", text: "Do you have any other symptoms or issues?" },
      { speaker: "patient", text: "No, I feel fine." },
    ];
    assert.deepEqual(
      extractDiscoveredFactsFromTranscript(genericDenialTranscript, manyAbsentFacts),
      []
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
    const prevGemini = process.env.GEMINI_API_KEY;
    const prevOpenAi = process.env.OPENAI_API_KEY;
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
      if (prevGemini !== undefined) process.env.GEMINI_API_KEY = prevGemini;
      if (prevOpenAi !== undefined) process.env.OPENAI_API_KEY = prevOpenAi;
    }
  });

  test("4 HPI questions do not unlock 10/10 or leak family history via personal heart attack question", () => {
    const facts10: DiscoveryFactCandidate[] = [
      ...SAMPLE_FACTS.filter((f) => !f.onFile),
      {
        id: "fh-father-mi-at-56",
        category: "family_history",
        label: "Father myocardial infarction at age 56",
        layDescription: "My father had a heart attack when he was fifty-six",
        isCritical: true,
        finding: "present",
        topics: ["family_history", "heart_attack"],
      },
      {
        id: "f-unknown-trop",
        category: "pmh",
        label: "Troponin level 0.42 ng/mL",
        layDescription: "I do not know what my blood test number was",
        isCritical: false,
        finding: "present",
        awareness: "unknown_to_patient",
        topics: ["troponin", "blood_test"],
      },
      {
        id: "f-allergy-none",
        category: "allergies",
        label: "No known drug allergies",
        layDescription: "I do not have any allergies",
        isCritical: false,
        finding: "absent",
        topics: ["allergies"],
      },
      {
        id: "f-social-smoke",
        category: "social_history",
        label: "Smokes 10 cigarettes daily",
        layDescription: "I smoke half a pack a day",
        isCritical: false,
        finding: "present",
        topics: ["smoking", "cigarettes"],
      },
      {
        id: "f-onset-morning",
        category: "hpi",
        label: "Started suddenly this morning",
        layDescription: "It started suddenly around 7am this morning",
        isCritical: true,
        finding: "present",
        topics: ["onset"],
        tags: ["onset", "chest_pain"],
      },
    ];

    const fourHpiQuestions = [
      { speaker: "student", text: "What brings you in today?" },
      { speaker: "patient", text: "I have heavy squeezing chest pressure spreading down my left arm." },
      { speaker: "student", text: "When did this start?" },
      { speaker: "patient", text: "It started suddenly around 7am this morning." },
      { speaker: "student", text: "Have you ever had a heart attack?" },
      { speaker: "patient", text: "No, never myself, though my father had a heart attack at 56." },
      { speaker: "student", text: "Any other symptoms?" },
      { speaker: "patient", text: "No, I feel fine otherwise." },
    ];

    const discovered = extractDiscoveredFactsFromTranscript(fourHpiQuestions, facts10);
    const ids = discovered.map((d) => d.factId);
    assert.ok(!ids.includes("fh-father-mi-at-56"), "Personal heart attack question must NOT unlock family history");
    assert.ok(!ids.includes("f-unknown-trop"), "Unknown lab value must NOT unlock without asking about troponin");
    assert.ok(!ids.includes("f-no-surgery"), "Generic denial must NOT unlock surgical history");
    assert.ok(!ids.includes("f-allergy-none"), "Generic denial must NOT unlock allergies");
    assert.ok(ids.length <= 3, `Expected <= 3 facts unlocked by 4 HPI questions, got ${ids.length}: ${ids.join(", ")}`);

    // Heuristic post-session evaluation must align with extractDiscoveredFactsFromTranscript
    const evalResult = evaluateWithHeuristicFallback({
      transcript: fourHpiQuestions.map((t) => ({
        speaker: t.speaker === "student" ? "doctor" : "patient",
        text: t.text,
      })),
      facts: facts10.map((f) => ({
        id: f.id,
        category: "hpi" as const,
        label: f.label,
        detail: f.layDescription,
        isCritical: f.isCritical,
        points: 5,
        disclosure: { condition: "when_asked" as const, requiredKeywords: f.topics ?? [] },
        finding: f.finding,
        tags: f.tags ?? [f.category, ...(f.topics ?? [])],
      })),
    });
    assert.ok(
      evalResult.factCoverage.elicited.length <= 3,
      `Expected heuristic evaluation factCoverage <= 3, got ${evalResult.factCoverage.elicited.length}`
    );
  });

  test("indirect family/contact inquiry unlocks family_history when patient names a relative", () => {
    const asthmaFact: DiscoveryFactCandidate = {
      id: "fh-mother-asthma",
      category: "family_history",
      label: "Mother has asthma",
      layDescription: "My mum has asthma too",
      isCritical: false,
      finding: "present",
      topics: ["family_history", "asthma"],
    };

    const transcript = [
      { speaker: "student", text: "do you know someone with asthmas" },
      {
        speaker: "patient",
        text: "My mum has asthma too. She has an inhaler as well.",
      },
    ];

    const discovered = extractDiscoveredFactsFromTranscript(transcript, [
      asthmaFact,
    ]);
    assert.deepEqual(
      discovered.map((d) => d.factId),
      ["fh-mother-asthma"]
    );
  });

  test("valid ASR prompts, contractions, stems, ellipses, and sticky 1-turn clarification window do not yield 0/10", () => {
    // 1. Open prompts + 2-word ASR questions without '?'
    assert.equal(isSubstantiveClinicianInquiry("Tell me everything."), true);
    assert.equal(isSubstantiveClinicianInquiry("Walk me through what happened."), true);
    assert.equal(isSubstantiveClinicianInquiry("What's been happening?"), true);
    assert.equal(isSubstantiveClinicianInquiry("Any allergies"), true);
    assert.equal(isSubstantiveClinicianInquiry("Any meds"), true);
    assert.equal(isSubstantiveClinicianInquiry("Since when"), true);

    // 2. Contraction-aware and mid-quote ellipsis verification
    assert.equal(
      isQuoteVerifiedInExchange("I did not have any fever", "I didn't have any fever at all."),
      true
    );
    assert.equal(
      isQuoteVerifiedInExchange("I haven't had any surgeries", "I have not had any surgeries."),
      true
    );
    assert.equal(
      isQuoteVerifiedInExchange(
        "chest feels tight... down my left arm",
        "My chest feels tight and it spreads down my left arm."
      ),
      true
    );
    assert.equal(
      isQuoteVerifiedInExchange(
        "down my left arm... chest feels tight",
        "My chest feels tight and it spreads down my left arm."
      ),
      false
    );

    // 3. Stem/synonym normalization ("coughing" -> "cough", "sweating" -> "sweat")
    const stemFacts: DiscoveryFactCandidate[] = [
      {
        id: "f-cough",
        category: "associated_symptom",
        label: "Dry cough",
        layDescription: "Persistent dry cough for 5 days",
        isCritical: false,
        finding: "present",
        topics: ["cough"],
      },
      {
        id: "f-allergy-none",
        category: "allergies",
        label: "No allergies",
        layDescription: "Negative for allergies",
        isCritical: false,
        finding: "absent",
        topics: ["allergies"],
      },
    ];
    const stemTranscript = [
      { speaker: "student", text: "Tell me everything." },
      { speaker: "patient", text: "I have been coughing nonstop and my throat feels dry." },
      { speaker: "student", text: "Any allergies" },
      { speaker: "patient", text: "Negative, I haven't had any allergic reactions." },
    ];
    const stemDiscovered = extractDiscoveredFactsFromTranscript(stemTranscript, stemFacts);
    assert.deepEqual(
      stemDiscovered.map((d) => d.factId),
      ["f-cough", "f-allergy-none"]
    );

    // 4. Sticky 1-turn clarification window
    const clarificationTranscript = [
      { speaker: "student", text: "Are you taking any medications?" },
      { speaker: "patient", text: "What do you mean?" },
      { speaker: "student", text: "Daily pills." },
      { speaker: "patient", text: "Oh yes, I take ibuprofen tablets every morning for my knee." },
    ];
    const exchanges = buildConsultationExchanges(clarificationTranscript);
    assert.equal(exchanges.length, 1);
    assert.match(exchanges[0].inquiryText, /medications/i);
    assert.match(exchanges[0].inquiryText, /Daily pills/i);

    const clarifiedDiscovered = extractDiscoveredFactsFromTranscript(
      clarificationTranscript,
      SAMPLE_FACTS
    );
    assert.deepEqual(
      clarifiedDiscovered.map((d) => d.factId),
      ["f-ibuprofen"]
    );
  });

  test("semantic LLM extractions accept lay phrasing and paraphrases without keyword blocking while keeping unasked facts locked", async () => {
    const prevGemini = process.env.GEMINI_API_KEY;
    const prevOpenAi = process.env.OPENAI_API_KEY;
    const prevProvider = process.env.LLM_PROVIDER;
    const prevFetch = globalThis.fetch;

    delete process.env.GEMINI_API_KEY;
    delete process.env.LLM_PROVIDER;
    process.env.OPENAI_API_KEY = "test-openai-key";

    const semanticFacts: DiscoveryFactCandidate[] = [
      {
        id: "f-salbutamol",
        category: "medications",
        label: "Uses salbutamol rescue inhaler daily",
        layDescription: "Uses a blue reliever inhaler every day",
        isCritical: true,
        finding: "present",
      },
      {
        id: "f-nocturnal-cough",
        category: "symptom",
        label: "Nocturnal cough disturbing sleep",
        layDescription: "Wakes up coughing at night",
        isCritical: false,
        finding: "present",
      },
      {
        id: "f-fh-asthma",
        category: "family_history",
        label: "Maternal history of asthma",
        layDescription: "Mother has asthma",
        isCritical: false,
        finding: "present",
      },
      {
        id: "f-unasked-smoking",
        category: "social_history",
        label: "Non-smoker",
        layDescription: "Does not smoke",
        isCritical: false,
        finding: "absent",
      },
      {
        id: "f-already-revealed",
        category: "chief_complaint",
        label: "Shortness of breath",
        layDescription: "Difficulty breathing",
        isCritical: true,
        finding: "present",
      },
    ];

    let capturedUserPayload: Record<string, unknown> | null = null;

    globalThis.fetch = (async (_input: RequestInfo | URL, init?: RequestInit) => {
      const body = JSON.parse(String(init?.body ?? "{}")) as {
        messages?: Array<{ role: string; content: string }>;
      };
      const userMsg = body.messages?.find((m) => m.role === "user")?.content;
      if (userMsg) {
        capturedUserPayload = JSON.parse(userMsg) as Record<string, unknown>;
      }

      return new Response(
        JSON.stringify({
          choices: [
            {
              message: {
                content: JSON.stringify({
                  newlyRevealedFacts: [
                    {
                      factId: "f-salbutamol",
                      evidenceQuote: "blue puffer almost every day",
                      confidence: 0.91,
                    },
                    {
                      factId: "f-nocturnal-cough",
                      evidenceQuote: "wake up coughing",
                      confidence: 0.85,
                    },
                    {
                      factId: "f-fh-asthma",
                      evidenceQuote: "mum has asthma",
                      confidence: 0.65,
                    },
                    {
                      factId: "f-unasked-smoking",
                      evidenceQuote: "never smoked",
                      confidence: 0.95,
                    },
                  ],
                  isStuck: false,
                  hint: null,
                }),
              },
            },
          ],
        }),
        { status: 200, headers: { "Content-Type": "application/json" } }
      );
    }) as typeof fetch;

    try {
      const req = new Request("http://localhost/api/engine/extract-facts", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          facts: semanticFacts,
          revealedFactIds: ["f-already-revealed"],
          transcript: [
            {
              speaker: "patient",
              text: "Hello doctor, I have been feeling wheezy.",
            },
            {
              speaker: "student",
              text: "Do you use anything to help with your breathing?",
            },
            {
              speaker: "patient",
              text: "Yeah, I use my blue puffer almost every day now.",
            },
            {
              speaker: "student",
              text: "How have you been sleeping lately?",
            },
            {
              speaker: "patient",
              text: "Not great, I wake up coughing around 3am.",
            },
            {
              speaker: "student",
              text: "Does anyone close to you have breathing problems?",
            },
            {
              speaker: "patient",
              text: "My mum has asthma, she has had it for years.",
            },
          ],
        }),
      });

      const res = await extractFactsPost(req);
      assert.equal(res.status, 200);
      const data = (await res.json()) as {
        newlyRevealedFacts: Array<{ factId: string; evidenceQuote: string }>;
        allRevealedFactIds: string[];
      };

      // Only undiscovered facts (id, category, label) were sent to the LLM
      const sentFacts = (
        capturedUserPayload as { unrevealedFacts?: Array<Record<string, unknown>> } | null
      )?.unrevealedFacts;
      assert.ok(Array.isArray(sentFacts));
      assert.equal(
        sentFacts.some((f) => f.id === "f-already-revealed"),
        false
      );
      assert.deepEqual(Object.keys(sentFacts[0] ?? {}).sort(), [
        "category",
        "id",
        "label",
      ]);

      // Lay phrasing accepted without keyword blocking; hallucinated quote rejected; unasked fact stays locked
      assert.deepEqual(
        data.newlyRevealedFacts.map((f) => f.factId),
        ["f-salbutamol", "f-nocturnal-cough", "f-fh-asthma"]
      );
      assert.equal(
        data.allRevealedFactIds.includes("f-unasked-smoking"),
        false
      );
    } finally {
      globalThis.fetch = prevFetch;
      if (prevGemini !== undefined) process.env.GEMINI_API_KEY = prevGemini;
      if (prevOpenAi !== undefined) process.env.OPENAI_API_KEY = prevOpenAi;
      else delete process.env.OPENAI_API_KEY;
      if (prevProvider !== undefined) process.env.LLM_PROVIDER = prevProvider;
    }
  });

  test("POST /api/engine/extract-facts tries Gemini primary first and falls back to OpenAI on Gemini error", async () => {
    const prevGemini = process.env.GEMINI_API_KEY;
    const prevGeminiModel = process.env.GEMINI_MODEL;
    const prevOpenAi = process.env.OPENAI_API_KEY;
    const prevFetch = globalThis.fetch;

    process.env.GEMINI_API_KEY = "AIza-test-extract-key";
    delete process.env.GEMINI_MODEL;
    process.env.OPENAI_API_KEY = "sk-test-openai-fallback";

    const calledUrls: string[] = [];
    globalThis.fetch = (async (input: RequestInfo | URL) => {
      const url = String(input);
      calledUrls.push(url);
      if (url.includes("generativelanguage.googleapis.com")) {
        return new Response(
          JSON.stringify({ error: { message: "temporary overload" } }),
          { status: 503, headers: { "Content-Type": "application/json" } }
        );
      }
      return new Response(
        JSON.stringify({
          choices: [
            {
              message: {
                content: JSON.stringify({
                  newlyRevealedFacts: [
                    {
                      factId: "f-ibuprofen",
                      evidenceQuote: "ibuprofen tablets every morning",
                      confidence: 0.9,
                    },
                  ],
                  isStuck: false,
                  hint: null,
                }),
              },
            },
          ],
        }),
        { status: 200, headers: { "Content-Type": "application/json" } }
      );
    }) as typeof fetch;

    try {
      const req = new Request("http://localhost/api/engine/extract-facts", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          facts: SAMPLE_FACTS,
          revealedFactIds: [],
          transcript: [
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
      };
      assert.equal(calledUrls.length, 2);
      assert.ok(
        calledUrls[0].includes("/models/gemini-3.5-flash-lite:generateContent")
      );
      assert.ok(calledUrls[1].includes("api.openai.com/v1/chat/completions"));
      assert.deepEqual(
        data.newlyRevealedFacts.map((f) => f.factId),
        ["f-ibuprofen"]
      );
    } finally {
      globalThis.fetch = prevFetch;
      if (prevGemini !== undefined) process.env.GEMINI_API_KEY = prevGemini;
      else delete process.env.GEMINI_API_KEY;
      if (prevGeminiModel !== undefined) process.env.GEMINI_MODEL = prevGeminiModel;
      if (prevOpenAi !== undefined) process.env.OPENAI_API_KEY = prevOpenAi;
      else delete process.env.OPENAI_API_KEY;
    }
  });

  test("deduplicateFacts merges near-identical facts within the same category and rewires essentialFactIds, redFlags, and afterFactIds", () => {
    const rawFacts = [
      {
        id: "fact-chest-1",
        category: "symptom",
        topics: ["chest_pain"],
        groundTruth: {
          finding: "present",
          description: "Substernal chest tightness on exertion",
        },
        disclosure: { strategy: "when_asked", topics: ["chest_pain"] },
      },
      {
        id: "fact-chest-dup",
        category: "symptom",
        topics: ["exertional_tightness"],
        groundTruth: {
          finding: "present",
          description: "Substernal chest tightness during exertion",
        },
        disclosure: { strategy: "when_asked", topics: ["exertional_tightness"] },
      },
      {
        id: "fact-rad",
        category: "associated_symptom",
        topics: ["radiation"],
        groundTruth: {
          finding: "present",
          description: "Pain radiates to left arm",
        },
        disclosure: {
          strategy: "when_asked",
          afterFactIds: ["fact-chest-dup"],
        },
      },
      {
        id: "fact-neg-fever",
        category: "associated_symptom",
        topics: ["fever"],
        groundTruth: {
          finding: "absent",
          description: "Fever",
        },
        disclosure: { strategy: "when_asked" },
      },
      {
        id: "fact-pos-fever",
        category: "associated_symptom",
        topics: ["fever"],
        groundTruth: {
          finding: "present",
          description: "Fever",
        },
        disclosure: { strategy: "when_asked" },
      },
    ];

    const deduped = deduplicateFacts(rawFacts, {
      essentialFactIds: ["fact-chest-dup", "fact-rad"],
      redFlags: [
        { factId: "fact-chest-dup", rationale: "Exertional angina" },
        { factId: "fact-chest-1", rationale: "Duplicate rationale" },
      ],
    });

    assert.equal(deduped.removedCount, 1);
    assert.equal(deduped.facts.length, 4);
    assert.equal(deduped.idMap["fact-chest-dup"], "fact-chest-1");
    assert.deepEqual(deduped.facts[0].topics, ["chest_pain", "exertional_tightness"]);
    assert.deepEqual(deduped.essentialFactIds, ["fact-chest-1", "fact-rad"]);
    assert.deepEqual(deduped.redFlags, [
      { factId: "fact-chest-1", rationale: "Exertional angina" },
    ]);
    const radFact = deduped.facts.find((f) => f.id === "fact-rad");
    assert.deepEqual(radFact?.disclosure.afterFactIds, ["fact-chest-1"]);
  });
});
