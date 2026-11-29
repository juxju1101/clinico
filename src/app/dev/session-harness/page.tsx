"use client";

import React, { useMemo, useState } from "react";
import {
  Lightbulb,
  Mic,
  MicOff,
  Moon,
  Phone,
  PhoneOff,
  RefreshCw,
  RotateCcw,
  Send,
  Sparkles,
  Sun,
} from "lucide-react";
import { AveliosLogo } from "@/components/avelios/AveliosLogo";
import {
  ClinicalBadge,
  SectionMicroLabel,
  type ClinicalBadgeTone,
} from "@/components/avelios/AveliosPrimitives";
import {
  ClinicalAvatarStage,
  ClinicalSessionShell,
  useClinicalSession,
  useCoachHint,
  type AvatarCameraView,
  type ClinicalPatientPayload,
  type ClinicalSessionPhase,
} from "@/modules/session";
import type { AvatarGesture } from "@/modules/avatar/types";
import type { SessionCase } from "@/modules/patient-agent/case-library";
import { PatientEnginePanel } from "./PatientEnginePanel";

interface MockPreset {
  id: string;
  label: string;
  badge: string;
  tone: ClinicalBadgeTone;
  payload: ClinicalPatientPayload;
}

const MOCK_PATIENT_PRESETS: MockPreset[] = [
  {
    id: "guarded-7",
    label: "Difficulty 7 · Guarded",
    badge: "Diff 7/10",
    tone: "warning",
    payload: {
      caseId: "mock-cardio-diff-7",
      difficultyLevel: 7,
      patientMeta: {
        id: "pat-elena-7",
        name: "Elena Weber",
        age: 54,
        sex: "F",
        department: "Cardiology",
        setting: "Emergency Triage",
        chiefComplaint: "Intermittent substernal pressure since this morning",
        voiceName: "Aoede",
        baselineEmotion: "anxious",
      },
      openTopics: [
        "Onset & Triggers of Chest Pressure",
        "Radiation & Associated Dyspnea/Diaphoresis",
        "Medication Adherence",
        "Smoking & Cardiovascular Risk",
      ],
      systemPrompt: [
        "You are Elena Weber, a 54-year-old project manager in Emergency Triage.",
        "You have intermittent substernal chest pressure since 7 AM, radiating mildly to your left shoulder.",
        "Difficulty 7/10: You are anxious and initially downplay the pain as indigestion or work stress.",
        "Only admit that you stopped taking your prescribed antihypertensive 3 weeks ago and smoke 10 cigarettes/day if the clinician asks empathetically and specifically.",
        "Speak naturally in 1-3 concise sentences per turn. Use set_emotion when your anxiety or pain shifts.",
      ].join("\n"),
    },
  },
  {
    id: "cooperative-2",
    label: "Difficulty 2 · Cooperative",
    badge: "Diff 2/10",
    tone: "mint",
    payload: {
      caseId: "mock-pulm-diff-2",
      difficultyLevel: 2,
      patientMeta: {
        id: "pat-lukas-2",
        name: "Lukas Meyer",
        age: 38,
        sex: "M",
        department: "Internal Medicine",
        setting: "Outpatient Clinic",
        chiefComplaint: "Dry cough and mild fatigue for 10 days",
        voiceName: "Charon",
        baselineEmotion: "calm",
      },
      openTopics: [
        "Symptom Timeline & Fever",
        "Sick Contacts or Travel",
        "Allergies & Current Medications",
      ],
      systemPrompt: [
        "You are Lukas Meyer, a 38-year-old software engineer in an outpatient clinic.",
        "You have had a dry cough and mild fatigue for 10 days after returning from a conference.",
        "Difficulty 2/10: You are open, articulate, and volunteer relevant timeline details clearly when asked.",
        "Speak naturally in 1-3 concise sentences per turn.",
      ].join("\n"),
    },
  },
  {
    id: "evasive-9",
    label: "Difficulty 9 · Evasive",
    badge: "Diff 9/10",
    tone: "danger",
    payload: {
      caseId: "mock-em-diff-9",
      difficultyLevel: 9,
      patientMeta: {
        id: "pat-sabine-9",
        name: "Dr. Sabine Hartmann",
        age: 62,
        sex: "F",
        department: "Emergency Medicine",
        setting: "Acute Bay 2",
        chiefComplaint: "Brief syncope at home, insists on leaving",
        voiceName: "Kore",
        baselineEmotion: "defensive",
      },
      openTopics: [
        "Prodromal Palpitations or Chest Pain",
        "Loss of Consciousness Duration & Witnesses",
        "Anticoagulant / Prescription History",
        "Alcohol or Stimulant Intake",
      ],
      systemPrompt: [
        "You are Dr. Sabine Hartmann, a 62-year-old surgeon brought in after a brief fainting episode.",
        "Difficulty 9/10: You are guarded, impatient, and minimize symptoms because you want to discharge yourself.",
        "Do not reveal that you felt palpitations beforehand or skipped meals/took extra diuretics unless the clinician builds rapport and probes directly.",
        "Speak concisely in 1-2 sentences. Use set_emotion to reflect defensiveness or rare moments of relief.",
      ].join("\n"),
    },
  },
];

const QUICK_QUESTIONS = [
  "What brings you in today?",
  "When did this start, and what were you doing?",
  "Are you taking any regular medications?",
  "Have you noticed shortness of breath or dizziness?",
] as const;

const CAMERA_VIEWS: AvatarCameraView[] = ["head", "upper", "mid", "full"];

const GESTURE_CONTROLS: { id: AvatarGesture; label: string }[] = [
  { id: "nod", label: "Nod" },
  { id: "wince", label: "Wince" },
  { id: "sigh", label: "Sigh" },
  { id: "shake_head", label: "Shake" },
];

function phaseTone(phase: ClinicalSessionPhase): ClinicalBadgeTone {
  switch (phase) {
    case "active":
      return "mint";
    case "starting":
    case "reconnecting":
    case "swapping":
      return "warning";
    case "error":
      return "danger";
    default:
      return "neutral";
  }
}

export default function SessionHarnessPage() {
  const [theme, setTheme] = useState<"dark" | "light">("dark");
  const [selectedPresetId, setSelectedPresetId] = useState<string>(
    MOCK_PATIENT_PRESETS[0].id
  );
  const [autoStartOnSwap, setAutoStartOnSwap] = useState<boolean>(false);
  const [textInput, setTextInput] = useState<string>("");
  const [customPromptOverride, setCustomPromptOverride] = useState<string>("");
  // A loaded or generated PatientCaseV1 payload; takes precedence over the mock presets.
  const [engineCase, setEngineCase] = useState<SessionCase | null>(null);

  const selectedPreset = useMemo(
    () =>
      MOCK_PATIENT_PRESETS.find((p) => p.id === selectedPresetId) ??
      MOCK_PATIENT_PRESETS[0],
    [selectedPresetId]
  );

  const effectivePayload = useMemo<ClinicalPatientPayload>(() => {
    const base = engineCase?.payload ?? selectedPreset.payload;
    const trimmed = customPromptOverride.trim();
    if (!trimmed) return base;
    return {
      ...base,
      systemPrompt: trimmed,
    };
  }, [engineCase, selectedPreset, customPromptOverride]);

  const session = useClinicalSession({
    enableSpacebarPtt: true,
    initialCameraView: "upper",
  });

  const coachHint = useCoachHint({
    transcript: session.transcript.map((item) => ({
      speaker: item.speaker,
      text: item.text,
    })),
    openTopics:
      session.activePayload?.openTopics ?? effectivePayload.openTopics,
    difficultyLevel:
      session.activePayload?.difficultyLevel ??
      effectivePayload.difficultyLevel,
    caseKey: engineCase?.key,
    caseId: session.activePayload?.caseId ?? effectivePayload.caseId,
    patientSex:
      session.activePayload?.patientMeta?.sex ??
      effectivePayload.patientMeta?.sex,
    patientName:
      session.activePayload?.patientMeta?.name ??
      effectivePayload.patientMeta?.name,
    intervieweeRelationship:
      session.activePayload?.speakerMeta?.relationship ??
      effectivePayload.speakerMeta?.relationship,
  });

  const displayMeta =
    session.activePayload?.patientMeta ?? effectivePayload.patientMeta;
  const displayDifficulty =
    session.activePayload?.difficultyLevel ??
    effectivePayload.difficultyLevel ??
    7;

  const handleEngineCase = async (next: SessionCase) => {
    setEngineCase(next);
    setCustomPromptOverride("");
    coachHint.clearHint();
    // swapPatient tears down the old voice session and clears transcript, emotions and timers.
    await session.swapPatient(next.payload, {
      autoStart: autoStartOnSwap && session.isConnected,
    });
  };

  const handleDownloadTranscript = () => {
    const finalTurns = session.transcript.filter((t) => t.isFinal);
    const blob = new Blob(
      [
        JSON.stringify(
          {
            caseId: session.activePayload?.caseId,
            sessionGeneration: session.sessionGeneration,
            exportedAt: new Date().toISOString(),
            turns: finalTurns.map(({ speaker, text, timestamp, source }) => ({ speaker, text, timestamp, source })),
          },
          null,
          2
        ),
      ],
      { type: "application/json" }
    );
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `transcript-${session.activePayload?.caseId ?? "session"}-${session.sessionGeneration}.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleSelectAndSwap = async (preset: MockPreset) => {
    setEngineCase(null);
    setSelectedPresetId(preset.id);
    setCustomPromptOverride("");
    coachHint.clearHint();
    await session.swapPatient(preset.payload, {
      autoStart: autoStartOnSwap && session.isConnected,
    });
  };

  const handleFullReset = async () => {
    coachHint.clearHint();
    await session.resetSession();
  };

  const handleSendText = async (text: string) => {
    const trimmed = text.trim();
    if (!trimmed) return;
    setTextInput("");
    try {
      await session.sendMessage(trimmed);
    } catch {
      // Error surfaced via session.error
    }
  };

  return (
    <div
      data-theme={theme}
      className="avelios-theme min-h-screen w-full transition-colors"
      style={{
        backgroundColor: "var(--av-bg)",
        color: "var(--av-text)",
      }}
    >
      <ClinicalSessionShell
        session={session}
        renderHeader={(s) => (
          <div
            className="flex flex-wrap items-center justify-between gap-3 border-b px-4 py-2.5"
            style={{
              backgroundColor: "var(--av-surface)",
              borderColor: "var(--av-border)",
            }}
          >
            <div className="flex items-center gap-3">
              <AveliosLogo />
              <div
                className="h-4 w-px"
                style={{ backgroundColor: "var(--av-border)" }}
              />
              <div>
                <div className="flex items-center gap-2">
                  <span className="text-sm font-semibold tracking-tight">
                    {displayMeta?.name ?? "Unassigned Patient"}
                  </span>
                  <ClinicalBadge tone={phaseTone(s.phase)}>
                    {s.phase}
                  </ClinicalBadge>
                  <ClinicalBadge tone="blue">
                    Diff {displayDifficulty}/10
                  </ClinicalBadge>
                </div>
                <p
                  className="text-xs"
                  style={{ color: "var(--av-text-muted)" }}
                >
                  {displayMeta?.department ?? "Clinical"} ·{" "}
                  {displayMeta?.setting ?? "Simulation"} · Gen #
                  {s.sessionGeneration}
                </p>
              </div>
            </div>

            <div className="flex items-center gap-2">
              <span
                className="rounded-md border px-2.5 py-1 font-mono text-xs tabular-nums"
                style={{
                  backgroundColor: "var(--av-surface-subtle)",
                  borderColor: "var(--av-border)",
                }}
              >
                {s.formattedDuration}
              </span>

              {s.latencyMs !== null && (
                <ClinicalBadge tone="neutral">{s.latencyMs} ms</ClinicalBadge>
              )}

              {!s.isConnected ? (
                <button
                  type="button"
                  onClick={() => void s.startSession(effectivePayload)}
                  disabled={s.isSwapping || s.isConnecting}
                  className="inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-xs font-semibold text-[#0B0E11] transition-opacity hover:opacity-90 disabled:opacity-50"
                  style={{ backgroundColor: "var(--av-blue)" }}
                >
                  <Phone className="h-3.5 w-3.5" />
                  {s.isConnecting ? "Connecting..." : "Start Session"}
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => void s.endSession()}
                  className="inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-semibold text-white transition-opacity hover:opacity-90"
                  style={{ backgroundColor: "var(--av-danger)" }}
                >
                  <PhoneOff className="h-3.5 w-3.5" />
                  End
                </button>
              )}

              <button
                type="button"
                onClick={() => void handleFullReset()}
                title="Teardown session & verify zero-bleed reset"
                className="inline-flex items-center gap-1 rounded-md border px-2.5 py-1.5 text-xs font-medium transition-colors"
                style={{
                  backgroundColor: "var(--av-surface-subtle)",
                  borderColor: "var(--av-border)",
                }}
              >
                <RotateCcw className="h-3.5 w-3.5" />
                Reset
              </button>

              <button
                type="button"
                aria-label="Toggle theme"
                onClick={() =>
                  setTheme((prev) => (prev === "dark" ? "light" : "dark"))
                }
                className="inline-flex h-8 w-8 items-center justify-center rounded-md border"
                style={{
                  backgroundColor: "var(--av-surface-subtle)",
                  borderColor: "var(--av-border)",
                }}
              >
                {theme === "dark" ? (
                  <Sun className="h-3.5 w-3.5" />
                ) : (
                  <Moon className="h-3.5 w-3.5" />
                )}
              </button>
            </div>
          </div>
        )}
        renderSidebar={(s) => (
          <div
            className="flex h-full flex-col gap-4 border-r p-4"
            style={{
              backgroundColor: "var(--av-surface)",
              borderColor: "var(--av-border)",
            }}
          >
            <PatientEnginePanel
              activeCase={engineCase}
              disabled={s.isSwapping}
              onCase={handleEngineCase}
            />

            {/* Patient Engine Mock Payload Switcher */}
            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <SectionMicroLabel>Mock Patient Engine</SectionMicroLabel>
                <label
                  className="flex items-center gap-1.5 text-[11px]"
                  style={{ color: "var(--av-text-muted)" }}
                >
                  <input
                    type="checkbox"
                    checked={autoStartOnSwap}
                    onChange={(e) => setAutoStartOnSwap(e.target.checked)}
                    className="accent-[#C2F038]"
                  />
                  Auto-connect swap
                </label>
              </div>

              <div className="space-y-1.5">
                {MOCK_PATIENT_PRESETS.map((preset) => {
                  const isSelected = !engineCase && preset.id === selectedPresetId;
                  return (
                    <button
                      key={preset.id}
                      type="button"
                      disabled={s.isSwapping}
                      onClick={() => void handleSelectAndSwap(preset)}
                      className="flex w-full items-center justify-between rounded-md border px-3 py-2 text-left transition-colors disabled:opacity-50"
                      style={{
                        backgroundColor: isSelected
                          ? "var(--av-blue-soft)"
                          : "var(--av-surface-subtle)",
                        borderColor: isSelected
                          ? "var(--av-blue-border)"
                          : "var(--av-border)",
                      }}
                    >
                      <div className="min-w-0">
                        <div className="truncate text-xs font-semibold">
                          {preset.payload.patientMeta?.name}
                        </div>
                        <div
                          className="truncate text-[11px]"
                          style={{ color: "var(--av-text-muted)" }}
                        >
                          {preset.label}
                        </div>
                      </div>
                      <ClinicalBadge tone={preset.tone}>
                        {preset.badge}
                      </ClinicalBadge>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Open Topics */}
            <div className="space-y-2">
              <SectionMicroLabel>Open History Topics</SectionMicroLabel>
              <div className="flex flex-wrap gap-1.5">
                {(effectivePayload.openTopics ?? []).map((topic) => (
                  <span
                    key={topic}
                    className="rounded border px-2 py-0.5 text-[11px]"
                    style={{
                      backgroundColor: "var(--av-surface-subtle)",
                      borderColor: "var(--av-border)",
                      color: "var(--av-text-muted)",
                    }}
                  >
                    {topic}
                  </span>
                ))}
              </div>
            </div>

            {/* Agnostic Socratic Coach Hint */}
            <div
              className="space-y-2.5 rounded-lg border p-3"
              style={{
                backgroundColor: "var(--av-surface-subtle)",
                borderColor: "var(--av-border)",
              }}
            >
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-1.5">
                  <Lightbulb
                    className="h-3.5 w-3.5"
                    style={{ color: "var(--av-mint)" }}
                  />
                  <SectionMicroLabel>Socratic Coach Hint</SectionMicroLabel>
                </div>
                <button
                  type="button"
                  disabled={coachHint.isLoading}
                  onClick={() => void coachHint.requestHint()}
                  className="inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-[11px] font-semibold text-[#0B0E11] transition-opacity hover:opacity-90 disabled:opacity-50"
                  style={{ backgroundColor: "var(--av-blue)" }}
                >
                  <Sparkles className="h-3 w-3" />
                  {coachHint.isLoading ? "Thinking..." : "Get Hint"}
                </button>
              </div>

              {coachHint.error && (
                <p
                  className="rounded border px-2 py-1.5 text-xs"
                  style={{
                    backgroundColor: "var(--av-danger-soft)",
                    borderColor: "var(--av-danger-border)",
                    color: "var(--av-danger)",
                  }}
                >
                  {coachHint.error}
                </p>
              )}

              {coachHint.hint ? (
                <div className="space-y-1.5">
                  {coachHint.targetTopic && (
                    <ClinicalBadge tone="mint">
                      {coachHint.targetTopic}
                    </ClinicalBadge>
                  )}
                  <p className="text-xs leading-relaxed">{coachHint.hint}</p>
                </div>
              ) : (
                <p
                  className="text-xs leading-relaxed"
                  style={{ color: "var(--av-text-muted)" }}
                >
                  Requests a 1-sentence Socratic nudge from{" "}
                  <code>/api/voice/coach-hint</code> using only the live
                  transcript and open topics.
                </p>
              )}
            </div>

            {/* Optional System Prompt Override */}
            <div className="space-y-1.5">
              <SectionMicroLabel>
                System Prompt Override (Optional)
              </SectionMicroLabel>
              <textarea
                rows={4}
                value={customPromptOverride}
                onChange={(e) => setCustomPromptOverride(e.target.value)}
                placeholder={selectedPreset.payload.systemPrompt}
                className="w-full resize-y rounded-[2px] border p-2 text-xs outline-none focus:border-[#C2F038]"
                style={{
                  backgroundColor: "var(--av-bg)",
                  borderColor: "var(--av-border)",
                  color: "var(--av-text)",
                }}
              />
            </div>
          </div>
        )}
        renderStage={(s) => (
          <div
            className="relative flex h-full min-h-[460px] flex-col"
            style={{ backgroundColor: "var(--av-bg)" }}
          >
            {s.error && (
              <div
                className="mx-4 mt-3 flex items-center justify-between rounded-md border px-3 py-2 text-xs"
                style={{
                  backgroundColor: "var(--av-danger-soft)",
                  borderColor: "var(--av-danger-border)",
                  color: "var(--av-danger)",
                }}
              >
                <span>{s.error}</span>
                <button
                  type="button"
                  onClick={s.clearError}
                  className="font-semibold underline"
                >
                  Dismiss
                </button>
              </div>
            )}

            <div className="relative flex-1">
              <ClinicalAvatarStage {...s.avatarStageProps}>
                {/* Top-left emotion & speaking telemetry */}
                <div className="pointer-events-none absolute top-3 left-3 flex items-center gap-2">
                  <ClinicalBadge tone={s.isSpeaking ? "mint" : "neutral"}>
                    {s.isSpeaking ? "Speaking" : "Listening"}
                  </ClinicalBadge>
                  <ClinicalBadge tone="blue">
                    Emotion: {s.emotion}
                  </ClinicalBadge>
                  {(s.isConnecting || s.isSwapping || s.isReconnecting) && (
                    <ClinicalBadge tone="warning">
                      {s.isSwapping
                        ? "Swapping Patient..."
                        : s.isReconnecting
                          ? "Reconnecting..."
                          : "Connecting Voice..."}
                    </ClinicalBadge>
                  )}
                </div>

                {/* Top-right camera framing */}
                <div className="absolute top-3 right-3 flex items-center gap-1 rounded-md border p-1 backdrop-blur-sm"
                  style={{
                    backgroundColor: "var(--av-surface)",
                    borderColor: "var(--av-border)",
                  }}
                >
                  {CAMERA_VIEWS.map((view) => (
                    <button
                      key={view}
                      type="button"
                      onClick={() => s.setCameraView(view)}
                      className="rounded px-2 py-0.5 text-[10px] font-semibold uppercase"
                      style={{
                        backgroundColor:
                          s.cameraView === view
                            ? "var(--av-blue)"
                            : "transparent",
                        color:
                          s.cameraView === view
                            ? "#FFFFFF"
                            : "var(--av-text-muted)",
                      }}
                    >
                      {view}
                    </button>
                  ))}
                </div>
              </ClinicalAvatarStage>
            </div>

            {/* Bottom stage control bar */}
            <div
              className="flex flex-wrap items-center justify-between gap-2 border-t px-4 py-2.5"
              style={{
                backgroundColor: "var(--av-surface)",
                borderColor: "var(--av-border)",
              }}
            >
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={s.toggleMuted}
                  disabled={!s.isConnected}
                  className="inline-flex items-center gap-1.5 rounded-md border px-3 py-1.5 text-xs font-semibold disabled:opacity-50"
                  style={{
                    backgroundColor: s.isMuted
                      ? "var(--av-danger-soft)"
                      : "var(--av-mint-soft)",
                    borderColor: s.isMuted
                      ? "var(--av-danger-border)"
                      : "var(--av-mint-border)",
                    color: s.isMuted ? "var(--av-danger)" : "var(--av-mint)",
                  }}
                >
                  {s.isMuted ? (
                    <>
                      <MicOff className="h-3.5 w-3.5" />
                      Muted (Hold Space PTT)
                    </>
                  ) : (
                    <>
                      <Mic className="h-3.5 w-3.5" />
                      Mic Live
                    </>
                  )}
                </button>
                {s.isPttActive && (
                  <ClinicalBadge tone="mint">PTT Active</ClinicalBadge>
                )}
              </div>

              <div className="flex items-center gap-1">
                {GESTURE_CONTROLS.map((g) => (
                  <button
                    key={g.id}
                    type="button"
                    onClick={() => s.triggerGesture(g.id)}
                    className="rounded border px-2 py-1 text-[11px] font-medium"
                    style={{
                      backgroundColor: "var(--av-surface-subtle)",
                      borderColor: "var(--av-border)",
                      color: "var(--av-text-muted)",
                    }}
                  >
                    {g.label}
                  </button>
                ))}
              </div>
            </div>
          </div>
        )}
        renderTranscript={(s) => (
          <div
            className="flex h-full flex-col border-l"
            style={{
              backgroundColor: "var(--av-surface)",
              borderColor: "var(--av-border)",
            }}
          >
            <div
              className="flex items-center justify-between border-b px-4 py-3"
              style={{ borderColor: "var(--av-border)" }}
            >
              <SectionMicroLabel>
                Live Transcript ({s.transcript.length}, final{" "}
                {s.transcript.filter((t) => t.isFinal).length})
              </SectionMicroLabel>
              <button
                type="button"
                data-testid="download-transcript"
                disabled={!s.transcript.some((t) => t.isFinal)}
                onClick={handleDownloadTranscript}
                className="rounded border px-2 py-0.5 text-[11px] font-medium disabled:opacity-45"
                style={{
                  backgroundColor: "var(--av-surface-subtle)",
                  borderColor: "var(--av-border)",
                }}
              >
                Export final
              </button>
              <span
                className="inline-flex items-center gap-1 text-[11px]"
                style={{ color: "var(--av-text-muted)" }}
              >
                <RefreshCw className="h-3 w-3" />
                Session #{s.sessionGeneration}
              </span>
            </div>

            <div className="flex-1 space-y-2.5 overflow-y-auto p-4">
              {s.transcript.length === 0 ? (
                <div
                  className="rounded-lg border border-dashed p-4 text-center text-xs"
                  style={{
                    borderColor: "var(--av-border)",
                    color: "var(--av-text-muted)",
                  }}
                >
                  No transcript turns yet. Start the session and speak or send a
                  quick clinical question below.
                </div>
              ) : (
                s.transcript.map((entry) => {
                  const isStudent = entry.speaker === "student";
                  return (
                    <div
                      key={entry.id}
                      className="rounded-lg border px-3 py-2 text-xs"
                      style={{
                        backgroundColor: isStudent
                          ? "var(--av-blue-soft)"
                          : "var(--av-surface-subtle)",
                        borderColor: isStudent
                          ? "var(--av-blue-border)"
                          : "var(--av-border)",
                      }}
                    >
                      <div className="mb-1 flex items-center justify-between text-[10px] font-semibold uppercase tracking-wider">
                        <span
                          style={{
                            color: isStudent
                              ? "var(--av-blue)"
                              : "var(--av-mint)",
                          }}
                        >
                          {isStudent ? "Clinician" : "Patient"}
                        </span>
                        <span style={{ color: "var(--av-text-muted)" }}>
                          {entry.source}
                        </span>
                      </div>
                      <p className="leading-relaxed">{entry.text}</p>
                    </div>
                  );
                })
              )}
            </div>

            {/* Quick prompts + text fallback */}
            <div
              className="space-y-2 border-t p-3"
              style={{ borderColor: "var(--av-border)" }}
            >
              <div className="flex flex-wrap gap-1.5">
                {QUICK_QUESTIONS.map((q) => (
                  <button
                    key={q}
                    type="button"
                    disabled={!s.isConnected}
                    onClick={() => void handleSendText(q)}
                    className="rounded border px-2 py-1 text-left text-[11px] transition-colors disabled:opacity-45"
                    style={{
                      backgroundColor: "var(--av-surface-subtle)",
                      borderColor: "var(--av-border)",
                      color: "var(--av-text-muted)",
                    }}
                  >
                    {q}
                  </button>
                ))}
              </div>

              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  void handleSendText(textInput);
                }}
                className="flex items-center gap-2"
              >
                <input
                  type="text"
                  value={textInput}
                  onChange={(e) => setTextInput(e.target.value)}
                  placeholder={
                    s.isConnected
                      ? "Type clinical question..."
                      : "Start session to send text..."
                  }
                  disabled={!s.isConnected}
                  className="h-8 flex-1 rounded-[2px] border px-2.5 text-xs outline-none focus:border-[#C2F038] disabled:opacity-50"
                  style={{
                    backgroundColor: "var(--av-bg)",
                    borderColor: "var(--av-border)",
                    color: "var(--av-text)",
                  }}
                />
                <button
                  type="submit"
                  disabled={!s.isConnected || !textInput.trim()}
                  aria-label="Send message"
                  className="inline-flex h-8 w-8 items-center justify-center rounded-full text-[#0B0E11] disabled:opacity-45"
                  style={{ backgroundColor: "var(--av-blue)" }}
                >
                  <Send className="h-3.5 w-3.5" />
                </button>
              </form>
            </div>
          </div>
        )}
      />
    </div>
  );
}
