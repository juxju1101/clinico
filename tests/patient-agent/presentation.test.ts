/* eslint-disable @typescript-eslint/no-explicit-any -- tests build arbitrary case JSON */
import { describe, test } from "node:test";
import assert from "node:assert/strict";
import {
  AVATAR_ASSETS,
  buildConversationPrompt,
  EMOTION_TO_VOICE,
  selectAvatar,
  selectVoice,
  toSessionPayload,
  VOICE_CATALOG,
  VOICE_EMOTION_TO_AVATAR_MOOD,
} from "../../src/modules/patient-agent";
// The voice module's own tables and resolver (B4.2: imported, no longer mirrored).
import {
  GEMINI_TO_OPENAI_VOICE,
  GEMINI_VOICE_NAMES,
  OPENAI_VOICE_NAMES,
  resolveGeminiVoiceName,
  resolveOpenAIVoiceName,
  VOICE_EMOTIONS,
} from "../../src/modules/voice/types";
import { validatePatientCase } from "../../src/modules/patient-case/validate";
import { EMOTIONS } from "../../src/modules/patient-case/types";
import { baseCase } from "../helpers/case-factory";
import { withInterviewee } from "../helpers/mock-llm";
import { loadFixture } from "../helpers/fixtures";

const valid = (doc: any) => {
  const r = validatePatientCase(doc);
  assert.ok(r.ok, JSON.stringify(r.ok ? [] : r.issues));
  return r.patientCase;
};
const convert = (doc: any, personalityId?: string) => toSessionPayload(valid(doc), { personalityId });
const voice = (timbre: "low" | "medium" | "high", ageImpression: any = "adult") => ({
  profile: { timbre, speakingRate: 1, locale: "en-GB", ageImpression },
  emotionalExpression: { intensity: 0.3 },
});
const femaleVoices = VOICE_CATALOG.filter((v) => v.perceivedSex === "female").map((v) => v.gemini as string);
const maleVoices = VOICE_CATALOG.filter((v) => v.perceivedSex === "male").map((v) => v.gemini as string);

describe("only supported identifiers are used", () => {
  test("the catalog covers each supported Gemini voice once, and every pair is the voice module's own pair", () => {
    assert.deepEqual(VOICE_CATALOG.map((v) => v.gemini).sort(), [...GEMINI_VOICE_NAMES].sort());
    for (const g of GEMINI_VOICE_NAMES) assert.ok((OPENAI_VOICE_NAMES as readonly string[]).includes(GEMINI_TO_OPENAI_VOICE[g.toLowerCase()]));
  });

  test("every selection, over all ages, sexes and timbres, is a supported voice pair and an existing asset", () => {
    for (const sex of ["female", "male", "intersex", "unspecified"] as const) {
      for (const age of [0, 3, 9, 15, 25, 45, 70, 95]) {
        for (const timbre of ["low", "medium", "high"] as const) {
          const v = selectVoice({ age, sex, voice: voice(timbre) });
          assert.ok((GEMINI_VOICE_NAMES as readonly string[]).includes(v.gemini));
          // Exactly what each adapter resolves from the one voiceName, so failover keeps the pair.
          assert.equal(resolveGeminiVoiceName(v.voiceName), v.gemini);
          assert.equal(resolveOpenAIVoiceName(v.voiceName), v.openai);
          assert.equal(v.voiceName, v.gemini, "one name, resolved by both adapters");
          const a = selectAvatar({ age, sex });
          if (a.supported) assert.ok(AVATAR_ASSETS.some((x) => x.url === a.avatarUrl));
        }
      }
    }
  });
});

describe("voice selection (Gemini Live and OpenAI Realtime fallback)", () => {
  test("adult female: a female voice on both providers, by timbre", () => {
    assert.deepEqual(["low", "medium", "high"].map((t: any) => selectVoice({ age: 40, sex: "female", voice: voice(t) })).map((v) => [v.gemini, v.openai, v.fit]), [
      ["Kore", "alloy", "matched"],
      ["Aoede", "shimmer", "matched"],
      ["Zephyr", "coral", "matched"],
    ]);
  });

  test("adult male: a male voice on both providers, by timbre", () => {
    assert.deepEqual(["low", "medium", "high"].map((t: any) => selectVoice({ age: 40, sex: "male", voice: voice(t) })).map((v) => [v.gemini, v.openai, v.fit]), [
      ["Charon", "echo", "matched"],
      ["Orus", "ballad", "matched"],
      ["Fenrir", "ash", "matched"],
    ]);
  });

  test("children and adolescents get the youthful voice of their sex, marked approximate", () => {
    const boy = selectVoice({ age: 8, sex: "male", voice: voice("high", "child") });
    assert.deepEqual([boy.gemini, boy.openai, boy.fit], ["Puck", "verse", "approximate"]);
    assert.ok(boy.notes[0].includes("neither provider has a child voice"));
    const teen = selectVoice({ age: 15, sex: "female", voice: voice("medium", "adolescent") });
    assert.deepEqual([teen.gemini, teen.fit], ["Leda", "approximate"]);
  });

  test("older adults keep a sex-matched voice, marked approximate", () => {
    const v = selectVoice({ age: 80, sex: "female", voice: voice("low", "older_adult") });
    assert.equal(v.gemini, "Kore");
    assert.equal(v.fit, "approximate");
    assert.ok(v.notes.some((n) => n.includes("no older-adult voice")));
  });

  test("intersex or unspecified sex: the neutral alloy pair, reported, never a silent guess", () => {
    for (const sex of ["intersex", "unspecified"] as const) {
      const v = selectVoice({ age: 40, sex, voice: voice("low") });
      assert.deepEqual([v.gemini, v.openai, v.fit], ["Kore", "alloy", "approximate"]);
      assert.ok(v.notes[0].includes("no sex-neutral voice pair"));
    }
  });
});

describe("avatar selection", () => {
  test("the only asset is an adult woman: supported for female speakers aged 18-64", () => {
    for (const age of [18, 40, 64]) {
      const a = selectAvatar({ age, sex: "female" });
      assert.ok(a.supported && a.avatarUrl === "/avatars/brunette.glb" && a.body === "F", String(age));
    }
  });

  test("adult male speakers use Lukas when the model is available", () => {
    const result = selectAvatar({ age: 23, sex: "male" }, true);
    assert.deepEqual(result, {
      supported: true,
      avatarUrl: "/avatars/avatarsdk.glb",
      body: "M",
      description: "Lukas, adult man",
    });
    assert.equal(selectAvatar({ age: 12, sex: "male" }, true).supported, false);
  });

  test("men, children, older adults and intersex speakers are unsupported, with the reason", () => {
    for (const [age, sex] of [[40, "male"], [9, "female"], [70, "female"], [40, "intersex"]] as const) {
      const a = selectAvatar({ age, sex });
      assert.equal(a.supported, false, `${sex} ${age}`);
      assert.ok(!a.supported && a.reason.includes("audio-only"));
    }
  });
});

describe("payloads: voice and avatar represent the same speaker", () => {
  test("adult male patient: male voice, no avatar URL (never the woman's), unsupported note", () => {
    const r = convert(loadFixture("chest-tightness-acs.json"));
    assert.ok(maleVoices.includes(r.payload.speakerMeta.voiceName!));
    assert.equal(r.payload.patientMeta!.voiceName, r.payload.speakerMeta.voiceName);
    assert.equal(r.payload.speakerMeta.avatarUrl, undefined);
    assert.equal(r.payload.patientMeta!.avatarUrl, undefined);
    assert.equal(r.compatibility.find((n) => n.field === "avatarUrl")!.action, "unsupported");
  });

  test("adult female patient: female voice and the female avatar", () => {
    const r = convert(loadFixture("er-minimal.json"));
    assert.ok(femaleVoices.includes(r.payload.speakerMeta.voiceName!));
    assert.equal(r.payload.speakerMeta.avatarUrl, "/avatars/brunette.glb");
    assert.equal(r.payload.patientMeta!.avatarUrl, r.payload.speakerMeta.avatarUrl);
  });

  test("child self-interview: youthful voice, no avatar, both reported", () => {
    const r = convert(loadFixture("gp-childhood-asthma-teacher.json"));
    assert.deepEqual([r.payload.speakerMeta.relationship, r.payload.speakerMeta.age], ["self", 9]);
    assert.equal(r.presentation.voice.fit, "approximate");
    assert.equal(r.presentation.avatar.supported, false);
    assert.deepEqual(r.compatibility.filter((n) => n.field === "voiceName" || n.field === "avatarUrl").map((n) => n.action), ["approximate", "unsupported"]);
  });

  test("infant caregiver interview: the mother's voice and avatar; the infant stays in patientMeta", () => {
    const r = convert(loadFixture("infant-caregiver-interview.json"));
    assert.deepEqual([r.payload.patientMeta!.name, r.payload.patientMeta!.age, r.payload.patientMeta!.sex], ["Oskar Lind", 1, "male"]);
    assert.deepEqual([r.payload.speakerMeta.age, r.payload.speakerMeta.sex], [33, "female"]);
    assert.ok(femaleVoices.includes(r.payload.speakerMeta.voiceName!));
    assert.equal(r.presentation.voice.fit, "matched", "an adult caregiver needs no child voice");
    assert.equal(r.payload.speakerMeta.avatarUrl, "/avatars/brunette.glb");
  });

  test("a male caregiver of a girl: his voice, never hers", () => {
    const doc: any = baseCase();
    doc.profile.age = 6;
    for (const p of doc.personalities) p.voice.profile.ageImpression = "child";
    withInterviewee(doc, "parent");
    doc.interviewee.sex = "male";
    const r = convert(doc);
    assert.equal(r.payload.patientMeta!.sex, "female");
    assert.ok(maleVoices.includes(r.payload.speakerMeta.voiceName!));
    assert.notEqual(r.presentation.voice.gemini, "Leda", "not the child's youthful voice");
  });

  test("different personalities of the same patient: voice follows each personality's profile, sex and avatar stay the same", () => {
    const doc = loadFixture("chest-tightness-acs.json");
    const a = convert(doc, "frank-downplaying");
    const b = convert(doc, "frank-anxious-talkative");
    assert.deepEqual([a.presentation.voice.gemini, b.presentation.voice.gemini], ["Charon", "Orus"]);
    for (const r of [a, b]) assert.ok(maleVoices.includes(r.presentation.voice.gemini));
    assert.deepEqual(a.presentation.avatar, b.presentation.avatar);
    assert.deepEqual(a.payload.patientMeta!.name, b.payload.patientMeta!.name);
  });
});

describe("emotion integration", () => {
  test("every case emotion reaches a voice emotion and an avatar mood the teammate's adapter uses", () => {
    for (const e of EMOTIONS) {
      const v = EMOTION_TO_VOICE[e].to;
      assert.ok((VOICE_EMOTIONS as readonly string[]).includes(v));
      assert.ok(VOICE_EMOTION_TO_AVATAR_MOOD[v]);
    }
    const r = convert(loadFixture("chest-tightness-acs.json"));
    assert.deepEqual(r.presentation.emotion, { baseline: "defensive", voice: "defensive", avatarMood: "angry" });
  });

  test("the payload prompt has the emotion section, without naming the tool (the voice layer appends it)", () => {
    const { payload } = convert(loadFixture("chest-tightness-acs.json"));
    assert.ok(payload.systemPrompt.includes("EMOTIONAL EXPRESSION (voice and face)"));
    assert.ok(!payload.systemPrompt.includes("set_emotion"), "enrichSystemPromptWithEmotionTool only appends when the name is absent");
    assert.ok(payload.systemPrompt.includes("never unlocks a fact early"));
  });

  test("the section maps the speaker's own baseline and reactions to the five shown states", () => {
    const doc: any = baseCase();
    doc.personalities[0].behaviour.emotionalBaseline = "confused";
    doc.personalities[0].behaviour.typicalReactions = [{ trigger: "direct_question", emotion: "distressed", description: "Gets upset." }];
    const text = convert(doc).payload.systemPrompt;
    assert.ok(text.includes("You start calm."));
    assert.ok(text.includes("How your feelings show: confused -> calm; distressed -> anxious."));
  });

  test("a child speaker is told the voice may sound older, so age comes through the words; adults are not", () => {
    const child = convert(loadFixture("gp-childhood-asthma-teacher.json")).payload.systemPrompt;
    assert.ok(child.includes("Make your age (9) clear through your words"));
    assert.ok(child.includes("you sound like a child"));
    const infantCase = convert(loadFixture("infant-caregiver-interview.json")).payload.systemPrompt;
    assert.ok(!infantCase.includes("Make your age"), "the speaker is the adult mother, not the infant");
  });

  test("a caregiver shows their own feelings, not the patient's pain", () => {
    const doc: any = baseCase();
    withInterviewee(doc, "parent");
    const text = convert(doc).payload.systemPrompt;
    assert.ok(text.includes("The patient's pain is not yours"));
  });

  test("text interviews (no voice session) get no emotion section, and facts and rules are identical either way", () => {
    const doc = valid(loadFixture("chest-tightness-acs.json"));
    const text = buildConversationPrompt(doc);
    const voiceText = buildConversationPrompt(doc, { voiceSession: true });
    assert.ok(!text.includes("EMOTIONAL EXPRESSION"));
    const facts = (t: string) => t.slice(t.indexOf("WHAT YOU KNOW"), t.indexOf("KNOWN, UNKNOWN AND NOT PRESENT"));
    assert.equal(facts(text), facts(voiceText));
    assert.equal(voiceText.slice(voiceText.indexOf("CONVERSATION RULES")), text.slice(text.indexOf("CONVERSATION RULES")));
  });
});
