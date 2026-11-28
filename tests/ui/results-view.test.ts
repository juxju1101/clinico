import { describe, test } from "node:test";
import assert from "node:assert/strict";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import {
  MobileResultsContent,
  type MobileResultsContentProps,
} from "../../src/components/results/MobileResultsView";
import {
  DesktopResultsContent,
  type DesktopResultsContentProps,
} from "../../src/components/desktop/DesktopResultsView";
import type { StoredChatSession } from "../../src/lib/chat-sessions";
import {
  listProductionCases,
  loadProductionCase,
} from "../../src/lib/patient-engine-server";

function createMockProps(): DesktopResultsContentProps {
  const entry = listProductionCases()[0];
  const loaded = loadProductionCase(entry.key);
  if ("error" in loaded) {
    throw new Error(loaded.error);
  }
  const session: StoredChatSession = {
    id: "session-test-1",
    roleId: "internal_medicine",
    roleName: "Internal Medicine",
    patientName: "Elena Vance",
    patientMeta: "54F · Chest discomfort",
    difficulty: 2,
    status: "completed",
    emotion: "anxious",
    elapsedSeconds: 245,
    updatedAt: "2026-11-28T10:04:05.000Z",
    messages: [
      {
        id: "m1",
        speaker: "doctor",
        text: "What brings you in today, Ms. Vance?",
      },
      {
        id: "m2",
        speaker: "patient",
        text: "I have had tightness in my chest since this morning.",
      },
    ],
    revealedFactIds: ["f1"],
    patientCase: {
      ...loaded,
      facts: [
        {
          id: "f1",
          label: "Substernal chest pressure radiating to left arm",
          detail: "Started 2 hours ago while walking upstairs.",
          category: "hpi",
          isCritical: true,
          points: 2,
          disclosure: { condition: "when_asked" },
        },
        {
          id: "f2",
          label: "Diaphoresis and exertional dyspnea",
          detail: "Associated cold sweats and shortness of breath.",
          category: "red_flag",
          isCritical: true,
          points: 2,
          disclosure: { condition: "when_asked" },
        },
      ],
    },
    doctorWrapUp: {
      suspectedDiagnosis: "Acute Coronary Syndrome",
      findingsKeywords: ["Chest pressure", "Left arm radiation"],
      dispositionAction: "emergency_department",
      dispositionNotes: "Immediate ECG and troponin panel.",
    },
    evaluation: {
      overallScore: 68,
      evaluatorModel: "gemini-3.5-flash-lite",
      evaluatedAt: "2026-11-28T10:04:05.000Z",
      summary: "Focused opening but ended before full red-flag workup.",
      domainScores: {
        historyTaking: 70,
        redFlagScreening: 50,
        clinicalReasoning: 72,
        communication: 80,
      },
      factCoverage: {
        elicited: [
          {
            id: "f1",
            label: "Substernal chest pressure radiating to left arm",
            isRedFlag: true,
          },
        ],
        missed: [
          {
            id: "f2",
            label: "Diaphoresis and exertional dyspnea",
            isRedFlag: true,
          },
        ],
        redFlagsElicited: 1,
        redFlagsTotal: 2,
      },
      wrapUpEvaluation: {
        diagnosisScore: 85,
        diagnosisFeedback: "Correctly identified ACS as primary concern.",
        dispositionScore: 90,
        dispositionFeedback: "Appropriate urgent ED escalation.",
        prematureClosure: {
          wasPremature: true,
          severity: "critical",
          explanation: "Ended consultation after 2 turns without screening diaphoresis.",
        },
      },
      emotionalIntelligence: {
        score: 78,
        empathyAndValidation: 80,
        activeListeningAndPacing: 75,
        patientCenteredLanguage: 79,
        highlights: ["Warm opening greeting"],
        growthAreas: ["Acknowledge patient anxiety before concluding"],
      },
      skillsDemonstrated: [
        {
          skill: "Focused HPI Opening",
          domain: "historyTaking",
          evidence: "Asked an open-ended chief complaint question.",
        },
      ],
      skillsToWorkOn: [
        {
          skill: "Red-Flag Screening",
          priority: "high",
          recommendation: "Screen associated autonomic symptoms such as diaphoresis.",
        },
      ],
    },
  };

  return {
    session,
    metrics: {
      overallPct: 68,
      historyCompletenessPct: 70,
      rapportEmpathyPct: 80,
      questionStructurePct: 71,
      redFlagRecognitionPct: 50,
      nextStepManagementPct: 72,
    },
    tier: {
      label: "Developing",
      subtitle: "Core structure present with gaps in red-flag coverage.",
      tone: "secondary",
    },
    redoHref: "/patient?role=internal_medicine&difficulty=2",
    evaluation: session.evaluation ?? null,
    isEvaluating: false,
    evaluationError: null,
    reEvaluate: async () => {},
  };
}

describe("Results views decluttered layout", () => {
  test("MobileResultsContent collapses all 4 evaluation cards and Fact sheet by default, and omits 02 / Fact Coverage", () => {
    const props = createMockProps();
    const html = renderToStaticMarkup(
      React.createElement(MobileResultsContent, props as MobileResultsContentProps)
    );

    // Headers & summary badges are visible
    assert.match(html, /Clinical Wrap-Up &amp; Disposition/);
    assert.match(html, /Premature \(critical\)/);
    assert.match(html, /Emotional Intelligence \(EQ\)/);
    assert.match(html, /78%/);
    assert.match(html, /Demonstrated Skills/);
    assert.match(html, /1 observed/);
    assert.match(html, /Skills to Work On/);
    assert.match(html, /1 focus/);
    assert.match(html, /Fact sheet \(1\/2\) · Transcript \(2\)/);

    // All 5 accordions start collapsed (aria-expanded="false")
    const expandedMatches = html.match(/aria-expanded="false"/g) ?? [];
    assert.equal(expandedMatches.length, 5);
    assert.doesNotMatch(html, /aria-expanded="true"/);

    // Collapsed body details are not rendered initially
    assert.doesNotMatch(html, /Diagnosis Accuracy/);
    assert.doesNotMatch(html, /Empathy &amp; Validation/);
    assert.doesNotMatch(html, /Asked an open-ended chief complaint question\./);
    assert.doesNotMatch(html, /Screen associated autonomic symptoms/);
    assert.doesNotMatch(html, /Diaphoresis and exertional dyspnea/);

    // Redundant 02 / Fact Coverage list is removed
    assert.doesNotMatch(html, /02 \/ Fact Coverage/);
  });

  test("MobileResultsContent renders full inner content when accordion sections are expanded", () => {
    const props = createMockProps();
    const html = renderToStaticMarkup(
      React.createElement(MobileResultsContent, {
        ...props,
        defaultExpandedSections: {
          wrapUp: true,
          eq: true,
          demonstrated: true,
          toWorkOn: true,
          review: true,
        },
      })
    );

    const expandedMatches = html.match(/aria-expanded="true"/g) ?? [];
    assert.equal(expandedMatches.length, 5);
    assert.match(html, /Diagnosis Accuracy/);
    assert.match(html, /Empathy &amp; Validation/);
    assert.match(html, /Asked an open-ended chief complaint question\./);
    assert.match(html, /Screen associated autonomic symptoms/);
    assert.match(html, /Anamnesis Findings/);
    assert.match(html, /History of Present Illness \(HPI\)/);
    assert.match(html, /Red Flags &amp; Associated Symptoms/);
    assert.match(html, /1\/2 discovered/);
    assert.doesNotMatch(html, /02 \/ Fact Coverage/);
  });

  test("DesktopResultsContent renders 4 evaluation cards expanded in a 4-column row, omits 02 / Fact & Red-Flag Coverage, and keeps Fact sheet tab active with collapsed domain toggles", () => {
    const props = createMockProps();
    const html = renderToStaticMarkup(
      React.createElement(DesktopResultsContent, props)
    );

    // Single 4-column grid row containing all 4 cards expanded
    assert.match(html, /grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-4/);
    assert.match(html, /Clinical Wrap-Up &amp; Disposition/);
    assert.match(html, /Premature \(critical\)/);
    assert.match(html, /Diagnosis Accuracy/);
    assert.match(html, /Emotional Intelligence \(EQ\)/);
    assert.match(html, /Empathy &amp; Validation/);
    assert.match(html, /Demonstrated Skills/);
    assert.match(html, /Asked an open-ended chief complaint question\./);
    assert.match(html, /Skills to Work On/);
    assert.match(html, /Screen associated autonomic symptoms/);

    // Keeps 01 / Clinical Domains, omits 02 / Fact & Red-Flag Coverage
    assert.match(html, /01 \/ Clinical Domains/);
    assert.doesNotMatch(html, /02 \/ Fact &amp; Red-Flag Coverage/);

    // Right-hand Fact sheet tab is active with collapsed domain toggles by default
    assert.match(html, /Fact sheet \(1\/2\)/);
    assert.match(html, /Anamnesis Findings/);
    assert.match(html, /History of Present Illness \(HPI\)/);
    assert.match(html, /Red Flags &amp; Associated Symptoms/);
    assert.match(html, /1\/2 discovered/);
    assert.match(html, /aria-expanded="false"/);
  });

  test("DesktopResultsContent and MobileResultsContent render zero-number LiDAR skeleton loader while evaluating", () => {
    const base = createMockProps();
    const pendingSession: StoredChatSession = {
      ...base.session!,
      evaluation: undefined,
      evaluationStatus: "pending",
      evaluationSummary: undefined,
    };
    const evaluatingProps: DesktopResultsContentProps = {
      ...base,
      session: pendingSession,
      metrics: {
        overallPct: 95,
        historyCompletenessPct: 95,
        rapportEmpathyPct: 95,
        questionStructurePct: 95,
        redFlagRecognitionPct: 95,
        nextStepManagementPct: 95,
      },
      tier: {
        label: "Perfect",
        subtitle: "Outstanding clinical reasoning, empathy, and diagnostic structure.",
        tone: "primary",
      },
      evaluation: null,
      isEvaluating: true,
      evaluationError: null,
    };

    const desktopHtml = renderToStaticMarkup(
      React.createElement(DesktopResultsContent, evaluatingProps)
    );
    const mobileHtml = renderToStaticMarkup(
      React.createElement(MobileResultsContent, evaluatingProps as MobileResultsContentProps)
    );

    for (const html of [desktopHtml, mobileHtml]) {
      assert.match(html, /data-testid="results-evaluation-skeleton"/);
      assert.match(html, /animate-pulse/);
      assert.match(html, /Evaluating clinical performance\.\.\./);
      assert.doesNotMatch(html, /95%/);
      assert.doesNotMatch(html, />95</);
      assert.doesNotMatch(html, /Perfect/);
      assert.doesNotMatch(html, /Fact sheet \(1\/2\)/);
    }
  });

  test("DesktopResultsContent falls back to deterministic rubric score when evaluation fails", () => {
    const base = createMockProps();
    const failedProps: DesktopResultsContentProps = {
      ...base,
      session: {
        ...base.session!,
        evaluation: undefined,
        evaluationStatus: "failed",
      },
      metrics: {
        overallPct: 64,
        historyCompletenessPct: 60,
        rapportEmpathyPct: 70,
        questionStructurePct: 65,
        redFlagRecognitionPct: 55,
        nextStepManagementPct: 68,
      },
      tier: {
        label: "Good Progress",
        subtitle: "Solid foundation.",
        tone: "secondary",
      },
      evaluation: null,
      isEvaluating: false,
      evaluationError: "Evaluator timed out",
    };

    const html = renderToStaticMarkup(
      React.createElement(DesktopResultsContent, failedProps)
    );

    assert.doesNotMatch(html, /data-testid="results-evaluation-skeleton"/);
    assert.match(html, /Evaluator timed out/);
    assert.match(html, />64</);
    assert.match(html, /60%/);
  });
});
