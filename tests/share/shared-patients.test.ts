import { describe, test } from "node:test";
import assert from "node:assert/strict";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import type { SharedPatientRow } from "../../src/db/schema";
import {
  listProductionCases,
  loadProductionCase,
  loadProductionCaseV1,
} from "../../src/lib/patient-engine-server";
import {
  buildShareUrl,
  buildStartSharedConsultationHref,
  CreateSharedPatientRequestSchema,
  formatSharedSpecialtyLabel,
  isSharedCaseKey,
  isValidSharedToken,
  parseSharedToken,
  resolveRoleIdForSharedPatient,
  toSharedCaseKey,
  type SharedPatientPreview,
  type SharePatientResponse,
} from "../../src/lib/shared-patients";
import { toSharedPatientPreview } from "../../src/lib/shared-patients-server";
import { SharedPatientLanding } from "../../src/components/share/SharedPatientLanding";
import { SharePatientModal } from "../../src/components/share/SharePatientModal";
import {
  CaseCustomizerPanel,
  INITIAL_CUSTOMIZER_STATE,
} from "../../src/components/dashboard/CaseCustomizerPanel";
import { MobileSessionActionsMenu } from "../../src/components/patient/PatientSessionView";
import {
  DesktopResultsContent,
  type DesktopResultsContentProps,
} from "../../src/components/desktop/DesktopResultsView";
import {
  MobileResultsContent,
  type MobileResultsContentProps,
} from "../../src/components/results/MobileResultsView";
import { POST as extractFactsPost } from "../../src/app/api/engine/extract-facts/route";
import { POST as coachHintPost } from "../../src/app/api/voice/coach-hint/route";
import type { StoredChatSession } from "../../src/lib/chat-sessions";

function loadSampleBlueprint() {
  const entry = listProductionCases()[0];
  assert.ok(entry, "Expected at least one production case fixture");
  const loaded = loadProductionCase(entry.key);
  if ("error" in loaded) {
    throw new Error(loaded.error);
  }
  const caseV1 = loadProductionCaseV1(entry.key);
  assert.ok(caseV1, "Expected PatientCaseV1 for sample case");
  return { entry, loaded, caseV1 };
}

describe("Shared patients pure helpers", () => {
  test("isSharedCaseKey, parseSharedToken, toSharedCaseKey, and isValidSharedToken validate tokens safely", () => {
    const token = "AbCdEf12_-34";
    assert.equal(isValidSharedToken(token), true);
    assert.equal(toSharedCaseKey(token), "shared:AbCdEf12_-34");
    assert.equal(isSharedCaseKey("shared:AbCdEf12_-34"), true);
    assert.equal(parseSharedToken("shared:AbCdEf12_-34"), token);

    // Invalid keys & path traversal attempts
    assert.equal(isSharedCaseKey("0:chest_pain.json"), false);
    assert.equal(parseSharedToken("0:chest_pain.json"), null);
    assert.equal(isSharedCaseKey("shared:../etc/passwd"), false);
    assert.equal(parseSharedToken("shared:../etc/passwd"), null);
    assert.equal(isSharedCaseKey("shared:short"), false);
    assert.equal(isSharedCaseKey(null), false);
    assert.equal(isSharedCaseKey(undefined), false);
  });

  test("buildShareUrl formats share path with or without origin", () => {
    assert.equal(
      buildShareUrl("AbCdEf12_-34", "https://clinico.example.com/"),
      "https://clinico.example.com/share/AbCdEf12_-34"
    );
    assert.equal(buildShareUrl("AbCdEf12_-34"), "/share/AbCdEf12_-34");
  });

  test("buildStartSharedConsultationHref omits sessionId and maps specialty cleanly", () => {
    const href = buildStartSharedConsultationHref({
      token: "AbCdEf12_-34",
      specialty: "Cardiology",
      difficulty: 7,
      personalityId: "guarded",
    });

    assert.ok(href.startsWith("/patient?"));
    const url = new URL(href, "https://clinico.example.com");
    assert.equal(url.pathname, "/patient");
    assert.equal(url.searchParams.get("role"), "cardiologist");
    assert.equal(url.searchParams.get("difficulty"), "7");
    assert.equal(url.searchParams.get("caseKey"), "shared:AbCdEf12_-34");
    assert.equal(url.searchParams.get("personalityId"), "guarded");
    assert.equal(url.searchParams.get("sessionId"), null);
    assert.doesNotMatch(href, /sessionId/);
  });

  test("resolveRoleIdForSharedPatient and formatSharedSpecialtyLabel handle roles and display names", () => {
    assert.equal(resolveRoleIdForSharedPatient("ER"), "emergency-physician");
    assert.equal(resolveRoleIdForSharedPatient("GP"), "family-doctor");
    assert.equal(
      resolveRoleIdForSharedPatient("cardiologist"),
      "cardiologist"
    );
    assert.equal(formatSharedSpecialtyLabel("cardiologist"), "Cardiologist");
    assert.equal(formatSharedSpecialtyLabel("Cardiology"), "Cardiology");
  });
});

describe("Shared patients Zod schema & student-safe projection", () => {
  test("CreateSharedPatientRequestSchema explicitly strips session-specific fields", () => {
    const { loaded } = loadSampleBlueprint();
    const dirtyPayload = {
      roleId: "cardiologist",
      caseKey: loaded.key,
      caseId: loaded.caseId,
      personalityId: loaded.personalityId,
      // Forbidden session fields that must be stripped:
      sessionId: "session-secret-123",
      messages: [{ id: "m1", speaker: "doctor", text: "Hello" }],
      revealedFactIds: ["f1", "f2"],
      elapsedSeconds: 420,
      wrapUp: { suspectedDiagnosis: "ACS" },
      doctorWrapUp: { suspectedDiagnosis: "ACS" },
      evaluation: { overallScore: 95 },
      metrics: { overallPct: 95 },
      status: "completed",
      loadedCase: {
        ...loaded,
        messages: [{ id: "m1", speaker: "patient", text: "leaked" }],
        revealedFactIds: ["f1"],
        elapsedSeconds: 99,
        payload: {
          ...loaded.payload,
          secretExtraField: "should-be-stripped",
        },
      },
    };

    const parsed = CreateSharedPatientRequestSchema.parse(dirtyPayload);
    const serialized = JSON.stringify(parsed);

    assert.equal("sessionId" in parsed, false);
    assert.equal("messages" in parsed, false);
    assert.equal("revealedFactIds" in parsed, false);
    assert.equal("elapsedSeconds" in parsed, false);
    assert.equal("wrapUp" in parsed, false);
    assert.equal("doctorWrapUp" in parsed, false);
    assert.equal("evaluation" in parsed, false);
    assert.equal("metrics" in parsed, false);
    assert.equal("status" in parsed, false);

    assert.ok(parsed.loadedCase);
    assert.equal("messages" in parsed.loadedCase, false);
    assert.equal("revealedFactIds" in parsed.loadedCase, false);
    assert.equal("elapsedSeconds" in parsed.loadedCase, false);
    assert.doesNotMatch(serialized, /secretExtraField/);
    assert.doesNotMatch(serialized, /session-secret-123/);
    assert.doesNotMatch(serialized, /should-be-stripped/);

    // Preserves FactItem.finding for pertinent negatives
    const withAbsent = CreateSharedPatientRequestSchema.parse({
      caseKey: loaded.key,
      loadedCase: {
        ...loaded,
        facts: [
          {
            ...loaded.facts[0],
            finding: "absent",
          },
        ],
      },
    });
    assert.equal(withAbsent.loadedCase?.facts[0]?.finding, "absent");
  });

  test("CreateSharedPatientRequestSchema rejects payloads missing both loadedCase and caseKey", () => {
    const result = CreateSharedPatientRequestSchema.safeParse({
      roleId: "family-doctor",
    });
    assert.equal(result.success, false);
  });

  test("toSharedPatientPreview omits systemPrompt, facts, patientCaseV1, and diagnosis", () => {
    const { loaded, caseV1 } = loadSampleBlueprint();
    const row: SharedPatientRow = {
      id: "00000000-0000-4000-8000-000000000001",
      token: "XyZ12345abCD",
      createdByUserId: "00000000-0000-4000-8000-000000000002",
      createdByUsername: "dr_mentor",
      contentHash: "hash-123",
      specialty: "emergency-physician",
      difficulty: String(loaded.difficulty),
      personalityId: loaded.personalityId,
      patientName: loaded.payload.patientMeta?.name ?? "Patient",
      patientAge: loaded.payload.patientMeta?.age ?? 50,
      patientSex: loaded.payload.patientMeta?.sex ?? "female",
      chiefComplaint: loaded.chart.chiefComplaint,
      loadedCase: {
        ...loaded,
        payload: {
          ...loaded.payload,
          systemPrompt: "SECRET_SYSTEM_PROMPT_MARKER",
        },
        facts: [
          {
            id: "secret-fact-1",
            category: "red_flag",
            label: "SECRET_FACT_LABEL_MARKER",
            detail: "SECRET_FACT_DETAIL_MARKER",
            isCritical: true,
            points: 15,
            disclosure: { condition: "when_asked" },
          },
        ],
      },
      patientCaseV1: JSON.parse(JSON.stringify(caseV1)),
      createdAt: new Date("2026-11-28T12:00:00.000Z"),
    };

    const preview = toSharedPatientPreview(row);
    const json = JSON.stringify(preview);

    assert.equal(preview.token, "XyZ12345abCD");
    assert.equal(preview.caseKey, "shared:XyZ12345abCD");
    assert.equal(preview.createdByUsername, "dr_mentor");
    assert.equal("loadedCase" in preview, false);
    assert.equal("patientCaseV1" in preview, false);
    assert.equal("facts" in preview, false);
    assert.equal("systemPrompt" in preview, false);
    assert.equal("diagnosis" in preview, false);
    assert.doesNotMatch(json, /SECRET_SYSTEM_PROMPT_MARKER/);
    assert.doesNotMatch(json, /SECRET_FACT_LABEL_MARKER/);
    assert.doesNotMatch(json, /SECRET_FACT_DETAIL_MARKER/);
    assert.equal(
      json
        .toLowerCase()
        .includes(
          caseV1.medical.clinicalAssessment.expectedDiagnosis.toLowerCase()
        ),
      false
    );
  });
});

describe("Shared patient UI SSR rendering", () => {
  const samplePreview: SharedPatientPreview = {
    token: "XyZ12345abCD",
    caseKey: "shared:XyZ12345abCD",
    patientName: "Clara Hoffmann",
    patientAge: 29,
    patientSex: "female",
    specialty: "psychiatrist",
    difficulty: 6,
    personalityId: "guarded",
    personalityLabel: "Guarded",
    chiefComplaint: "Persistent insomnia and racing thoughts for four months",
    setting: "Outpatient Psychiatry — Initial Intake",
    intervieweeRelationship: "self",
    createdByUsername: "dr_mentor",
    createdAt: "2026-11-28T12:00:00.000Z",
  };

  test("SharedPatientLanding renders preview metadata, attribution, and fresh Start Consultation link", () => {
    const html = renderToStaticMarkup(
      React.createElement(SharedPatientLanding, { preview: samplePreview })
    );

    assert.match(html, /Clara Hoffmann/);
    assert.match(html, /29y/);
    assert.match(html, /Psychiatrist/);
    assert.match(html, /Lv\.6 \/ 10/);
    assert.match(html, /Guarded/);
    assert.match(html, /Shared by @dr_mentor/);
    assert.match(
      html,
      /Persistent insomnia and racing thoughts for four months/
    );
    assert.match(html, /Start Consultation/);
    assert.match(html, /caseKey=shared%3AXyZ12345abCD/);
    assert.doesNotMatch(html, /sessionId=/);
  });

  test("SharedPatientLanding renders clean not-found view when preview is null", () => {
    const html = renderToStaticMarkup(
      React.createElement(SharedPatientLanding, { preview: null })
    );

    assert.match(html, /Shared patient link not found\./);
    assert.match(html, /Configure consultation/);
  });

  test("SharePatientModal renders copyable link, isolation note, and Start Practicing CTA", () => {
    const shareResult: SharePatientResponse = {
      token: samplePreview.token,
      caseKey: samplePreview.caseKey,
      sharePath: "/share/XyZ12345abCD",
      preview: samplePreview,
    };
    const html = renderToStaticMarkup(
      React.createElement(SharePatientModal, {
        open: true,
        onClose: () => {},
        shareResult,
        startHref: buildStartSharedConsultationHref(samplePreview),
      })
    );

    assert.match(html, /Clara Hoffmann/);
    assert.match(html, /\/share\/XyZ12345abCD/);
    assert.match(html, /Copy Link/);
    assert.match(html, /starting completely from scratch/);
    assert.match(html, /Start Practicing/);
  });

  test("CaseCustomizerPanel renders Create & share patient action when onSharePatient is passed", () => {
    const html = renderToStaticMarkup(
      React.createElement(CaseCustomizerPanel, {
        idPrefix: "test",
        state: INITIAL_CUSTOMIZER_STATE,
        onChange: () => {},
        availableCases: [],
        isLaunching: false,
        launchKind: null,
        onStartConsultation: () => {},
        onSurpriseMe: () => {},
        onSharePatient: () => {},
      })
    );

    assert.match(html, /Create &amp; share patient/);
  });

  test("MobileSessionActionsMenu renders Share Patient menuitem when onShare is passed", () => {
    const html = renderToStaticMarkup(
      React.createElement(MobileSessionActionsMenu, {
        isCompleting: false,
        isResetting: false,
        onConclude: () => {},
        onRestart: () => {},
        onShare: () => {},
        onDelete: () => {},
        defaultOpen: true,
      })
    );

    assert.match(html, /Share Patient/);
  });

  test("DesktopResultsContent and MobileResultsContent render Share patient button alongside Redo", () => {
    const { loaded } = loadSampleBlueprint();
    const session: StoredChatSession = {
      id: "session-share-res-1",
      roleId: "family-doctor",
      roleName: "Family Doctor",
      patientName: loaded.payload.patientMeta?.name ?? "Patient",
      patientMeta: "45y · female",
      difficulty: loaded.difficulty,
      status: "completed",
      emotion: "neutral",
      elapsedSeconds: 180,
      updatedAt: "2026-11-28T12:00:00.000Z",
      messages: [
        { id: "m1", speaker: "patient", text: loaded.openingLine },
        { id: "m2", speaker: "doctor", text: "What brings you in today?" },
      ],
      caseKey: loaded.key,
      caseId: loaded.caseId,
      personalityId: loaded.personalityId,
      patientCase: loaded,
    };

    const props: DesktopResultsContentProps = {
      session,
      metrics: {
        overallPct: 75,
        historyCompletenessPct: 75,
        rapportEmpathyPct: 80,
        questionStructurePct: 70,
        redFlagRecognitionPct: 75,
        nextStepManagementPct: 75,
      },
      tier: {
        label: "Good Progress",
        subtitle: "Solid interview.",
        tone: "primary",
      },
      redoHref: "/patient?role=family-doctor&difficulty=5",
      evaluation: null,
      isEvaluating: false,
      evaluationError: null,
      reEvaluate: async () => {},
    };

    const desktopHtml = renderToStaticMarkup(
      React.createElement(DesktopResultsContent, props)
    );
    const mobileHtml = renderToStaticMarkup(
      React.createElement(MobileResultsContent, props as MobileResultsContentProps)
    );

    for (const html of [desktopHtml, mobileHtml]) {
      assert.match(html, /Share patient/);
      assert.match(html, /Redo/);
    }
  });
});

describe("Shared patient cross-issue route wiring (offline fallback & 404 guards)", () => {
  test("extract-facts and coach-hint accept shared:<token> keys and handle missing/offline DB gracefully", async () => {
    const extractReq = new Request(
      "http://localhost/api/engine/extract-facts",
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          caseKey: "shared:NonExistent99",
          transcript: [
            { speaker: "patient", text: "Hello doctor." },
            { speaker: "student", text: "Do you have any chest pain?" },
            { speaker: "patient", text: "Yes, squeezing chest pain since morning." },
          ],
          facts: [
            {
              id: "f-chest",
              category: "red_flag",
              label: "Squeezing chest pain",
              layDescription: "Squeezing chest pain since morning",
              isCritical: true,
              finding: "present",
              topics: ["chest pain"],
            },
          ],
        }),
      }
    );

    const extractRes = await extractFactsPost(extractReq);
    // Either 404 (if DB is reachable and token doesn't exist) or 200 via fallbackFacts (if DB unavailable)
    assert.ok(extractRes.status === 404 || extractRes.status === 200);

    const hintReq = new Request("http://localhost/api/voice/coach-hint", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        caseKey: "shared:NonExistent99",
        patientSex: "female",
        patientName: "Clara",
        transcript: [
          { speaker: "patient", text: "Hello doctor." },
          { speaker: "student", text: "How can I help today?" },
        ],
        facts: [
          {
            id: "f-red",
            category: "red_flag",
            label: "Sudden thunderclap headache",
            isCritical: true,
            finding: "present",
            topics: ["headache", "onset"],
          },
        ],
      }),
    });

    const hintRes = await coachHintPost(hintReq);
    assert.equal(hintRes.status, 200);
    const hintData = (await hintRes.json()) as {
      hint: string;
      targetTopic: string;
    };
    assert.ok(hintData.hint.length > 0);
    assert.ok(!/\b(he|him|his|himself)\b/i.test(hintData.hint));
  });
});
