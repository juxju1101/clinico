import { describe, test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import {
  TURN_WATCHDOG_STAGE1_MS,
  TURN_WATCHDOG_STAGE2_MS,
  createTurnWatchdog,
  parsePresetDemographics,
  resolveConsultationAvatar,
  stripProxyViaSuffix,
} from "../../src/hooks/usePatientConsultation";
import { ROLE_PATIENTS } from "../../src/lib/clinical-presets";
import { buildLoadedCaseBlueprintFromProfile } from "../../src/lib/shared-patients";
import { resolveAvatarAsset } from "../../src/lib/avatar-resolver";
import {
  PatientSessionContent,
  type PatientSessionContentProps,
} from "../../src/components/patient/PatientSessionView";
import { ZERO_LIP_SYNC_BANDS } from "../../src/modules/avatar/types";

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

function createMobileProps(
  overrides: Partial<PatientSessionContentProps> = {}
): PatientSessionContentProps {
  return {
    sessionId: "sess-hardening-1",
    profile: {
      roleId: "pediatrician",
      roleName: "Pediatrician",
      patientName: "Mia Berg",
      patientMeta: "7y · female",
      summary: "Ear pain and fever",
      openingLine: "She has been pulling at her ear.",
      initialEmotion: "anxious",
      chart: ROLE_PATIENTS.pediatrician.chart,
    },
    speakerLabel: "Sarah (mother)",
    facts: [],
    revealedFactIds: [],
    avatarMode: "avatar",
    avatarUrl: "/assets/avatars/default.glb",
    avatarStageProps: {
      audioBandsRef: { current: { ...ZERO_LIP_SYNC_BANDS } },
      latestPatientText: "",
      isSpeaking: false,
      emotion: "calm",
      difficultyLevel: 5,
      difficultyIntensity: 0.65,
      avatarMode: "avatar",
      cameraView: "upper",
    },
    cameraView: "upper",
    setCameraView: () => {},
    coachHint: {
      hint: null,
      targetTopic: null,
      isLoading: false,
      error: null,
      lastUpdatedAt: null,
      history: [],
      requestHint: async () => null,
      clearHint: () => {},
    },
    difficulty: 5,
    mode: "talk",
    messages: [],
    draftText: "",
    chatError: null,
    setDraftText: () => {},
    interimVoiceText: "",
    isListening: true,
    isMicMuted: false,
    isVoiceConnecting: false,
    isThinking: false,
    isSpeaking: false,
    audioEnabled: true,
    voiceError: null,
    elapsedSeconds: 12,
    isCompleting: false,
    isResetting: false,
    recoveryNotice: null,
    dismissRecoveryNotice: () => {},
    sendMessage: async () => {},
    toggleVoiceRecording: () => {},
    handleModeChange: () => {},
    handleToggleAudio: () => {},
    handleCompleteSession: async () => {},
    handleResetSession: async () => {},
    handleDeleteSession: () => {},
    isChartOpen: false,
    onOpenChart: () => {},
    onCloseChart: () => {},
    isConcludeOpen: false,
    onOpenConclude: () => {},
    onCloseConclude: () => {},
    ...overrides,
  };
}

describe("Consultation hardening: turn watchdog", () => {
  test("exports expected default Stage 1 (3800ms) and Stage 2 (8000ms) constants", () => {
    assert.equal(TURN_WATCHDOG_STAGE1_MS, 3800);
    assert.equal(TURN_WATCHDOG_STAGE2_MS, 8000);
  });

  test("escalates Stage 1 system nudge then Stage 2 fallback when patient stays silent", async () => {
    const nudges: string[] = [];
    let fallbackCount = 0;

    const handle = createTurnWatchdog({
      lastClinicianText: "When did the chest pressure start?",
      stage1Ms: 25,
      stage2Ms: 70,
      canSendNudge: () => true,
      sendSystemNudge: async (prompt) => {
        nudges.push(prompt);
      },
      onFallbackReply: async () => {
        fallbackCount += 1;
      },
    });

    await sleep(45);
    assert.equal(nudges.length, 1);
    assert.equal(
      nudges[0],
      '[System: The clinician just said: "When did the chest pressure start?". Respond briefly and naturally in character right away.]'
    );
    assert.equal(fallbackCount, 0);

    await sleep(45);
    assert.equal(fallbackCount, 1);
    handle.cancel();
  });

  test("cancelling watchdog between Stage 1 and Stage 2 suppresses fallback reply", async () => {
    let nudged = 0;
    let fallbackCount = 0;

    const handle = createTurnWatchdog({
      lastClinicianText: "Are you short of breath?",
      stage1Ms: 20,
      stage2Ms: 75,
      canSendNudge: () => true,
      sendSystemNudge: async () => {
        nudged += 1;
      },
      onFallbackReply: async () => {
        fallbackCount += 1;
      },
    });

    await sleep(40);
    assert.equal(nudged, 1);
    handle.cancel();

    await sleep(55);
    assert.equal(fallbackCount, 0);
  });

  test("cancelling watchdog before Stage 1 suppresses both nudge and fallback", async () => {
    let nudged = 0;
    let fallbackCount = 0;

    const handle = createTurnWatchdog({
      lastClinicianText: "Hello",
      stage1Ms: 30,
      stage2Ms: 70,
      canSendNudge: () => true,
      sendSystemNudge: async () => {
        nudged += 1;
      },
      onFallbackReply: async () => {
        fallbackCount += 1;
      },
    });

    handle.cancel();
    await sleep(90);
    assert.equal(nudged, 0);
    assert.equal(fallbackCount, 0);
  });

  test("triggers Stage 2 fallback immediately at Stage 1 if nudge cannot send or rejects", async () => {
    let fallbackCount = 0;

    const unavailableHandle = createTurnWatchdog({
      lastClinicianText: "What medications do you take?",
      stage1Ms: 20,
      stage2Ms: 500,
      canSendNudge: () => false,
      sendSystemNudge: async () => {},
      onFallbackReply: async () => {
        fallbackCount += 1;
      },
    });

    await sleep(45);
    assert.equal(fallbackCount, 1);
    unavailableHandle.cancel();

    let rejectedFallbackCount = 0;
    const rejectedHandle = createTurnWatchdog({
      lastClinicianText: "Any allergies?",
      stage1Ms: 20,
      stage2Ms: 500,
      canSendNudge: () => true,
      sendSystemNudge: async () => {
        throw new Error("socket closed");
      },
      onFallbackReply: async () => {
        rejectedFallbackCount += 1;
      },
    });

    await sleep(45);
    assert.equal(rejectedFallbackCount, 1);
    rejectedHandle.cancel();
  });
});

describe("Consultation hardening: caregiver & demographics detection", () => {
  test("detects mother caregiver + female framing for pediatrician preset (Sarah & Mia)", () => {
    const pedi = ROLE_PATIENTS.pediatrician;
    const parsed = parsePresetDemographics(pedi.patientMeta, pedi.chart.ageSex);
    assert.equal(parsed.age, 7);
    assert.equal(parsed.sex, "female");
    assert.equal(parsed.intervieweeRelationship, "mother");
  });

  test("detects 'with mother' caregiver phrasing without inventing patient sex when absent", () => {
    const parsed = parsePresetDemographics("5y · with mother");
    assert.equal(parsed.age, 5);
    assert.equal(parsed.sex, undefined);
    assert.equal(parsed.intervieweeRelationship, "mother");
  });

  test("preserves male patientSex and mother speakerMeta for male child with mother", () => {
    const parsed = parsePresetDemographics("5 yrs · Male (with mother, Anna)");
    assert.equal(parsed.age, 5);
    assert.equal(parsed.sex, "male");
    assert.equal(parsed.intervieweeRelationship, "mother");

    const blueprint = buildLoadedCaseBlueprintFromProfile(
      {
        ...ROLE_PATIENTS.pediatrician,
        patientName: "Anna & Leo",
        patientMeta: "5y · Accompanied by mother",
        chart: {
          ...ROLE_PATIENTS.pediatrician.chart,
          ageSex: "5 yrs · Male (with mother, Anna)",
        },
      },
      5
    );
    assert.equal(blueprint.intervieweeRelationship, "mother");
    assert.equal(blueprint.payload.patientMeta?.sex, "male");
    assert.equal(blueprint.payload.speakerMeta?.sex, "female");
  });

  test("parses non-caregiver presets without setting intervieweeRelationship", () => {
    const er = ROLE_PATIENTS["emergency-physician"];
    const parsed = parsePresetDemographics(er.patientMeta, er.chart.ageSex);
    assert.equal(parsed.age, 58);
    assert.equal(parsed.sex, "male");
    assert.equal(parsed.intervieweeRelationship, undefined);
  });
});

describe("Consultation hardening: deterministic avatar resolution", () => {
  test("resolveAvatarAsset returns non-empty URL for Frank Miller (58M) and Tomas Berg (9M)", () => {
    const frank = resolveAvatarAsset({ age: 58, sex: "male" });
    assert.ok(frank.avatarUrl.length > 0);

    const tomas = resolveAvatarAsset({ age: 9, sex: "male" });
    assert.ok(tomas.avatarUrl.length > 0);
  });

  test("resolveConsultationAvatar always enforces avatarMode = 'avatar' with non-empty avatarUrl", () => {
    const resolved = resolveConsultationAvatar({
      activeCase: {
        key: "frank-miller",
        caseId: "frank-miller",
        label: "Frank Miller",
        department: "ER",
        specialty: "Emergency Medicine",
        difficulty: 5,
        personalityId: "defensive",
        personalityLabel: "Defensive",
        intervieweeRelationship: "self",
        openingLine: "Look doc...",
        facts: [],
        chart: ROLE_PATIENTS["emergency-physician"].chart,
        payload: {
          systemPrompt: "Prompt",
          patientMeta: { name: "Frank Miller", age: 58, sex: "male" },
        },
        presentation: {
          avatar: { supported: false, reason: "legacy audio_only" },
          emotion: { avatarMood: "angry" },
        },
      } as unknown as Parameters<typeof resolveConsultationAvatar>[0]["activeCase"],
    });

    assert.equal(resolved.avatarMode, "avatar");
    assert.ok(resolved.avatarUrl.length > 0);
  });
});

describe("Consultation hardening: layout prop normalization & Light Mode contrast", () => {
  test("stripProxyViaSuffix removes ' · via ...' suffix cleanly", () => {
    assert.equal(
      stripProxyViaSuffix("7y · female · via Sarah (mother)"),
      "7y · female"
    );
    assert.equal(stripProxyViaSuffix("58y · male"), "58y · male");
  });

  test("PatientSessionContent renders speakerLabel inline pill and Write mode chatError", () => {
    const html = renderToStaticMarkup(
      React.createElement(
        PatientSessionContent,
        createMobileProps({
          mode: "write",
          chatError: "No patient reply was received. Please try again.",
          speakerLabel: "Sarah (mother)",
        })
      )
    );

    assert.match(html, /Sarah \(mother\)/);
    assert.match(
      html,
      /role="alert"[^>]*>No patient reply was received\. Please try again\.</
    );
  });

  test("DesktopPatientSessionView and PatientSessionView have zero unscoped text-rose-400 or text-rose-200", () => {
    const files = [
      "src/components/desktop/DesktopPatientSessionView.tsx",
      "src/components/patient/PatientSessionView.tsx",
    ];
    for (const relPath of files) {
      const absPath = path.join(process.cwd(), relPath);
      const source = fs.readFileSync(absPath, "utf8");
      const matches = source.match(/(?<!dark:)(?<!hover:)text-rose-(?:400|200)\b/g);
      assert.equal(
        matches,
        null,
        `Found unscoped light-mode rose class in ${relPath}: ${matches?.join(", ")}`
      );
      const hoverMatches = source.match(
        /(?<!dark:)hover:text-rose-(?:400|200)\b/g
      );
      assert.equal(
        hoverMatches,
        null,
        `Found unscoped light-mode hover:text-rose class in ${relPath}: ${hoverMatches?.join(", ")}`
      );
    }
  });
});
