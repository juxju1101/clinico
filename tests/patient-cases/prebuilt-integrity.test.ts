import { describe, test } from "node:test";
import assert from "node:assert/strict";
import { existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { validatePatientCase } from "../../src/modules/patient-case/validate";
import { resolveSpeakerPresentation } from "../../src/modules/session/adapters";
import {
  buildLoadedCase,
  listProductionCases,
  loadProductionCase,
} from "../../src/lib/patient-engine-server";
import {
  ensureLoadedCaseAvatar,
  resolveAvatarAsset,
  type LoadedCaseAvatarShape,
} from "../../src/lib/avatar-resolver";
import { resolvePatientPronouns } from "../../src/lib/coach-hint";
import { ROLE_PATIENTS } from "../../src/lib/clinical-presets";
import { buildLoadedCaseBlueprintFromProfile } from "../../src/lib/shared-patients";

const PREBUILT_DIR = resolve(process.cwd(), "cases", "prebuilt");
const PREBUILT_FILES = readdirSync(PREBUILT_DIR)
  .filter((f) => f.endsWith(".json"))
  .sort();

const AVATAR_URL_PATTERN = /^\/avatars\/brunette\.glb(\?variant=(child|older))?$/;

function readPrebuiltDoc(fileName: string) {
  return JSON.parse(readFileSync(join(PREBUILT_DIR, fileName), "utf8"));
}

describe("prebuilt patient cases integrity", () => {
  test("at least one prebuilt case exists", () => {
    assert.ok(PREBUILT_FILES.length >= 5, `Expected prebuilt cases, found ${PREBUILT_FILES.length}`);
  });

  for (const fileName of PREBUILT_FILES) {
    describe(fileName, () => {
      const rawDoc = readPrebuiltDoc(fileName);
      const validation = validatePatientCase(rawDoc);

      test("passes validatePatientCase() with 0 errors", () => {
        assert.equal(
          validation.ok,
          true,
          validation.ok ? undefined : JSON.stringify(validation.issues)
        );
      });

      test("passes buildLoadedCase() + ensureLoadedCaseAvatar() with valid avatar presentation", () => {
        assert.ok(validation.ok);
        const loaded = ensureLoadedCaseAvatar(
          buildLoadedCase(`prebuilt:${fileName}`, validation.patientCase)
        );

        assert.equal(loaded.presentation.avatar.supported, true);
        if (loaded.presentation.avatar.supported) {
          assert.match(loaded.presentation.avatar.avatarUrl, AVATAR_URL_PATTERN);
          assert.equal(loaded.presentation.avatar.body, "F");
        }

        const speakerPres = resolveSpeakerPresentation(loaded.payload);
        assert.equal(speakerPres.avatarMode, "avatar");
        assert.ok(speakerPres.avatarUrl);
        assert.match(speakerPres.avatarUrl, AVATAR_URL_PATTERN);

        assert.ok(loaded.chart.allergies.trim().length > 0);
        assert.ok(loaded.chart.triageNote.trim().length > 0);
      });

      test("has zero duplicate fact.ids and zero duplicate normalized fact.labels", () => {
        assert.ok(validation.ok);
        const loaded = buildLoadedCase(`prebuilt:${fileName}`, validation.patientCase);

        const seenIds = new Set<string>();
        const seenLabels = new Set<string>();
        for (const fact of loaded.facts) {
          assert.equal(seenIds.has(fact.id), false, `Duplicate fact.id: ${fact.id}`);
          seenIds.add(fact.id);

          const normalizedLabel = fact.label.trim().toLowerCase().replace(/\s+/g, " ");
          assert.equal(
            seenLabels.has(normalizedLabel),
            false,
            `Duplicate normalized fact.label: ${fact.label}`
          );
          seenLabels.add(normalizedLabel);
        }
      });

      test("resolvePatientPronouns matches patient profile.sex and interviewee relationship", () => {
        assert.ok(validation.ok);
        const doc = validation.patientCase;
        const pronouns = resolvePatientPronouns(
          doc.profile.sex,
          doc.interviewee?.relationship
        );
        if (doc.profile.sex === "female") {
          assert.equal(pronouns.subject, "she");
          assert.equal(pronouns.object, "her");
          assert.equal(pronouns.possessive, "her");
        } else if (doc.profile.sex === "male") {
          assert.equal(pronouns.subject, "he");
          assert.equal(pronouns.object, "him");
          assert.equal(pronouns.possessive, "his");
        }
        const isCaregiver =
          Boolean(doc.interviewee) && doc.interviewee?.relationship !== "self";
        assert.equal(pronouns.isCaregiverInterview, isCaregiver);
      });

      test("has a non-empty natural spoken openingLine (not stage directions)", () => {
        assert.ok(validation.ok);
        for (const personality of validation.patientCase.personalities) {
          const line = personality.openingLine.trim();
          assert.ok(line.length >= 10, `openingLine too short: ${line}`);
          assert.notEqual(line, "(crying)");
          assert.equal(/^\([^)]+\)$/.test(line), false, `Stage-direction-only openingLine: ${line}`);
        }
      });

      test("has valid studentBrief.vitals", () => {
        assert.ok(validation.ok);
        const vitals = validation.patientCase.studentBrief.vitals;
        assert.ok(vitals, "Expected studentBrief.vitals to be defined");
        assert.ok(vitals.hr != null && vitals.rr != null && vitals.tempC != null && vitals.spo2 != null);
      });
    });
  }

  test("Frank Miller (chest-tightness-acs.json) resolves to older brunette avatar and disambiguated topics", () => {
    const loaded = loadProductionCase("prebuilt:chest-tightness-acs.json");
    assert.equal("error" in loaded, false);
    if ("error" in loaded) return;

    assert.equal(loaded.presentation.avatar.supported, true);
    if (loaded.presentation.avatar.supported) {
      assert.equal(loaded.presentation.avatar.avatarUrl, "/avatars/brunette.glb?variant=older");
    }
    const speakerPres = resolveSpeakerPresentation(loaded.payload);
    assert.equal(speakerPres.avatarMode, "avatar");
    assert.equal(speakerPres.avatarUrl, "/avatars/brunette.glb?variant=older");

    const doc = readPrebuiltDoc("chest-tightness-acs.json");
    const timingFact = doc.medical.facts.find((f: { id: string }) => f.id === "timing-escalating-pattern");
    assert.equal(timingFact.topics.includes("chest_pain"), false);
    const sweatingFact = doc.medical.facts.find((f: { id: string }) => f.id === "associated-sweating-nausea");
    assert.equal(sweatingFact.disclosure.topics.includes("shortness_of_breath"), false);
  });

  test("Tomas Berg (gp-childhood-asthma-teacher.json) resolves to child brunette avatar", () => {
    const loaded = loadProductionCase("prebuilt:gp-childhood-asthma-teacher.json");
    assert.equal("error" in loaded, false);
    if ("error" in loaded) return;

    assert.equal(loaded.presentation.avatar.supported, true);
    if (loaded.presentation.avatar.supported) {
      assert.equal(loaded.presentation.avatar.avatarUrl, "/avatars/brunette.glb?variant=child");
    }
    const speakerPres = resolveSpeakerPresentation(loaded.payload);
    assert.equal(speakerPres.avatarMode, "avatar");
    assert.equal(speakerPres.avatarUrl, "/avatars/brunette.glb?variant=child");
  });

  test("listProductionCases excludes .vip-debug/cases while resolveCaseByKey still loads generated 0: keys", () => {
    const debugCasesDir = resolve(process.cwd(), ".vip-debug", "cases");
    const existed = existsSync(debugCasesDir);
    const tempFileName = "__prebuilt_integrity_temp_test_case__.json";
    const tempFilePath = join(debugCasesDir, tempFileName);
    try {
      mkdirSync(debugCasesDir, { recursive: true });
      const sample = readPrebuiltDoc("er-minimal.json");
      sample.metadata.id = "temp-debug-case-isolation-check";
      sample.profile.name = "Temp Debug Patient";
      writeFileSync(tempFilePath, JSON.stringify(sample, null, 2));

      const listed = listProductionCases();
      assert.equal(
        listed.some((c) => c.caseId === "temp-debug-case-isolation-check"),
        false,
        "listProductionCases must not include .vip-debug/cases"
      );
      assert.equal(listed.length, PREBUILT_FILES.length);

      const loadedDebug = loadProductionCase(`0:${tempFileName}`);
      assert.equal("error" in loadedDebug, false);
      if (!("error" in loadedDebug)) {
        assert.equal(loadedDebug.caseId, "temp-debug-case-isolation-check");
        assert.equal(loadedDebug.presentation.avatar.supported, true);
      }
    } finally {
      if (existsSync(tempFilePath)) rmSync(tempFilePath);
      if (!existed && existsSync(debugCasesDir)) {
        // leave .vip-debug intact if created only for test? Remove empty temp file only
      }
    }
  });

  test("resolveAvatarAsset and ensureLoadedCaseAvatar handle all age boundaries and legacy unsupported payloads", () => {
    assert.equal(resolveAvatarAsset({ age: 5, sex: "male" }).avatarUrl, "/avatars/brunette.glb?variant=child");
    assert.equal(resolveAvatarAsset({ age: 17, sex: "female" }).avatarUrl, "/avatars/brunette.glb?variant=child");
    assert.equal(resolveAvatarAsset({ age: 18, sex: "male" }).avatarUrl, "/avatars/brunette.glb");
    assert.equal(resolveAvatarAsset({ age: 49, sex: "female" }).avatarUrl, "/avatars/brunette.glb");
    assert.equal(resolveAvatarAsset({ age: 50, sex: "male" }).avatarUrl, "/avatars/brunette.glb?variant=older");
    assert.equal(resolveAvatarAsset({ age: undefined, sex: undefined }).avatarUrl, "/avatars/brunette.glb");
    assert.equal(resolveAvatarAsset({ age: 58, sex: "male" }).exactSexMatch, false);
    assert.equal(resolveAvatarAsset({ age: 33, sex: "female" }).exactSexMatch, true);

    const legacyInput: LoadedCaseAvatarShape = {
      payload: {
        patientMeta: { age: 58, sex: "male" },
        speakerMeta: { age: 58, sex: "male" },
      },
      presentation: {
        avatar: { supported: false, reason: "legacy unsupported" },
      },
    };
    const legacyShared = ensureLoadedCaseAvatar(legacyInput);
    assert.equal(legacyShared.presentation?.avatar?.supported, true);
    if (legacyShared.presentation?.avatar?.supported) {
      assert.equal(legacyShared.presentation.avatar.avatarUrl, "/avatars/brunette.glb?variant=older");
    }
    assert.equal(legacyShared.payload.speakerMeta?.avatarUrl, "/avatars/brunette.glb?variant=older");
    assert.equal(legacyShared.payload.patientMeta?.avatarUrl, "/avatars/brunette.glb?variant=older");
  });

  test("buildLoadedCaseBlueprintFromProfile populates avatar presentation and detects pediatrician caregiver preset", () => {
    const pedi = buildLoadedCaseBlueprintFromProfile(ROLE_PATIENTS.pediatrician, 5);
    assert.equal(pedi.intervieweeRelationship, "mother");
    assert.equal(pedi.payload.patientMeta?.sex, "female");
    assert.equal(pedi.presentation.avatar.supported, true);
    assert.ok(pedi.payload.speakerMeta?.avatarUrl);
    assert.ok(pedi.payload.patientMeta?.avatarUrl);

    const er = buildLoadedCaseBlueprintFromProfile(ROLE_PATIENTS["emergency-physician"], 6);
    assert.equal(er.intervieweeRelationship, "self");
    assert.equal(er.presentation.avatar.supported, true);
    if (er.presentation.avatar.supported) {
      assert.equal(er.presentation.avatar.avatarUrl, "/avatars/brunette.glb?variant=older");
    }
  });
});
