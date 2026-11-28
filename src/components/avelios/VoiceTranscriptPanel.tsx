"use client";

import React, { useEffect, useRef } from "react";
import { AudioWaveform, ChevronRight, Trash2 } from "lucide-react";
import type { VoiceEmotion } from "@/modules/voice";
import { ClinicalBadge, type ClinicalBadgeTone } from "./AveliosPrimitives";

export type TranscriptLogEntry =
  | {
      kind: "transcript";
      id: string;
      speaker: "student" | "patient";
      text: string;
      isFinal: boolean;
      source: "voice" | "text";
      timestamp: number;
    }
  | {
      kind: "emotion";
      id: string;
      emotion: VoiceEmotion;
      reason?: string;
      timestamp: number;
    };

const EMOTION_TONES: Record<VoiceEmotion, ClinicalBadgeTone> = {
  calm: "mint",
  anxious: "warning",
  defensive: "warning",
  in_pain: "danger",
  relieved: "blue",
};

const SYMPTOM_HIGHLIGHT_RE =
  /(brustschmerz\w*|atemnot|schwindel|übelkeit|schweiß\w*|druckgefühl|schmerz\w*|chest pain|tightness|shortness of breath|dizzy|nausea|sweat\w*|pain)/gi;

function highlightClinicalSymptoms(text: string): React.ReactNode {
  const parts = text.split(SYMPTOM_HIGHLIGHT_RE);
  if (parts.length === 1) return text;
  return parts.map((part, idx) => {
    if (idx % 2 === 1) {
      return (
        <span
          key={idx}
          className="font-medium"
          style={{ color: "var(--av-mint)" }}
        >
          {part}
        </span>
      );
    }
    return <React.Fragment key={idx}>{part}</React.Fragment>;
  });
}

function formatClock(ts: number): string {
  return new Date(ts).toLocaleTimeString("de-DE", {
    hour12: false,
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
  });
}

interface VoiceTranscriptPanelProps {
  entries: TranscriptLogEntry[];
  formattedDuration: string;
  isRecording: boolean;
  isConnecting: boolean;
  isPatientSpeaking?: boolean;
  quickPrompts: readonly string[];
  customUtterance: string;
  onCustomUtteranceChange: (val: string) => void;
  onSendUtterance: (text: string) => void;
  onClearLogs: () => void;
}

export function VoiceTranscriptPanel({
  entries,
  formattedDuration,
  isRecording,
  isConnecting,
  isPatientSpeaking = false,
  quickPrompts,
  customUtterance,
  onCustomUtteranceChange,
  onSendUtterance,
  onClearLogs,
}: VoiceTranscriptPanelProps) {
  const endRef = useRef<HTMLDivElement | null>(null);
  const hasLivePatientTranscript = entries.some(
    (entry) =>
      entry.kind === "transcript" &&
      entry.speaker === "patient" &&
      !entry.isFinal
  );
  const showSpeakingPlaceholder =
    isPatientSpeaking && !hasLivePatientTranscript;

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [entries.length, showSpeakingPlaceholder]);

  return (
    <section
      className="flex flex-col h-full min-h-0"
      style={{ backgroundColor: "var(--av-surface)" }}
    >
      {/* Clean Header: Waveform icon + Avelios Voice AI | Red live dot + MM:SS */}
      <div
        className="px-5 h-12 border-b flex items-center justify-between gap-2 shrink-0"
        style={{ borderColor: "var(--av-border)" }}
      >
        <div className="flex items-center gap-2 min-w-0">
          <AudioWaveform
            className="h-4 w-4 shrink-0"
            style={{ color: "var(--av-blue)" }}
          />
          <h2
            className="text-sm font-semibold tracking-[-0.02em] truncate"
            style={{ color: "var(--av-text)", fontFamily: "var(--font-heading)" }}
          >
            Avelios Voice AI
          </h2>
        </div>

        <div className="flex items-center gap-3 shrink-0">
          <div
            className="inline-flex items-center gap-1.5 text-xs font-mono tabular-nums"
            style={{ color: "var(--av-text)" }}
          >
            <span
              className="h-2 w-2 rounded-full"
              style={{
                backgroundColor: isRecording
                  ? "var(--av-danger)"
                  : "var(--av-label)",
              }}
            />
            <span>{formattedDuration}</span>
          </div>

          <button
            type="button"
            onClick={onClearLogs}
            title="Protokoll leeren"
            style={{ color: "var(--av-text-muted)" }}
            className="h-7 w-7 inline-flex items-center justify-center rounded-full transition-opacity hover:opacity-75 cursor-pointer"
          >
            <Trash2 className="h-3.5 w-3.5" />
          </button>
        </div>
      </div>

      {/* Vertical Timeline Transcript */}
      <div className="flex-1 min-h-0 overflow-y-auto p-5">
        {entries.length === 0 && !showSpeakingPlaceholder ? (
          <div className="h-full flex flex-col items-center justify-center text-center px-6 py-10">
            <AudioWaveform
              className="h-5 w-5 mb-2"
              style={{ color: "var(--av-label)" }}
            />
            <p className="text-xs font-medium" style={{ color: "var(--av-text)" }}>
              Live-Transkript bereit
            </p>
            <p
              className="text-[11px] mt-1 max-w-[260px]"
              style={{ color: "var(--av-text-muted)" }}
            >
              Starten Sie eine Sitzung, nutzen Sie die Schnellfragen oder
              aktivieren Sie Auto-Doctor.
            </p>
          </div>
        ) : (
          <div className="relative pl-5 space-y-4">
            {/* Thin 1px vertical timeline line */}
            <div
              className="absolute left-[5px] top-1.5 bottom-1.5 w-px"
              style={{ backgroundColor: "var(--av-border)" }}
            />

            {entries.map((entry) => {
              if (entry.kind === "emotion") {
                return (
                  <div key={entry.id} className="relative flex items-center gap-2 text-[11px]">
                    <span
                      className="absolute -left-[19px] h-2 w-2 rounded-full"
                      style={{ backgroundColor: "var(--av-label)" }}
                    />
                    <span
                      className="font-mono tabular-nums"
                      style={{ color: "var(--av-label)" }}
                    >
                      {formatClock(entry.timestamp)}
                    </span>
                    <ClinicalBadge tone={EMOTION_TONES[entry.emotion]}>
                      {entry.emotion}
                    </ClinicalBadge>
                    {entry.reason && (
                      <span
                        className="truncate"
                        style={{ color: "var(--av-text-muted)" }}
                      >
                        {entry.reason}
                      </span>
                    )}
                  </div>
                );
              }

              const isDoctor = entry.speaker === "student";
              return (
                <div key={entry.id} className="relative space-y-1">
                  <span
                    className="absolute -left-[19px] top-1.5 h-2.5 w-2.5 rounded-full"
                    style={{
                      backgroundColor: isDoctor
                        ? "var(--av-blue)"
                        : "var(--av-mint)",
                    }}
                  />
                  <div className="flex items-center justify-between gap-2 text-[11px]">
                    <div className="flex items-center gap-1.5">
                      <span
                        className="font-semibold tracking-tight"
                        style={{
                          color: isDoctor ? "var(--av-blue)" : "var(--av-mint)",
                        }}
                      >
                        {isDoctor ? "Ärztin / Arzt" : "Patient"}
                      </span>
                      <span
                        className="font-mono text-[10px]"
                        style={{ color: "var(--av-label)" }}
                      >
                        {!entry.isFinal ? "· live" : ""}
                      </span>
                    </div>
                    <span
                      className="font-mono text-[10px] tabular-nums"
                      style={{ color: "var(--av-label)" }}
                    >
                      {formatClock(entry.timestamp)}
                    </span>
                  </div>
                  <p
                    className="text-[13px] leading-relaxed whitespace-pre-wrap"
                    style={{ color: "var(--av-text)" }}
                  >
                    {highlightClinicalSymptoms(entry.text)}
                  </p>
                </div>
              );
            })}
            {showSpeakingPlaceholder && (
              <div
                className="relative space-y-1 opacity-75"
                aria-live="polite"
              >
                <span
                  className="absolute -left-[19px] top-1.5 h-2.5 w-2.5 rounded-full animate-pulse"
                  style={{ backgroundColor: "var(--av-mint)" }}
                />
                <div className="flex items-center justify-between gap-2 text-[11px]">
                  <div className="flex items-center gap-1.5">
                    <span
                      className="font-semibold tracking-tight"
                      style={{ color: "var(--av-mint)" }}
                    >
                      Patient
                    </span>
                    <span
                      className="font-mono text-[10px]"
                      style={{ color: "var(--av-label)" }}
                    >
                      · live
                    </span>
                  </div>
                </div>
                <p
                  className="text-[13px] leading-relaxed"
                  style={{ color: "var(--av-text-muted)" }}
                >
                  ...
                </p>
              </div>
            )}
            <div ref={endRef} />
          </div>
        )}
      </div>

      {/* Quick Prompts & Input Footer */}
      <div
        className="p-4 border-t space-y-3 shrink-0"
        style={{
          borderColor: "var(--av-border)",
          backgroundColor: "var(--av-bg)",
        }}
      >
        <div className="flex flex-wrap gap-1.5">
          {quickPrompts.map((pill) => (
            <button
              key={pill}
              type="button"
              disabled={isConnecting}
              onClick={() => onSendUtterance(pill)}
              style={{
                backgroundColor: "var(--av-surface-subtle)",
                color: "var(--av-text-muted)",
              }}
              className="text-left px-2.5 py-1 rounded-full text-[11px] leading-tight transition-opacity hover:opacity-85 disabled:opacity-50 cursor-pointer truncate max-w-full"
              title={pill}
            >
              {pill}
            </button>
          ))}
        </div>

        <form
          onSubmit={(e) => {
            e.preventDefault();
            const val = customUtterance.trim();
            if (!val) return;
            onCustomUtteranceChange("");
            onSendUtterance(val);
          }}
          className="flex items-center gap-2"
        >
          <input
            type="text"
            value={customUtterance}
            onChange={(e) => onCustomUtteranceChange(e.target.value)}
            placeholder="Frage an den Patienten eingeben..."
            style={{
              backgroundColor: "var(--av-surface-subtle)",
              borderColor: "var(--av-border)",
              color: "var(--av-text)",
            }}
            className="flex-1 h-9 rounded-[2px] border px-3 text-xs outline-none focus:border-[#C2F038]"
          />
          <button
            type="submit"
            disabled={!customUtterance.trim() || isConnecting}
            className="h-9 px-3.5 rounded-full bg-[#C2F038] hover:bg-[#D1F75E] text-[#0B0E11] text-xs font-medium inline-flex items-center gap-1 disabled:opacity-40 cursor-pointer transition-colors"
          >
            <span>Senden</span>
            <ChevronRight className="h-3.5 w-3.5" />
          </button>
        </form>
      </div>
    </section>
  );
}
