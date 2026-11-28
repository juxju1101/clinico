/* eslint-disable @typescript-eslint/no-explicit-any -- tests build arbitrary case JSON */
import { describe, test } from "node:test";
import assert from "node:assert/strict";
import { readdirSync } from "node:fs";
import { resolve } from "node:path";
import { buildConversationPrompt, GENERIC_OPEN_TOPICS, toSessionPayload, VOICE_EMOTIONS } from "../../src/modules/patient-agent";
import { validatePatientCase } from "../../src/modules/patient-case/validate";
import { baseCase } from "../helpers/case-factory";
import { withInterviewee } from "../helpers/mock-llm";
import { loadFixture } from "../helpers/fixtures";

const valid = (doc: any) => {
  const r = validatePatientCase(doc);
  assert.ok(r.ok, JSON.stringify(r.ok ? [] : r.issues));
  return r.patientCase;
};
const convert = (doc: any, personalityId?: string) => toSessionPayload(valid(doc), { personalityId });
const CONTRACT_KEYS = ["systemPrompt", "difficultyLevel", "patientMeta", "openTopics", "caseId"];
const META_KEYS = ["id", "name", "age", "sex", "department", "setting", "chiefComplaint", "voiceName", "avatarUrl", "baselineEmotion"];

describe("a normal patient", () => {
  const doc = loadFixture("chest-tightness-acs.json");
  const { payload, speaker } = convert(doc);

  test("the payload follows the contract exactly, with no extra fields", () => {
    for (const key of Object.keys(payload)) assert.ok(CONTRACT_KEYS.includes(key), `unexpected payload key ${key}`);
    for (const key of Object.keys(payload.patientMeta!)) assert.ok(META_KEYS.includes(key), `unexpected patientMeta key ${key}`);
  });

  test("systemPrompt is the conversation prompt; caseId and difficulty are the case's", () => {
    assert.equal(payload.systemPrompt, buildConversationPrompt(valid(doc)));
    assert.equal(payload.caseId, doc.metadata.id);
    assert.equal(payload.difficultyLevel, doc.difficulty);
  });

  test("patientMeta carries student-facing identity and setting", () => {
    assert.deepEqual(payload.patientMeta, {
      id: doc.metadata.id,
      name: "Frank Miller",
      age: 58,
      sex: "male",
      department: "ER",
      setting: doc.studentBrief.setting,
      chiefComplaint: doc.studentBrief.referralReason,
      baselineEmotion: "defensive",
    });
  });

  test("the patient is the speaker, with their voice description kept for B4.1", () => {
    assert.equal(speaker.isPatient, true);
    assert.equal(speaker.relationship, "self");
    assert.deepEqual(speaker.voice, doc.personalities[0].voice);
  });

  test("a specialist case names its specialty in the department", () => {
    assert.equal(convert(loadFixture("specialist-psychiatry-student-generated.json")).payload.patientMeta!.department, "specialist: psychiatry");
  });
});

describe("alternative personalities", () => {
  const doc = loadFixture("chest-tightness-acs.json");

  test("the chosen personality drives the prompt, emotion and voice", () => {
    const a = convert(doc, "frank-downplaying");
    const b = convert(doc, "frank-anxious-talkative");
    assert.notEqual(a.payload.systemPrompt, b.payload.systemPrompt);
    assert.equal(b.payload.systemPrompt, buildConversationPrompt(valid(doc), { personalityId: "frank-anxious-talkative" }));
    assert.equal(a.payload.patientMeta!.baselineEmotion, "defensive");
    assert.equal(b.payload.patientMeta!.baselineEmotion, "anxious");
    assert.deepEqual(b.speaker.voice, doc.personalities[1].voice);
    assert.equal(b.personalityId, "frank-anxious-talkative");
  });

  test("identity and case data do not change with the personality", () => {
    const a = convert(doc, "frank-downplaying").payload;
    const b = convert(doc, "frank-anxious-talkative").payload;
    assert.equal(a.caseId, b.caseId);
    assert.equal(a.patientMeta!.name, b.patientMeta!.name);
    assert.equal(a.difficultyLevel, b.difficultyLevel);
  });

  test("an unknown personality is refused", () => {
    assert.throws(() => convert(doc, "nobody"), /No personality with id "nobody"/);
  });
});

describe("caregiver interviews", () => {
  const result = convert(loadFixture("infant-caregiver-interview.json"));

  test("patientMeta names the patient but leaves out age and sex that would present the wrong person", () => {
    assert.equal(result.payload.patientMeta!.name, "Oskar Lind");
    assert.equal(result.payload.patientMeta!.age, undefined);
    assert.equal(result.payload.patientMeta!.sex, undefined);
    const fields = result.compatibility.map((n) => n.field);
    assert.ok(fields.includes("patientMeta.age") && fields.includes("patientMeta.sex"));
  });

  test("the speaker is the caregiver, with their emotion; the prompt is the caregiver's", () => {
    assert.deepEqual(result.speaker, { isPatient: false, relationship: "parent", name: "Mother", age: 33, emotionalBaseline: "anxious" });
    assert.equal(result.payload.patientMeta!.baselineEmotion, "anxious");
    assert.ok(result.payload.systemPrompt.startsWith("You are role-playing the parent of a patient"));
  });

  test("the missing caregiver sex and voice are reported, not guessed", () => {
    const note = result.compatibility.find((n) => n.field === "speaker.sex / speaker.voice");
    assert.ok(note && note.action === "omitted");
    assert.equal(result.speaker.sex, undefined);
    assert.equal(result.speaker.voice, undefined);
  });

  test("a caregiver's emotion is used even when the patient's differs", () => {
    const doc: any = baseCase();
    withInterviewee(doc, "guardian");
    doc.interviewee.behaviour.emotionalBaseline = "relieved";
    doc.personalities[0].behaviour.emotionalBaseline = "defensive";
    assert.equal(convert(doc).payload.patientMeta!.baselineEmotion, "relieved");
  });
});

describe("incompatible values are handled explicitly", () => {
  test("every VoiceEmotion in the contract is reachable, and exact matches pass through without a note", () => {
    for (const e of ["anxious", "defensive", "in_pain", "relieved"]) {
      const doc: any = baseCase();
      doc.personalities[0].behaviour.emotionalBaseline = e;
      const r = convert(doc);
      assert.equal(r.payload.patientMeta!.baselineEmotion, e);
      assert.ok(!r.compatibility.some((n) => n.field === "patientMeta.baselineEmotion"));
    }
    assert.deepEqual([...VOICE_EMOTIONS], ["calm", "anxious", "defensive", "in_pain", "relieved"]);
  });

  test("neutral is mapped to the contract's calm, with a note", () => {
    const r = convert(baseCase()); // persona-1 baseline is neutral
    assert.equal(r.payload.patientMeta!.baselineEmotion, "calm");
    assert.equal(r.compatibility.find((n) => n.field === "patientMeta.baselineEmotion")!.action, "mapped");
  });

  test("cooperative, confused and distressed have no equivalent: left out, with a note", () => {
    for (const e of ["cooperative", "confused", "distressed"]) {
      const doc: any = baseCase();
      doc.personalities[0].behaviour.emotionalBaseline = e;
      const r = convert(doc);
      assert.equal(r.payload.patientMeta!.baselineEmotion, undefined, e);
      const note = r.compatibility.find((n) => n.field === "patientMeta.baselineEmotion")!;
      assert.equal(note.action, "omitted");
      assert.equal(note.value, e);
    }
  });

  test("intersex and unspecified sex are left out, with a note about the avatar default", () => {
    for (const sex of ["intersex", "unspecified"]) {
      const doc: any = baseCase();
      doc.profile.sex = sex;
      const r = convert(doc);
      assert.equal(r.payload.patientMeta!.sex, undefined);
      const note = r.compatibility.find((n) => n.field === "patientMeta.sex")!;
      assert.equal(note.value, sex);
      assert.ok(note.reason.includes('defaults a missing sex to "F"'));
    }
  });

  test("female and male pass through unchanged", () => {
    const doc: any = baseCase();
    doc.profile.sex = "female";
    assert.equal(convert(doc).payload.patientMeta!.sex, "female");
  });

  test("voice and avatar selection are left for B4.1, with notes", () => {
    const r = convert(baseCase());
    assert.equal(r.payload.patientMeta!.voiceName, undefined);
    assert.equal(r.payload.patientMeta!.avatarUrl, undefined);
    assert.ok(r.compatibility.some((n) => n.field === "patientMeta.voiceName"));
  });
});

describe("hidden information is never in the payload", () => {
  for (const name of readdirSync(resolve(__dirname, "../fixtures/patient-case/valid")).filter((n) => n.endsWith(".json"))) {
    test(`${name}: no diagnosis, assessment, objectives, title or facts in metadata or topics`, () => {
      const doc = loadFixture(name);
      const { payload, speaker } = convert(doc);
      const visible = JSON.stringify({ ...payload, systemPrompt: undefined, speaker });
      const a = doc.medical.clinicalAssessment;
      const hidden = [
        a.expectedDiagnosis,
        a.correctNextStep.description,
        ...a.differentialDiagnoses,
        ...a.redFlags.map((r: any) => r.rationale),
        ...doc.learningObjectives.map((o: any) => o.description),
        doc.metadata.title,
        ...doc.medical.facts.flatMap((f: any) => [f.groundTruth.description, f.layPhrasing.answer, f.layPhrasing.unknownAnswer]),
      ].filter(Boolean);
      assert.deepEqual(hidden.filter((h: string) => visible.includes(h)), []);
      assert.ok(!payload.systemPrompt.includes(a.expectedDiagnosis), "the prompt carries no diagnosis either");
    });
  }

  test("open topics are generic and identical for every case", () => {
    const lists = readdirSync(resolve(__dirname, "../fixtures/patient-case/valid"))
      .filter((n) => n.endsWith(".json"))
      .map((n) => convert(loadFixture(n)).payload.openTopics);
    for (const list of lists) assert.deepEqual(list, [...GENERIC_OPEN_TOPICS]);
  });
});

describe("determinism", () => {
  test("the same case and personality always give the same result", () => {
    const doc = loadFixture("gp-childhood-asthma-teacher.json");
    assert.deepEqual(convert(doc), convert(structuredClone(doc)));
  });

  test("works on a frozen, loaded case", async () => {
    const { loadPatientCase } = await import("../../src/modules/patient-case/load");
    const loaded = loadPatientCase(loadFixture("er-minimal.json"));
    assert.ok(loaded.ok);
    assert.equal(toSessionPayload(loaded.patientCase).payload.patientMeta!.name, "Lena Hoffmann");
  });
});
