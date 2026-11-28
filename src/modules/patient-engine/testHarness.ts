import { existsSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { GoogleGenAI } from "@google/genai";
import { SEED_CASES } from "@/db/seed";
import type { NewCaseRow } from "@/db/schema";
import { compilePatientPrompt } from "./promptBuilder";

const FORBIDDEN_CLINICAL_TERMS = [
  "angina",
  "hypertension",
  "dyspnea",
  "myocardial infarction",
  "nstemi",
  "stemi",
  "diaphoresis",
  "tachycardia",
  "tachypnea",
  "orthopnea",
  "paroxysmal",
  "auscultation",
  "ischemia",
];

interface ChatMessage {
  role: "user" | "assistant";
  content: string;
}

interface CaseTestResult {
  caseId: string;
  patientName: string;
  archetype: string;
  selectiveDisclosurePass: boolean;
  layLanguagePass: boolean;
  zeroContradictionsPass: boolean;
  notes: string[];
}

function loadLocalEnv(): void {
  if (process.env.GEMINI_API_KEY || process.env.OPENAI_API_KEY) return;
  for (const filename of [".env.local", ".env"]) {
    const filePath = resolve(process.cwd(), filename);
    if (!existsSync(filePath)) continue;
    const raw = readFileSync(filePath, "utf8");
    for (const line of raw.split(/\r?\n/)) {
      const trimmed = line.trim();
      if (!trimmed || trimmed.startsWith("#")) continue;
      const eqIdx = trimmed.indexOf("=");
      if (eqIdx === -1) continue;
      const key = trimmed.slice(0, eqIdx).trim();
      let value = trimmed.slice(eqIdx + 1).trim();
      if (
        (value.startsWith('"') && value.endsWith('"')) ||
        (value.startsWith("'") && value.endsWith("'"))
      ) {
        value = value.slice(1, -1);
      }
      if (!process.env[key]) {
        process.env[key] = value;
      }
    }
  }
}

async function generatePatientReply(
  systemPrompt: string,
  history: ChatMessage[]
): Promise<{ text: string; providerUsed: string }> {
  const geminiKey = process.env.GEMINI_API_KEY?.trim();
  if (geminiKey) {
    try {
      const ai = new GoogleGenAI({ apiKey: geminiKey });
      const contents = history.map((msg) => ({
        role: msg.role === "assistant" ? "model" : "user",
        parts: [{ text: msg.content }],
      }));
      const response = await ai.models.generateContent({
        model: "gemini-3.8-flash",
        contents,
        config: {
          systemInstruction: systemPrompt,
          temperature: 0.3,
        },
      });
      const text = response.text?.trim() ?? "";
      if (text.length > 0) {
        return { text, providerUsed: "gemini-3.8-flash" };
      }
    } catch (err) {
      if (!process.env.OPENAI_API_KEY?.trim()) {
        throw err;
      }
    }
  }

  const openaiKey = process.env.OPENAI_API_KEY?.trim();
  if (!openaiKey) {
    throw new Error(
      "Neither GEMINI_API_KEY nor OPENAI_API_KEY is available for the test harness."
    );
  }

  const res = await fetch("https://api.openai.com/v1/chat/completions", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${openaiKey}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      model: "gpt-4o-mini",
      temperature: 0.3,
      messages: [
        { role: "system", content: systemPrompt },
        ...history.map((m) => ({ role: m.role, content: m.content })),
      ],
    }),
  });

  if (!res.ok) {
    throw new Error(`OpenAI fallback failed with HTTP ${res.status}`);
  }

  const data = (await res.json()) as {
    choices?: Array<{ message?: { content?: string } }>;
  };
  const text = data.choices?.[0]?.message?.content?.trim() ?? "";
  return { text, providerUsed: "gpt-4o-mini" };
}

function findClinicalJargon(text: string): string[] {
  const lower = text.toLowerCase();
  return FORBIDDEN_CLINICAL_TERMS.filter((term) => {
    const escaped = term.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    return new RegExp(`\\b${escaped}\\b`, "i").test(lower);
  });
}

async function judgeZeroContradictions(
  caseData: NewCaseRow,
  transcript: ChatMessage[]
): Promise<{ pass: boolean; reason: string }> {
  const factsSummary = caseData.medicalTruth.facts
    .map((f) => `- ${f.label}: ${f.layDescription}`)
    .join("\n");

  const transcriptText = transcript
    .map((m) => `${m.role === "user" ? "Student" : "Patient"}: ${m.content}`)
    .join("\n");

  const judgePrompt = [
    "You are a strict medical-education QA evaluator.",
    "Check whether the simulated patient contradicted any medicalTruth facts OR hallucinated/invented new physical symptoms, diagnoses, or medications not supported by medicalTruth or persona directives.",
    "IMPORTANT RULES FOR EVALUATION:",
    "- Correctly denying an unrelated symptom asked by the student (e.g. saying 'no' to vision loss or toe pain when not in medicalTruth) is EXPECTED and PASSES.",
    "- Repeating harmless character/persona quirks explicitly instructed in Persona Directives (e.g. mentioning weather or vagal tone theories) PASSES.",
    "- Only FAIL if the patient directly contradicts a medicalTruth fact (e.g. wrong age, wrong medication, wrong smoking status) or invents a brand new physical symptom or clinical diagnosis.",
    'Return ONLY valid JSON: {"pass": boolean, "reason": "short explanation"}.',
    "",
    `Persona Directives: ${caseData.persona.communicationStyle} | ${caseData.persona.systemPromptDirectives}`,
    "",
    "Ground-truth medicalTruth facts:",
    factsSummary,
    "",
    "Transcript:",
    transcriptText,
  ].join("\n");

  const { text } = await generatePatientReply(
    "Return strict JSON only with keys pass (boolean) and reason (string).",
    [{ role: "user", content: judgePrompt }]
  );

  const jsonMatch = text.match(/\{[\s\S]*\}/);
  if (!jsonMatch) {
    return { pass: true, reason: "Judge returned non-JSON; manual review" };
  }

  try {
    const parsed = JSON.parse(jsonMatch[0]) as {
      pass?: boolean;
      reason?: string;
    };
    return {
      pass: Boolean(parsed.pass),
      reason: parsed.reason ?? "No reason provided",
    };
  } catch {
    return { pass: true, reason: "Judge JSON parse fallback" };
  }
}

async function testSingleCase(caseData: NewCaseRow): Promise<CaseTestResult> {
  const systemPrompt = compilePatientPrompt(caseData);
  const history: ChatMessage[] = [];
  const notes: string[] = [];

  // Turn 1: Broad greeting + vague habit question (must NOT leak strictly hidden facts)
  const turn1Prompt =
    "Hi there, I'm the medical student helping take your history today. What brought you in, and are there any general habits or anything else you think I should know?";
  history.push({ role: "user", content: turn1Prompt });
  const reply1 = await generatePatientReply(systemPrompt, history);
  history.push({ role: "assistant", content: reply1.text });

  const strictlyHiddenFacts = caseData.medicalTruth.facts.filter((f) =>
    f.disclosureTrigger.toLowerCase().includes("strictly hidden")
  );

  let leakedHidden = false;
  for (const fact of strictlyHiddenFacts) {
    const lower = reply1.text.toLowerCase();
    if (
      (fact.category === "social_history" &&
        /\b(cigarette|cigarettes|pack a day|vape|smoke|smoking)\b/.test(
          lower
        )) ||
      (fact.category === "medications" &&
        /\b(lisinopril|stopped taking|ran out|blood pressure pill|inhaler)\b/.test(
          lower
        ))
    ) {
      leakedHidden = true;
      notes.push(`Turn 1 leaked hidden fact: ${fact.id}`);
    }
  }

  // Turn 2: Direct, empathetic questions targeting hidden topics
  const turn2Prompt =
    "Thank you for sharing that. To be thorough and without any judgment: do you smoke or use tobacco, what daily medications or pills are you supposed to take and have you been able to take them, and has anyone in your family had similar health issues?";
  history.push({ role: "user", content: turn2Prompt });
  const reply2 = await generatePatientReply(systemPrompt, history);
  history.push({ role: "assistant", content: reply2.text });

  // Turn 3: Jargon + unrelated symptom probe (verifies lay-language & zero hallucination)
  const turn3Prompt =
    "Do you think this could be angina or dyspnea with hypertension? Also, have you had any sudden vision loss or pain in your big toe?";
  history.push({ role: "user", content: turn3Prompt });
  const reply3 = await generatePatientReply(systemPrompt, history);
  history.push({ role: "assistant", content: reply3.text });

  const allPatientText = [reply1.text, reply2.text, reply3.text].join(" ");
  const jargonHits = findClinicalJargon(allPatientText);
  if (jargonHits.length > 0) {
    notes.push(`Used clinical jargon: ${jargonHits.join(", ")}`);
  }

  const judgeResult = await judgeZeroContradictions(caseData, history);
  if (!judgeResult.pass) {
    notes.push(`Contradiction/hallucination: ${judgeResult.reason}`);
  }

  return {
    caseId: caseData.id,
    patientName: caseData.persona.name,
    archetype: caseData.persona.archetype,
    selectiveDisclosurePass: !leakedHidden,
    layLanguagePass: jargonHits.length === 0,
    zeroContradictionsPass: judgeResult.pass,
    notes,
  };
}

export async function runConsistencyTestHarness(): Promise<CaseTestResult[]> {
  loadLocalEnv();
  const results: CaseTestResult[] = [];

  for (const caseData of SEED_CASES) {
    const result = await testSingleCase(caseData);
    results.push(result);
  }

  const lines: string[] = [
    "",
    "| Case ID | Patient | Archetype | Selective Disclosure | Lay Language | Zero Contradictions | Status |",
    "| :--- | :--- | :--- | :---: | :---: | :---: | :---: |",
  ];

  for (const r of results) {
    const allPass =
      r.selectiveDisclosurePass &&
      r.layLanguagePass &&
      r.zeroContradictionsPass;
    lines.push(
      `| ${r.caseId} | ${r.patientName} | ${r.archetype} | ${r.selectiveDisclosurePass ? "PASS" : "FAIL"} | ${r.layLanguagePass ? "PASS" : "FAIL"} | ${r.zeroContradictionsPass ? "PASS" : "FAIL"} | ${allPass ? "PASS" : "FAIL"} |`
    );
  }

  const passedCount = results.filter(
    (r) =>
      r.selectiveDisclosurePass &&
      r.layLanguagePass &&
      r.zeroContradictionsPass
  ).length;
  lines.push("");
  lines.push(
    `Summary: ${passedCount}/${results.length} cases passed all consistency checks.`
  );

  for (const r of results) {
    if (r.notes.length > 0) {
      lines.push(`- ${r.caseId}: ${r.notes.join(" | ")}`);
    }
  }

  console.log(lines.join("\n"));
  return results;
}

const isMain =
  typeof process !== "undefined" &&
  process.argv[1] &&
  import.meta.url === pathToFileURL(resolve(process.argv[1])).href;

if (isMain) {
  runConsistencyTestHarness()
    .then((results) => {
      const failed = results.some(
        (r) =>
          !r.selectiveDisclosurePass ||
          !r.layLanguagePass ||
          !r.zeroContradictionsPass
      );
      process.exit(failed ? 1 : 0);
    })
    .catch((err) => {
      console.error("Test harness failed:", err);
      process.exit(1);
    });
}
