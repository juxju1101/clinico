import { describe, test } from "node:test";
import assert from "node:assert/strict";
import { isFaceId, selectRealisticFace, SIMLI_PRESET_FACES } from "../../src/modules/avatar-v2/faces";
import { voiceOutputTap } from "../../src/modules/voice/outputTap";
import { toSessionPayload } from "../../src/modules/patient-agent";
import { resolveSpeakerPresentation } from "../../src/modules/session/adapters";
import { validatePatientCase } from "../../src/modules/patient-case/validate";
import { loadFixture } from "../helpers/fixtures";

const speakerOf = (name: string) => {
  const r = validatePatientCase(loadFixture(name));
  assert.ok(r.ok);
  return resolveSpeakerPresentation(toSessionPayload(r.patientCase).payload);
};

describe("photorealistic face selection follows speakerMeta", () => {
  test("adult female and male speakers get a face of their sex", () => {
    const f = selectRealisticFace(speakerOf("er-minimal.json"));
    const m = selectRealisticFace(speakerOf("chest-tightness-acs.json"));
    assert.ok(f.supported && f.face.sex === "female");
    assert.ok(m.supported && m.face.sex === "male");
  });

  test("caregiver interview: the face is the mother's, not the infant's", () => {
    const sel = selectRealisticFace(speakerOf("infant-caregiver-interview.json"));
    assert.ok(sel.supported && sel.face.sex === "female");
  });

  test("children, older adults and unknown sex get no face (fallback applies)", () => {
    assert.equal(selectRealisticFace(speakerOf("gp-childhood-asthma-teacher.json")).supported, false);
    assert.equal(selectRealisticFace({ sex: "male", age: 70 }).supported, false);
    assert.equal(selectRealisticFace({ sex: undefined, age: 40 }).supported, false);
  });

  test("face ids are UUIDs (the token route accepts nothing else)", () => {
    for (const f of SIMLI_PRESET_FACES) assert.ok(isFaceId(f.id), f.name);
    assert.equal(isFaceId("../../etc"), false);
  });
});

describe("voice output tap", () => {
  test("subscribers get the current and later streams; local mute reaches registered players", () => {
    const seen: unknown[] = [];
    const unsubscribe = voiceOutputTap.subscribe((s) => seen.push(s));
    const stream = { id: "s1" } as unknown as MediaStream;
    voiceOutputTap.publish(stream);
    voiceOutputTap.unpublish({ id: "other" } as unknown as MediaStream); // not the current one: ignored
    voiceOutputTap.unpublish(stream);
    unsubscribe();
    assert.deepEqual(seen, [null, stream, null]);

    const muted: boolean[] = [];
    const unregister = voiceOutputTap.registerMuteHandler((m) => muted.push(m));
    voiceOutputTap.setLocalMuted(true);
    voiceOutputTap.setLocalMuted(false);
    unregister();
    voiceOutputTap.setLocalMuted(true);
    voiceOutputTap.setLocalMuted(false);
    assert.deepEqual(muted, [false, true, false]);
  });
});

import { existsSync } from "node:fs";
import { resolve as resolvePath } from "node:path";
import { AVATAR_ASSETS, selectAvatar } from "../../src/modules/patient-agent/presentation";
import { avatarModelProfile } from "../../src/modules/avatar/modelProfiles";

describe("realistic 3D avatars (opt-in avatarStyle)", () => {
  const payloadWith = (name: string, avatarStyle?: "stylized" | "realistic") => {
    const r = validatePatientCase(loadFixture(name));
    assert.ok(r.ok);
    return toSessionPayload(r.patientCase, { avatarStyle });
  };

  test("the default stays the stylized avatar (unchanged integration)", () => {
    assert.equal(payloadWith("er-minimal.json").payload.speakerMeta.avatarUrl, "/avatars/brunette.glb");
    assert.equal(payloadWith("chest-tightness-acs.json").payload.speakerMeta.avatarUrl, undefined);
  });

  test("realistic: adult women and men each get a model of their sex", () => {
    assert.equal(payloadWith("er-minimal.json", "realistic").payload.speakerMeta.avatarUrl, "/avatars/realistic-female.glb");
    const male = payloadWith("chest-tightness-acs.json", "realistic");
    assert.equal(male.payload.speakerMeta.avatarUrl, "/avatars/realistic-male.glb");
    assert.ok(!male.compatibility.some((n) => n.field === "avatarUrl"));
    assert.equal(resolveSpeakerPresentation(male.payload).avatarMode, "avatar");
  });

  test("realistic caregiver interview: the mother's model, not the infant's", () => {
    assert.equal(payloadWith("infant-caregiver-interview.json", "realistic").payload.speakerMeta.avatarUrl, "/avatars/realistic-female.glb");
  });

  test("realistic: children and older adults still run audio-only", () => {
    assert.equal(payloadWith("gp-childhood-asthma-teacher.json", "realistic").payload.speakerMeta.avatarUrl, undefined);
    assert.equal(selectAvatar({ sex: "male", age: 80 }, "realistic").supported, false);
  });

  test("every avatar asset exists in public/avatars; realistic ones have a TalkingHead profile", () => {
    for (const a of AVATAR_ASSETS) {
      assert.ok(existsSync(resolvePath(__dirname, "../../public", `.${a.url}`)), a.url);
      if (a.style === "realistic") assert.ok(avatarModelProfile(a.url).retarget, a.url);
    }
    assert.deepEqual(avatarModelProfile("/avatars/brunette.glb"), {});
  });
});
