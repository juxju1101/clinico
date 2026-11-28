import { describe, test } from "node:test";
import assert from "node:assert/strict";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { MobileFrameHeader } from "../../src/components/ui/MobileFrame";
import {
  MobileSessionActionsMenu,
  PatientSessionContent,
  type PatientSessionContentProps,
} from "../../src/components/patient/PatientSessionView";
import { ZERO_LIP_SYNC_BANDS } from "../../src/modules/avatar/types";

function createMockSessionProps(
  overrides: Partial<PatientSessionContentProps> = {}
): PatientSessionContentProps {
  return {
    sessionId: "sess-mobile-1",
    profile: {
      roleId: "pediatrics",
      roleName: "Pediatrician",
      patientName: "Mia Chen",
      patientMeta: "6y · female · via Lily Chen (parent)",
      summary: "Pediatric earache",
      openingLine: "She has been tugging at her ear.",
      initialEmotion: "anxious",
      chart: {
        recordId: "REC-001",
        ageSex: "6y female",
        setting: "Outpatient clinic",
        chiefComplaint: "Right ear pain",
        vitals: {
          bp: "96/62",
          hr: "108 bpm",
          rr: "22 /min",
          temp: "38.9 °C",
          spo2: "99%",
        },
        allergies: "None known",
        priorHistory: [],
        medicationsOnFile: [],
        triageNote: "Accompanied by parent",
      },
    },
    facts: [
      {
        id: "f1",
        label: "Fever for 2 days",
        detail: "38.9C",
        category: "hpi",
        isCritical: true,
        points: 2,
        disclosure: { condition: "when_asked" },
      },
      {
        id: "f2",
        label: "Ear tugging",
        detail: "Right ear",
        category: "hpi",
        isCritical: false,
        points: 1,
        disclosure: { condition: "when_asked" },
      },
    ],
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
    setDraftText: () => {},
    interimVoiceText: "",
    isListening: true,
    isMicMuted: false,
    isVoiceConnecting: false,
    isThinking: false,
    isSpeaking: false,
    audioEnabled: true,
    voiceError: null,
    elapsedSeconds: 67,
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

describe("MobileFrameHeader safe-area and right-edge clipping", () => {
  test("applies safe-area top padding, min-w-0 center wrapper, and shrink-0 right cluster", () => {
    const html = renderToStaticMarkup(
      React.createElement(MobileFrameHeader, {
        backLabel: "Configure",
        backHref: "/configure",
        showProfileButton: false,
        showThemeToggle: false,
        center: React.createElement(
          "div",
          { className: "min-w-0 flex-1 text-center" },
          "01:07"
        ),
        right: React.createElement(
          "div",
          { className: "flex shrink-0 items-center gap-1.5" },
          React.createElement("button", { type: "button" }, "Actions")
        ),
      })
    );

    assert.match(html, /pt-\[max\(0\.75rem,env\(safe-area-inset-top\)\)\]/);
    assert.match(html, /px-4/);
    assert.match(html, /min-w-0 flex-1 items-center justify-center/);
    assert.match(html, /flex shrink-0 items-center gap-1\.5/);
    assert.match(html, />Actions<\/button>/);
  });
});

describe("MobileSessionActionsMenu", () => {
  test("renders ··· trigger and dropdown with Conclude & Grade, Restart Session, and destructive Delete Session", () => {
    const html = renderToStaticMarkup(
      React.createElement(MobileSessionActionsMenu, {
        isCompleting: false,
        isResetting: false,
        onConclude: () => {},
        onRestart: () => {},
        onDelete: () => {},
        defaultOpen: true,
      })
    );

    assert.match(html, /aria-label="Session actions"/);
    assert.match(html, /lucide-ellipsis/);
    assert.match(html, /role="menu"/);
    assert.match(html, /z-50/);
    assert.match(html, /Conclude &amp; Grade/);
    assert.match(html, /Restart Session/);
    assert.match(html, /Delete Session/);
    assert.match(html, /text-rose-400[^>]*>[\s\S]*Delete Session/);
  });
});

describe("PatientSessionContent mobile decluttering and stabilization", () => {
  test("renders 3-slot header with timer only in center, ··· menu, and no specialist breadcrumb", () => {
    const html = renderToStaticMarkup(
      React.createElement(
        PatientSessionContent,
        createMockSessionProps({ menuDefaultOpen: true })
      )
    );

    assert.match(html, />Configure</);
    assert.match(html, />01:07</);
    assert.doesNotMatch(html, /Pediatrician/);
    assert.match(html, /<header[^>]*relative z-40/);
    assert.match(html, /aria-label="Session actions"/);
    assert.match(html, /Conclude &amp; Grade/);
    assert.match(html, /Restart Session/);
    assert.match(html, /Delete Session/);
  });

  test("locks avatar wrapper height to h-[245px] in both talk and write modes and omits status badges", () => {
    for (const mode of ["talk", "write"] as const) {
      const html = renderToStaticMarkup(
        React.createElement(
          PatientSessionContent,
          createMockSessionProps({ mode })
        )
      );

      assert.match(html, /h-\[245px\] shrink-0/);
      assert.doesNotMatch(html, /AFFECT/);
      assert.doesNotMatch(html, /VOICE/);
      assert.doesNotMatch(html, /FINDINGS ·/);
      assert.doesNotMatch(html, /aria-label="Mute patient voice"/);
    }
  });

  test("collapses 2x2 metadata grid into compact bar with Mia Chen, proxy line, Hint, and Chart counter", () => {
    const html = renderToStaticMarkup(
      React.createElement(
        PatientSessionContent,
        createMockSessionProps({ revealedFactIds: ["f1"] })
      )
    );

    assert.match(html, /Mia Chen/);
    assert.match(html, /6y · female/);
    assert.match(html, /Lv\.5/);
    assert.match(html, /via Lily Chen \(parent\)/);
    assert.doesNotMatch(html, />Age \/ Sex</);
    assert.doesNotMatch(html, />Proxy Speaker</);
    assert.match(html, /aria-label="Get Socratic coach hint"/);
    assert.match(html, />Hint</);
    assert.match(html, /aria-label="View patient chart"/);
    assert.match(html, />Chart</);
    assert.match(html, />1\/2</);
  });

  test("renders ConcludeConsultationModal when isConcludeOpen is true", () => {
    const html = renderToStaticMarkup(
      React.createElement(
        PatientSessionContent,
        createMockSessionProps({ isConcludeOpen: true })
      )
    );

    assert.match(html, /id="conclude-modal-title"/);
    assert.match(html, /aria-label="Close wrap-up modal"/);
  });

  test("renders scrollable chat transcript in both talk and write modes while keeping InteractionDock mode-specific", () => {
    const sampleMessages = [
      {
        id: "msg-1",
        speaker: "patient" as const,
        text: "She has been tugging at her ear.",
      },
    ];

    const talkHtml = renderToStaticMarkup(
      React.createElement(
        PatientSessionContent,
        createMockSessionProps({ mode: "talk", messages: sampleMessages })
      )
    );
    assert.match(talkHtml, /She has been tugging at her ear\./);
    assert.match(talkHtml, /min-h-0 flex-1 overflow-y-auto/);
    assert.doesNotMatch(talkHtml, /<textarea/);

    const writeHtml = renderToStaticMarkup(
      React.createElement(
        PatientSessionContent,
        createMockSessionProps({ mode: "write", messages: sampleMessages })
      )
    );
    assert.match(writeHtml, /She has been tugging at her ear\./);
    assert.match(writeHtml, /min-h-0 flex-1 overflow-y-auto/);
    assert.match(writeHtml, /<(?:textarea|input)[^>]*placeholder=/);
  });
});
