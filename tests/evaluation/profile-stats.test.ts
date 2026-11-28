import assert from "node:assert/strict";
import test from "node:test";
import type { StoredChatSession } from "@/lib/chat-sessions";
import { computeProfileStats } from "@/lib/profile-stats";

test("computeProfileStats aggregates true scores, red-flag detection rate, specialty stats, and recurring skills", () => {
  const sessions: StoredChatSession[] = [
    {
      id: "s1",
      roleId: "emergency-physician",
      roleName: "Emergency Physician",
      patientName: "Patient One",
      patientMeta: "58y · male",
      difficulty: 7,
      status: "completed",
      elapsedSeconds: 300,
      updatedAt: "Today",
      startedAt: "2026-11-28",
      completedAt: "2026-11-28",
      emotion: "anxious",
      messages: [
        { id: "1", speaker: "patient", text: "Chest tightness." },
        { id: "2", speaker: "doctor", text: "Any radiation or sweating?" },
      ],
      // Legacy metric intentionally different from evaluation.overallScore to verify evaluation takes precedence
      metrics: {
        overallPct: 50,
        historyCompletenessPct: 50,
        rapportEmpathyPct: 50,
        questionStructurePct: 50,
        redFlagRecognitionPct: 50,
        nextStepManagementPct: 50,
      },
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
          {
            skill: "Empathetic Patient Communication",
            evidence: "Reassured patient calmly.",
            domain: "communication",
          },
        ],
        skillsToWorkOn: [
          {
            skill: "Medication & Allergy Verification",
            recommendation: "Verify current medications and allergies.",
            priority: "medium",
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
      id: "s2",
      roleId: "cardiologist",
      roleName: "Cardiologist",
      patientName: "Patient Two",
      patientMeta: "70y · male",
      difficulty: 6,
      status: "completed",
      elapsedSeconds: 240,
      updatedAt: "Yesterday",
      startedAt: "2026-11-27",
      completedAt: "2026-11-27",
      emotion: "neutral",
      messages: [
        { id: "3", speaker: "patient", text: "Palpitations." },
        { id: "4", speaker: "doctor", text: "Any dizziness?" },
      ],
      evaluationStatus: "completed",
      evaluation: {
        overallScore: 70,
        domainScores: {
          historyTaking: 72,
          redFlagScreening: 64,
          clinicalReasoning: 70,
          communication: 74,
        },
        summary: "Good start, missed one red flag.",
        skillsDemonstrated: [
          {
            skill: "Targeted Red-Flag Screening",
            evidence: "Checked for presyncope.",
            domain: "redFlagScreening",
          },
        ],
        skillsToWorkOn: [
          {
            skill: "Medication & Allergy Verification",
            recommendation: "Review anticoagulants and thyroid meds.",
            priority: "high",
            domain: "historyTaking",
          },
          {
            skill: "Closing Summary & Management Plan",
            recommendation: "Explain ECG and Holter follow-up.",
            priority: "high",
            domain: "clinicalReasoning",
          },
        ],
        factCoverage: {
          elicited: [{ id: "rf2", label: "Presyncope", isRedFlag: true }],
          missed: [{ id: "rf3", label: "Exertional dyspnea", isRedFlag: true }],
          redFlagsElicited: 1,
          redFlagsTotal: 2,
        },
        evaluatorModel: "gemini-3.8-flash",
        evaluatedAt: "2026-11-27T10:00:00.000Z",
      },
    },
    {
      id: "s3",
      roleId: "family-doctor",
      roleName: "Family Doctor",
      patientName: "In Progress Patient",
      patientMeta: "40y · female",
      difficulty: 4,
      status: "in_progress",
      elapsedSeconds: 60,
      updatedAt: "Just now",
      startedAt: "2026-11-28",
      emotion: "neutral",
      messages: [{ id: "5", speaker: "patient", text: "Hello." }],
    },
  ];

  const stats = computeProfileStats(sessions, "2026-11-28");

  assert.equal(stats.totalSessions, 3);
  assert.equal(stats.completedCount, 2);
  assert.equal(stats.inProgressCount, 1);
  assert.equal(stats.evaluatedCount, 2);
  // True average score: (90 + 70) / 2 = 80 (proving evaluation.overallScore overrides legacy metrics.overallPct)
  assert.equal(stats.overallScorePct, 80);
  // Red-flag detection rate: (2 + 1) / (2 + 2) = 75%
  assert.equal(stats.redFlagDetectionRatePct, 75);

  // Per-specialty breakdown
  const erStat = stats.specialtyStats.find(
    (s) => s.role.id === "emergency-physician"
  );
  const cardioStat = stats.specialtyStats.find(
    (s) => s.role.id === "cardiologist"
  );
  const familyStat = stats.specialtyStats.find(
    (s) => s.role.id === "family-doctor"
  );
  assert.equal(erStat?.completedCount, 1);
  assert.equal(erStat?.averagePct, 90);
  assert.equal(cardioStat?.completedCount, 1);
  assert.equal(cardioStat?.averagePct, 70);
  assert.equal(familyStat?.completedCount, 0);
  assert.equal(familyStat?.averagePct, 0);

  // Recurring strengths
  assert.equal(stats.topStrengths[0]?.skill, "Targeted Red-Flag Screening");
  assert.equal(stats.topStrengths[0]?.count, 2);
  assert.ok(stats.topStrengths[0]?.latestEvidence);

  // Recurring focus areas (frequency + highest priority promoted)
  assert.equal(
    stats.topFocusAreas[0]?.skill,
    "Medication & Allergy Verification"
  );
  assert.equal(stats.topFocusAreas[0]?.count, 2);
  assert.equal(stats.topFocusAreas[0]?.priority, "high");
  assert.ok(stats.topFocusAreas[0]?.recommendation);
});

test("computeProfileStats returns clean zeroed red-flag rate and empty skill lists when no sessions exist", () => {
  const stats = computeProfileStats([], "2026-11-28");
  assert.equal(stats.redFlagDetectionRatePct, 0);
  assert.equal(stats.evaluatedCount, 0);
  assert.deepEqual(stats.topStrengths, []);
  assert.deepEqual(stats.topFocusAreas, []);
});
