/* eslint-disable @typescript-eslint/no-explicit-any -- tests build arbitrary case JSON */
import { describe, test } from "node:test";
import assert from "node:assert/strict";
import { readdirSync } from "node:fs";
import { resolve } from "node:path";
import {
  buildConversationPrompt,
  EMOTION_TO_VOICE,
  GENERIC_OPEN_TOPICS,
  toSessionPayload,
} from "../../src/modules/patient-agent";
import { VOICE_EMOTIONS } from "../../src/modules/voice/types";
import type { ClinicalPatientPayload, ClinicalSpeakerMeta } from "../../src/modules/session/types";
import { EMOTIONS } from "../../src/modules/patient-case/types";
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

const PATIENT_META_KEYS = ["id", "name", "age", "sex", "department", "setting", "chiefComplaint", "voiceName", "avatarUrl", "baselineEmotion"];
const SPEAKER_KEYS = ["relationship", "name", "age", "sex", "baselineEmotion", "emotionalBaseline", "voiceProfile", "voiceName", "avatarUrl"];

describe("an adult self-interview", () => {
  const doc = loadFixture("chest-tightness-acs.json");
  const { payload } = convert(doc);

  test("the payload is the session contract, including its speakerMeta", () => {
    for (const key of Object.keys(payload)) assert.ok([...CONTRACT_KEYS, "speakerMeta"].includes(key), `unexpected payload key ${key}`);
    for (const key of Object.keys(payload.patientMeta!)) assert.ok(PATIENT_META_KEYS.includes(key), `unexpected patientMeta key ${key}`);
    for (const key of Object.keys(payload.speakerMeta)) assert.ok(SPEAKER_KEYS.includes(key), `unexpected speakerMeta key ${key}`);
    const contract: ClinicalPatientPayload = payload; // assignable to the session module's own type
    const speaker: ClinicalSpeakerMeta | undefined = contract.speakerMeta;
    assert.ok(contract.systemPrompt);
    assert.equal(speaker?.voiceName, "Charon");
  });

  test("systemPrompt is the conversation prompt; caseId and difficulty are the case's", () => {
    assert.equal(payload.systemPrompt, buildConversationPrompt(valid(doc), { voiceSession: true }));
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
      voiceName: "Charon",
    });
  });

  test("the speaker is the patient, with the active personality's voice", () => {
    assert.deepEqual(payload.speakerMeta, {
      relationship: "self",
      name: "Frank Miller",
      age: 58,
      sex: "male",
      baselineEmotion: "defensive",
      emotionalBaseline: "defensive",
      voiceProfile: doc.personalities[0].voice,
      voiceName: "Charon",
    });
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
    assert.equal(b.payload.systemPrompt, buildConversationPrompt(valid(doc), { personalityId: "frank-anxious-talkative", voiceSession: true }));
    assert.equal(a.payload.patientMeta!.baselineEmotion, "defensive");
    assert.equal(b.payload.patientMeta!.baselineEmotion, "anxious");
    assert.deepEqual(b.payload.speakerMeta.voiceProfile, doc.personalities[1].voice);
    assert.equal(b.personalityId, "frank-anxious-talkative");
  });

  test("identity and case data do not change with the personality", () => {
    const a = convert(doc, "frank-downplaying").payload;
    const b = convert(doc, "frank-anxious-talkative").payload;
    assert.equal(a.caseId, b.caseId);
    assert.deepEqual([a.patientMeta!.name, a.patientMeta!.age, a.patientMeta!.sex], [b.patientMeta!.name, b.patientMeta!.age, b.patientMeta!.sex]);
    assert.equal(a.difficultyLevel, b.difficultyLevel);
  });

  test("an unknown personality is refused", () => {
    assert.throws(() => convert(doc, "nobody"), /No personality with id "nobody"/);
  });
});

describe("caregiver interviews: patient and speaker stay separate", () => {
  test("infant: patientMeta is the infant, speakerMeta is the mother", () => {
    const doc = loadFixture("infant-caregiver-interview.json");
    const { payload, compatibility } = convert(doc);
    assert.equal(payload.patientMeta!.name, "Oskar Lind");
    assert.equal(payload.patientMeta!.age, 1);
    assert.equal(payload.patientMeta!.sex, "male");
    assert.deepEqual(payload.speakerMeta, {
      relationship: "parent",
      name: "Mother",
      age: 33,
      sex: "female",
      baselineEmotion: "anxious",
      emotionalBaseline: "anxious",
      voiceProfile: doc.interviewee.voice,
      voiceName: "Aoede",
      avatarUrl: "/avatars/brunette.glb",
    });
    assert.equal(payload.patientMeta!.baselineEmotion, "anxious", "the session's initial emotion is the speaker's");
    assert.ok(payload.systemPrompt.startsWith("You are role-playing the parent of a patient"));
    // The session hook reads speakerMeta (feat/voice-avatar-v2), so no integration note remains.
    assert.ok(!compatibility.some((n) => n.action === "needs_integration"));
  });

  test("child: the caregiver's voice is used, never the patient's personality voice", () => {
    const doc: any = baseCase();
    doc.profile.age = 6;
    doc.profile.sex = "male";
    for (const p of doc.personalities) p.voice.profile.ageImpression = "child";
    withInterviewee(doc, "guardian");
    doc.interviewee.sex = "male";
    const { payload } = convert(doc);
    assert.deepEqual([payload.patientMeta!.age, payload.patientMeta!.sex], [6, "male"]);
    assert.deepEqual([payload.speakerMeta.relationship, payload.speakerMeta.age, payload.speakerMeta.sex], ["guardian", 31, "male"]);
    assert.deepEqual(payload.speakerMeta.voiceProfile, doc.interviewee.voice);
    assert.notEqual(payload.speakerMeta.voiceProfile.profile.ageImpression, "child");
  });

  test("a caregiver's emotion is used even when the patient's differs, and the original is kept", () => {
    const doc: any = baseCase();
    withInterviewee(doc, "guardian");
    doc.interviewee.behaviour.emotionalBaseline = "distressed";
    doc.personalities[0].behaviour.emotionalBaseline = "defensive";
    const { payload } = convert(doc);
    assert.equal(payload.patientMeta!.baselineEmotion, "anxious");
    assert.equal(payload.speakerMeta.baselineEmotion, "anxious");
    assert.equal(payload.speakerMeta.emotionalBaseline, "distressed");
  });

  test("a caregiver without age, sex or voice is refused, never guessed", () => {
    const doc: any = valid(loadFixture("infant-caregiver-interview.json"));
    const broken = structuredClone(doc);
    delete broken.interviewee.voice;
    assert.throws(() => toSessionPayload(broken), /needs age, sex and voice/);
  });
});

describe("emotion compatibility", () => {
  test("every case emotion has an explicit mapping to a real VoiceEmotion", () => {
    assert.deepEqual(Object.keys(EMOTION_TO_VOICE).sort(), [...EMOTIONS].sort());
    for (const [from, m] of Object.entries(EMOTION_TO_VOICE)) {
      assert.ok((VOICE_EMOTIONS as readonly string[]).includes(m.to), `${from} -> ${m.to}`);
      assert.equal(m.exact, from === m.to, `${from}: exact iff the name is the same`);
      if (!m.exact) assert.ok(m.reason, `${from}: lossy mappings are explained`);
    }
    assert.deepEqual([...VOICE_EMOTIONS], ["calm", "anxious", "defensive", "in_pain", "relieved"]);
  });

  test("exact emotions pass through without a note", () => {
    for (const e of ["anxious", "defensive", "in_pain", "relieved"]) {
      const doc: any = baseCase();
      doc.personalities[0].behaviour.emotionalBaseline = e;
      const r = convert(doc);
      assert.equal(r.payload.patientMeta!.baselineEmotion, e);
      assert.ok(!r.compatibility.some((n) => n.field === "baselineEmotion"));
    }
  });

  test("lossy emotions are mapped, reported, and the original is preserved", () => {
    const expected: Record<string, string> = { neutral: "calm", cooperative: "calm", confused: "calm", distressed: "anxious" };
    for (const [e, to] of Object.entries(expected)) {
      const doc: any = baseCase();
      doc.personalities[0].behaviour.emotionalBaseline = e;
      const r = convert(doc);
      assert.equal(r.payload.speakerMeta.baselineEmotion, to, e);
      assert.equal(r.payload.speakerMeta.emotionalBaseline, e);
      const note = r.compatibility.find((n) => n.field === "baselineEmotion")!;
      assert.deepEqual([note.action, note.value], ["mapped", e]);
    }
  });
});

describe("demographics are never silently coerced", () => {
  test("intersex and unspecified sex are left out (not mapped to non-binary), with a note", () => {
    for (const sex of ["intersex", "unspecified"]) {
      const doc: any = baseCase();
      doc.profile.sex = sex;
      const r = convert(doc);
      assert.equal(r.payload.patientMeta!.sex, undefined);
      assert.equal(r.payload.speakerMeta.sex, undefined);
      const note = r.compatibility.find((n) => n.field === "patientMeta.sex")!;
      assert.equal(note.value, sex);
      assert.ok(note.reason.includes("non-binary"));
    }
  });

  test("an intersex caregiver is reported separately from the patient", () => {
    const doc: any = baseCase();
    withInterviewee(doc, "parent");
    doc.interviewee.sex = "intersex";
    const r = convert(doc);
    assert.equal(r.payload.patientMeta!.sex, "female");
    assert.equal(r.payload.speakerMeta.sex, undefined);
    assert.ok(r.compatibility.some((n) => n.field === "speakerMeta.sex" && n.value === "intersex"));
  });
});

describe("hidden information is never in the payload", () => {
  for (const name of readdirSync(resolve(__dirname, "../fixtures/patient-case/valid")).filter((n) => n.endsWith(".json"))) {
    test(`${name}: no diagnosis, assessment, objectives, title or facts in metadata or topics`, () => {
      const doc = loadFixture(name);
      const { payload } = convert(doc);
      const visible = JSON.stringify({ ...payload, systemPrompt: undefined });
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
