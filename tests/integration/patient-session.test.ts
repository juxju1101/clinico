/* eslint-disable @typescript-eslint/no-explicit-any -- tests read arbitrary case JSON */
/**
 * B4.2: the patient engine's payload through the real session, voice and avatar
 * code paths that can run without a browser (pure functions the hooks use).
 */
import { describe, test } from "node:test";
import assert from "node:assert/strict";
import { readdirSync } from "node:fs";
import { resolve } from "node:path";
import { toSessionPayload } from "../../src/modules/patient-agent";
import { devRoutesEnabled, listCases, loadSessionCase } from "../../src/modules/patient-agent/case-library";
import { validatePatientCase } from "../../src/modules/patient-case/validate";
import {
  DEFAULT_AVATAR_URL,
  mapVoiceEmotionToAvatar,
  resolveAvatarBody,
  resolveSpeakerPresentation,
} from "../../src/modules/session/adapters";
import type { ClinicalPatientPayload } from "../../src/modules/session/types";
import {
  enrichSystemPromptWithEmotionTool,
  enrichSystemPromptWithHistory,
  resolveGeminiVoiceName,
  resolveOpenAIVoiceName,
  SET_EMOTION_TOOL_NAME,
} from "../../src/modules/voice/types";
import { loadFixture } from "../helpers/fixtures";

const FIXTURE_DIR = resolve(__dirname, "../fixtures/patient-case/valid");
const FIXTURES = readdirSync(FIXTURE_DIR).filter((f) => f.endsWith(".json")).sort();
const payloadOf = (name: string) => {
  const r = validatePatientCase(loadFixture(name));
  assert.ok(r.ok);
  return toSessionPayload(r.patientCase);
};
const count = (text: string, needle: string) => text.split(needle).length - 1;

describe("session contract: the payload is the session module's own type", () => {
  for (const name of FIXTURES) {
    test(`${name}: assignable to ClinicalPatientPayload, with speakerMeta`, () => {
      const payload: ClinicalPatientPayload = payloadOf(name).payload;
      assert.ok(payload.systemPrompt.length > 0);
      assert.ok(payload.speakerMeta?.voiceName);
    });
  }
});

describe("avatar: body, age and asset come from the speaker (useClinicalSession)", () => {
  test("adult male patient: male body, his age, deterministic fallback avatar", () => {
    const { payload } = payloadOf("chest-tightness-acs.json");
    const p = resolveSpeakerPresentation(payload);
    assert.deepEqual(p, {
      sex: "male",
      age: 58,
      avatarUrl: "/avatars/brunette.glb?variant=older",
      avatarMode: "avatar",
    });
    assert.equal(resolveAvatarBody(p.sex), "M");
  });

  test("adult female patient: the female avatar", () => {
    const p = resolveSpeakerPresentation(payloadOf("er-minimal.json").payload);
    assert.deepEqual(p, { sex: "female", age: 27, avatarUrl: "/avatars/brunette.glb", avatarMode: "avatar" });
    assert.equal(resolveAvatarBody(p.sex), "F");
  });

  test("female patient age boundaries reach the consultation avatar URL", () => {
    for (const [age, suffix] of [[17, "?variant=child"], [18, ""], [49, ""], [50, "?variant=older"], [120, "?variant=older"]] as const) {
      const fixture = loadFixture("er-minimal.json");
      fixture.profile.age = age;
      for (const personality of fixture.personalities) {
        personality.voice.profile.ageImpression = age < 18 ? "adolescent" : age >= 55 ? "older_adult" : "adult";
      }
      const result = validatePatientCase(fixture);
      assert.ok(result.ok, String(age));
      const presentation = resolveSpeakerPresentation(toSessionPayload(result.patientCase).payload);
      assert.equal(presentation.avatarMode, "avatar");
      assert.equal(presentation.avatarUrl, `/avatars/brunette.glb${suffix}`);
    }
  });

  test("child self-interview: deterministic child fallback avatar", () => {
    const p = resolveSpeakerPresentation(payloadOf("gp-childhood-asthma-teacher.json").payload);
    assert.equal(p.avatarMode, "avatar");
    assert.equal(p.avatarUrl, "/avatars/brunette.glb?variant=child");
    assert.equal(p.age, 9);
  });

  test("infant caregiver interview: the avatar is the mother, not the infant; the UI keeps the infant", () => {
    const { payload } = payloadOf("infant-caregiver-interview.json");
    const p = resolveSpeakerPresentation(payload);
    assert.deepEqual(p, { sex: "female", age: 33, avatarUrl: "/avatars/brunette.glb", avatarMode: "avatar" });
    assert.deepEqual([payload.patientMeta!.name, payload.patientMeta!.age, payload.patientMeta!.sex], ["Oskar Lind", 1, "male"]);
  });

  test("a speaker without a mappable sex is never given the patient's sex and gets fallback avatar", () => {
    const { payload } = payloadOf("infant-caregiver-interview.json");
    const speaker = { ...payload.speakerMeta };
    delete speaker.sex;
    delete speaker.avatarUrl;
    const p = resolveSpeakerPresentation({ ...payload, speakerMeta: speaker });
    assert.equal(p.sex, undefined, "not the infant's 'male'");
    assert.equal(p.avatarMode, "avatar");
    assert.equal(p.avatarUrl, "/avatars/brunette.glb");
  });

  test("backward compatible: a payload without speakerMeta keeps the previous defaults", () => {
    const legacy: ClinicalPatientPayload = { systemPrompt: "x", patientMeta: { name: "Mock", sex: "M", age: 40 } };
    assert.deepEqual(resolveSpeakerPresentation(legacy), { sex: "M", age: 40, avatarUrl: DEFAULT_AVATAR_URL, avatarMode: "avatar" });
    assert.equal(resolveSpeakerPresentation(null).avatarMode, "avatar");
  });

  for (const name of FIXTURES) {
    test(`${name}: the session always resolves an avatar and matches B4.1 when directly supported`, () => {
      const r = payloadOf(name);
      const p = resolveSpeakerPresentation(r.payload);
      assert.equal(p.avatarMode, "avatar");
      assert.ok(p.avatarUrl && /^\/avatars\/brunette\.glb(\?variant=(child|older))?$/.test(p.avatarUrl));
      if (r.presentation.avatar.supported) assert.equal(p.avatarUrl, r.presentation.avatar.avatarUrl);
    });
  }
});

describe("voice: the selected pair reaches both adapters, also after failover", () => {
  for (const name of FIXTURES) {
    test(`${name}: Gemini Live and the OpenAI fallback resolve the selected pair from one voiceName`, () => {
      const { payload, presentation } = payloadOf(name);
      // useClinicalSession passes speakerMeta.voiceName; failover reconnects with the same config.
      const voiceName = payload.speakerMeta.voiceName;
      assert.equal(resolveGeminiVoiceName(voiceName), presentation.voice.gemini);
      assert.equal(resolveOpenAIVoiceName(voiceName), presentation.voice.openai);
    });
  }
});

describe("emotion: set_emotion is appended exactly once, facts untouched", () => {
  for (const name of FIXTURES) {
    test(`${name}: the adapters' enrichment adds the tool once and keeps the prompt intact`, () => {
      const { payload } = payloadOf(name);
      assert.equal(count(payload.systemPrompt, SET_EMOTION_TOOL_NAME), 0, "the engine never names the tool");
      const enriched = enrichSystemPromptWithEmotionTool(payload.systemPrompt);
      assert.equal(count(enriched, SET_EMOTION_TOOL_NAME), 1);
      assert.ok(enriched.startsWith(payload.systemPrompt.trim()), "speaking style, emotion and disclosure rules unchanged");
      // Failover resume: enrichment again (idempotent) plus history.
      const resumed = enrichSystemPromptWithHistory(enrichSystemPromptWithEmotionTool(enriched), [
        { speaker: "student", text: "Hello" },
        { speaker: "patient", text: "Hi" },
      ]);
      assert.equal(count(resumed, SET_EMOTION_TOOL_NAME), 1);
    });
  }

  test("the starting emotion maps to the avatar mood the session applies", () => {
    const { payload, presentation } = payloadOf("chest-tightness-acs.json");
    assert.equal(mapVoiceEmotionToAvatar(payload.speakerMeta.baselineEmotion).mood, presentation.emotion.avatarMood);
  });
});

describe("case library (server routes for the session harness)", () => {
  const env = { NODE_ENV: "test", VIP_DEBUG_DIR: resolve(__dirname, "../.no-such-debug-dir"), VIP_CASE_DIRS: FIXTURE_DIR };

  test("lists every valid case with a student-safe label", () => {
    const { cases, invalid } = listCases(env);
    assert.equal(cases.length, FIXTURES.length);
    assert.equal(invalid, 0);
    for (const name of FIXTURES) {
      const doc = loadFixture(name);
      const entry = cases.find((c) => c.key === `1:${name}`)!;
      assert.ok(entry.label.startsWith(doc.profile.name));
      assert.ok(!entry.label.includes(doc.metadata.title));
      assert.ok(!entry.label.includes(doc.medical.clinicalAssessment.expectedDiagnosis));
    }
  });

  test("loading returns the validated payload and never the case itself", () => {
    const loaded: any = loadSessionCase("1:infant-caregiver-interview.json", env);
    assert.ok(!("error" in loaded));
    assert.deepEqual(loaded.payload, payloadOf("infant-caregiver-interview.json").payload);
    for (const key of ["medical", "personalities", "learningObjectives", "patientCase"]) assert.ok(!(key in loaded), key);
    const visible = JSON.stringify({ label: loaded.label, presentation: loaded.presentation, compatibility: loaded.compatibility });
    const doc = loadFixture("infant-caregiver-interview.json");
    assert.ok(!visible.includes(doc.medical.clinicalAssessment.expectedDiagnosis));
  });

  test("only listed keys load: no paths, no traversal", () => {
    for (const key of ["1:../invalid/dangling-essential-fact.json", "../../package.json", "9:er-minimal.json", ""]) {
      assert.deepEqual(loadSessionCase(key, env), { error: "unknown case" }, key);
    }
  });

  test("the harness routes are off in production unless enabled", () => {
    assert.equal(devRoutesEnabled({ NODE_ENV: "development" }), true);
    assert.equal(devRoutesEnabled({ NODE_ENV: "production" }), false);
    assert.equal(devRoutesEnabled({ NODE_ENV: "production", VIP_ENABLE_DEV_ROUTES: "1" }), true);
  });
});
