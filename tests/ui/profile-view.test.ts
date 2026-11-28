import { describe, test } from "node:test";
import assert from "node:assert/strict";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import {
  DesktopProfileContent,
  type DesktopProfileContentProps,
} from "../../src/components/desktop/DesktopProfileView";
import {
  MobileProfileContent,
  type MobileProfileContentProps,
} from "../../src/components/profile/MobileProfileView";
import type { StoredChatSession } from "../../src/lib/chat-sessions";
import { computeProfileStats } from "../../src/lib/profile-stats";
import type { UseProfileStatsResult } from "../../src/hooks/useProfileStats";

function createMockStats(): UseProfileStatsResult {
  const sessions: StoredChatSession[] = [
    {
      id: "s-completed",
      roleId: "emergency-physician",
      roleName: "Emergency Physician",
      patientName: "Marcus Vance",
      patientMeta: "58y · male",
      difficulty: 7,
      status: "completed",
      elapsedSeconds: 305,
      updatedAt: "Today",
      startedAt: "2026-11-28",
      completedAt: "2026-11-28",
      emotion: "anxious",
      messages: [
        { id: "1", speaker: "patient", text: "Chest tightness." },
        { id: "2", speaker: "doctor", text: "Any radiation or sweating?" },
      ],
      evaluationStatus: "completed",
      evaluation: {
        overallScore: 90,
        domainScores: {
          historyTaking: 88,
          redFlagScreening: 96,
          clinicalReasoning: 86,
          communication: 90,
        },
        summary: "Strong ACS workup.",
        skillsDemonstrated: [
          {
            skill: "Targeted Red-Flag Screening",
            evidence: "Asked about arm radiation and sweating.",
            domain: "redFlagScreening",
          },
        ],
        skillsToWorkOn: [
          {
            skill: "Medication & Allergy Verification",
            recommendation: "Verify current medications and allergies.",
            priority: "high",
            domain: "historyTaking",
          },
        ],
        factCoverage: {
          elicited: [{ id: "rf1", label: "Radiation", isRedFlag: true }],
          missed: [],
          redFlagsElicited: 2,
          redFlagsTotal: 2,
        },
        evaluatorModel: "gemini-3.5-flash-lite",
        evaluatedAt: "2026-11-28T10:00:00.000Z",
      },
    },
    {
      id: "s-in-progress",
      roleId: "family-doctor",
      roleName: "Family Doctor",
      patientName: "Clara Lin",
      patientMeta: "40y · female",
      difficulty: 4,
      status: "in_progress",
      elapsedSeconds: 95,
      updatedAt: "Just now",
      startedAt: "2026-11-28",
      emotion: "neutral",
      messages: [{ id: "3", speaker: "patient", text: "Persistent cough." }],
    },
  ];

  const overview = computeProfileStats(sessions, "2026-11-28");
  return {
    ...overview,
    sessions,
    referenceIsoDate: "2026-11-28",
  };
}

describe("Profile views decluttered layout & Patient Archive", () => {
  test("DesktopProfileContent removes Learning Calendar and streak metrics, keeps 5 telemetry cards, collapses Strengths/Focus Areas/Patient Archive, and keeps Specialty Breakdown expanded", () => {
    const stats = createMockStats();
    const props: DesktopProfileContentProps = {
      stats,
      onRestartSession: () => {},
      onDeleteSession: () => {},
    };
    const html = renderToStaticMarkup(
      React.createElement(DesktopProfileContent, props)
    );

    // Monthly Learning Calendar and streak/cadence metrics removed; 5 telemetry cards kept
    assert.doesNotMatch(html, /Learning Calendar/);
    assert.doesNotMatch(html, /CADENCE ARCHIVE/);
    assert.doesNotMatch(html, /cadence/i);
    assert.doesNotMatch(html, /streak/i);
    assert.doesNotMatch(html, /Clinical Consistency/);
    assert.doesNotMatch(html, /Goal \d+\/\d+d/);
    assert.match(html, /Overall Clinical Score/);
    assert.match(html, /Red-Flag Detection/);
    assert.match(html, /Case Completion Rate/);
    assert.match(html, /Consultations Completed/);
    assert.match(html, /Total Practice Time/);

    // Clean titles without em-dashes
    assert.match(html, />Strengths</);
    assert.match(html, />Focus Areas</);
    assert.doesNotMatch(html, /Skills You Have/);
    assert.doesNotMatch(html, /Skills to Work On/);

    // Strengths, Focus Areas, and Patient Archive start collapsed (+ 2 StatCard drawer buttons)
    const collapsedMatches = html.match(/aria-expanded="false"/g) ?? [];
    assert.equal(collapsedMatches.length, 5);
    assert.doesNotMatch(html, /Targeted Red-Flag Screening/);
    assert.doesNotMatch(html, /Medication &amp; Allergy Verification/);
    assert.doesNotMatch(html, /Clara Lin/);

    // Specialty Breakdown is expanded by default
    assert.match(html, /Specialty Breakdown/);
    assert.match(html, /Emergency Physician/);
    assert.match(html, /Family Doctor/);
  });

  test("DesktopProfileContent renders Patient Archive rows with View Grading, Open, Restart, and Delete actions when expanded", () => {
    const stats = createMockStats();
    const html = renderToStaticMarkup(
      React.createElement(DesktopProfileContent, {
        stats,
        onRestartSession: () => {},
        onDeleteSession: () => {},
        defaultExpandedSections: {
          strengths: true,
          focusAreas: true,
          patientArchive: true,
        },
      })
    );

    assert.match(html, /Targeted Red-Flag Screening/);
    assert.match(html, /Medication &amp; Allergy Verification/);
    assert.match(html, /Marcus Vance/);
    assert.match(html, /Completed · 90%/);
    assert.match(html, /href="\/results\?sessionId=s-completed"/);
    assert.match(html, /View Grading/);
    assert.match(html, /Clara Lin/);
    assert.match(html, /In Progress/);
    assert.match(html, /href="\/patient\?sessionId=s-in-progress"/);
    assert.match(html, />Open</);
    assert.match(html, /aria-label="Restart Marcus Vance"/);
    assert.match(html, /aria-label="Delete Marcus Vance"/);
  });

  test("MobileProfileContent removes Learning Calendar and streak metrics, keeps 5 cards, and collapses Strengths, Focus Areas, Specialty Breakdown, and Patient Archive by default", () => {
    const stats = createMockStats();
    const props: MobileProfileContentProps = {
      stats,
      onRestartSession: () => {},
      onDeleteSession: () => {},
    };
    const html = renderToStaticMarkup(
      React.createElement(MobileProfileContent, props)
    );

    assert.doesNotMatch(html, /Learning Calendar/);
    assert.doesNotMatch(html, /CADENCE ARCHIVE/);
    assert.doesNotMatch(html, /Learning Streak/);
    assert.doesNotMatch(html, /Next Goal \(\d+\/\d+d\)/);
    assert.match(html, /Overall Score/);
    assert.match(html, /Red-Flag Detection Rate/);

    assert.match(html, />Strengths</);
    assert.match(html, />Focus Areas</);
    assert.doesNotMatch(html, /Skills You Have/);
    assert.doesNotMatch(html, /Skills to Work On/);

    // Strengths, Focus Areas, Specialty Breakdown, and Patient Archive all start collapsed (+ 2 StatCard drawer buttons)
    const collapsedMatches = html.match(/aria-expanded="false"/g) ?? [];
    assert.equal(collapsedMatches.length, 6);
    assert.doesNotMatch(html, /Cardiologist/);
    assert.doesNotMatch(html, /Clara Lin/);
  });

  test("MobileProfileContent renders Specialty Breakdown and Patient Archive actions when expanded", () => {
    const stats = createMockStats();
    const html = renderToStaticMarkup(
      React.createElement(MobileProfileContent, {
        stats,
        onRestartSession: () => {},
        onDeleteSession: () => {},
        defaultExpandedSections: {
          strengths: true,
          focusAreas: true,
          specialtyBreakdown: true,
          patientArchive: true,
        },
      })
    );

    assert.match(html, /Emergency Physician/);
    assert.match(html, /Cardiologist/);
    assert.match(html, /Marcus Vance/);
    assert.match(html, /Completed · 90%/);
    assert.match(html, /href="\/results\?sessionId=s-completed"/);
    assert.match(html, /View Grading/);
    assert.match(html, /Clara Lin/);
    assert.match(html, /In Progress/);
    assert.match(html, /href="\/patient\?sessionId=s-in-progress"/);
    assert.match(html, />Open</);
    assert.match(html, /aria-label="Restart Marcus Vance"/);
    assert.match(html, /aria-label="Delete Marcus Vance"/);
  });

  test("Profile views omit practitioner profile picture and upload controls", () => {
    const stats = createMockStats();
    const html = renderToStaticMarkup(
      React.createElement(DesktopProfileContent, {
        stats,
        onRestartSession: () => {},
        onDeleteSession: () => {},
      })
    );

    assert.doesNotMatch(html, /Upload Photo/);
    assert.doesNotMatch(html, /Profile photo/);
    assert.match(html, /Guest Mode/);
    assert.match(html, /Sign Up/);
    assert.match(html, /Log In/);
  });
});
