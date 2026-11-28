"use client";

import React, { useMemo, useState } from "react";
import { CheckCircle2, Sparkles } from "lucide-react";
import type { MedicalFactCategory, NewCaseRow } from "@/db/schema";
import {
  ClinicalBadge,
  SectionMicroLabel,
  SegmentedControl,
} from "./AveliosPrimitives";

export type AnamneseTab =
  | "anamnese"
  | "vorstellungsgrund"
  | "vorerkrankungen"
  | "medikamente";

export type FactAnswerState = "ja" | "nein" | "offen";

const ANAMNESE_TABS: { id: AnamneseTab; label: string }[] = [
  { id: "anamnese", label: "Anamnese" },
  { id: "vorstellungsgrund", label: "Vorstellungsgrund" },
  { id: "vorerkrankungen", label: "Vorerkrankungen" },
  { id: "medikamente", label: "Medikamente" },
];

const CATEGORY_LABELS: Record<MedicalFactCategory, string> = {
  chief_complaint: "Leitsymptom",
  hpi: "Beginn / Verlauf",
  ros: "Begleitsymptome",
  red_flag: "Red Flag",
  pmh: "Vorerkrankungen",
  medications: "Medikation",
  allergies: "Allergien",
  social_history: "Sozialanamnese",
  family_history: "Familienanamnese",
};

const TAB_CATEGORIES: Record<AnamneseTab, MedicalFactCategory[] | null> = {
  anamnese: null,
  vorstellungsgrund: ["chief_complaint", "hpi", "ros", "red_flag"],
  vorerkrankungen: ["pmh", "family_history", "social_history"],
  medikamente: ["medications", "allergies"],
};

const ANSWER_OPTIONS = [
  { value: "ja" as const, label: "Ja" },
  { value: "nein" as const, label: "Nein" },
  { value: "offen" as const, label: "Offen" },
] as const;

interface AnamnesePanelProps {
  selectedCase?: NewCaseRow;
  transcriptText: string;
  isSessionActive: boolean;
}

export function AnamnesePanel({
  selectedCase,
  transcriptText,
  isSessionActive,
}: AnamnesePanelProps) {
  const [activeTab, setActiveTab] = useState<AnamneseTab>("anamnese");
  const [manualStates, setManualStates] = useState<
    Record<string, FactAnswerState>
  >({});

  const facts = useMemo(
    () => selectedCase?.medicalTruth.facts ?? [],
    [selectedCase]
  );

  const detectedFactIds = useMemo(() => {
    const set = new Set<string>();
    const lower = transcriptText.toLowerCase();
    if (!lower.trim()) return set;

    for (const fact of facts) {
      const tokens = `${fact.label} ${fact.layDescription}`
        .toLowerCase()
        .split(/[^a-zäöüß0-9]+/i)
        .filter((t) => t.length >= 4);
      const matches = tokens.filter((t) => lower.includes(t));
      if (matches.length >= 2) {
        set.add(fact.id);
      }
    }
    return set;
  }, [facts, transcriptText]);

  const visibleFacts = useMemo(() => {
    const allowed = TAB_CATEGORIES[activeTab];
    if (!allowed) return facts;
    return facts.filter((f) => allowed.includes(f.category));
  }, [activeTab, facts]);

  const detectedEntities = useMemo(() => {
    const labels = facts
      .filter((f) => detectedFactIds.has(f.id) || manualStates[f.id] === "ja")
      .map((f) => f.label);
    if (labels.length > 0) return labels.slice(0, 4);
    if (selectedCase?.medicalTruth.chiefComplaint) {
      return [selectedCase.medicalTruth.chiefComplaint];
    }
    return [];
  }, [facts, detectedFactIds, manualStates, selectedCase]);

  const resolvedCount = useMemo(() => {
    return facts.filter((f) => {
      const state =
        manualStates[f.id] ?? (detectedFactIds.has(f.id) ? "ja" : "offen");
      return state !== "offen";
    }).length;
  }, [facts, manualStates, detectedFactIds]);

  return (
    <aside
      className="flex flex-col h-full min-h-0"
      style={{ backgroundColor: "var(--av-surface)" }}
    >
      {/* Section Header & Left-Aligned Vertical Navigation List */}
      <div
        className="px-5 pt-4 pb-3 border-b space-y-2.5 shrink-0"
        style={{ borderColor: "var(--av-border)" }}
      >
        <div className="flex items-center justify-between gap-2">
          <SectionMicroLabel>ÄRZTLICHE AUFNAHME</SectionMicroLabel>
          <span
            className="text-[11px] font-mono tabular-nums"
            style={{ color: "var(--av-text-muted)" }}
          >
            {resolvedCount}/{facts.length} erfasst
          </span>
        </div>

        <nav className="flex flex-col gap-0.5" aria-label="Anamnese Bereiche">
          {ANAMNESE_TABS.map((tab) => {
            const active = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setActiveTab(tab.id)}
                style={{
                  backgroundColor: active
                    ? "var(--av-surface-subtle)"
                    : "transparent",
                  color: active ? "var(--av-text)" : "var(--av-text-muted)",
                }}
                className={`text-left px-3 py-1.5 rounded-[2px] text-xs transition-colors cursor-pointer ${
                  active ? "font-medium" : "font-normal hover:opacity-80"
                }`}
              >
                {tab.label}
              </button>
            );
          })}
        </nav>
      </div>

      {/* Clean Fact Rows without heavy card borders */}
      <div
        className="flex-1 min-h-0 overflow-y-auto divide-y"
        style={{ borderColor: "var(--av-border)" }}
      >
        {visibleFacts.length === 0 ? (
          <div
            className="p-5 text-xs text-center"
            style={{ color: "var(--av-text-muted)" }}
          >
            Keine Einträge in diesem Abschnitt.
          </div>
        ) : (
          visibleFacts.map((fact) => {
            const isAutoDetected = detectedFactIds.has(fact.id);
            const currentValue: FactAnswerState =
              manualStates[fact.id] ?? (isAutoDetected ? "ja" : "offen");

            return (
              <div
                key={fact.id}
                className="px-5 py-3.5 space-y-2 transition-colors"
                style={{ borderColor: "var(--av-border)" }}
              >
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-1.5 flex-wrap">
                    <span
                      className="text-[11px] font-semibold uppercase tracking-wider"
                      style={{ color: "var(--av-label)" }}
                    >
                      {CATEGORY_LABELS[fact.category] ?? fact.category}
                    </span>
                    {fact.isCritical && (
                      <ClinicalBadge tone="danger">Kritisch</ClinicalBadge>
                    )}
                    {isAutoDetected && (
                      <span
                        className="inline-flex items-center gap-1 text-[10px] font-semibold"
                        style={{ color: "var(--av-mint)" }}
                      >
                        <CheckCircle2 className="h-3 w-3" />
                        Erkannt
                      </span>
                    )}
                  </div>
                  <span
                    className="text-[10px] font-mono tabular-nums"
                    style={{ color: "var(--av-label)" }}
                  >
                    {fact.points} Pkt.
                  </span>
                </div>

                <p
                  className="text-[13px] font-medium leading-snug"
                  style={{ color: "var(--av-text)" }}
                >
                  {fact.label}
                </p>

                <p
                  className="text-xs leading-relaxed"
                  style={{ color: "var(--av-text-muted)" }}
                >
                  {fact.layDescription}
                </p>

                <div className="pt-0.5">
                  <SegmentedControl
                    options={ANSWER_OPTIONS}
                    value={currentValue}
                    size="xs"
                    onChange={(next) =>
                      setManualStates((prev) => ({
                        ...prev,
                        [fact.id]: next,
                      }))
                    }
                  />
                </div>
              </div>
            );
          })
        )}
      </div>

      {/* Bottom Analysieren... Card */}
      <div
        className="p-4 border-t shrink-0"
        style={{
          borderColor: "var(--av-border)",
          backgroundColor: "var(--av-bg)",
        }}
      >
        <div
          className="rounded-none border p-3.5 space-y-2"
          style={{
            backgroundColor: "var(--av-surface-subtle)",
            borderColor: "var(--av-border)",
          }}
        >
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <Sparkles
                className="h-3.5 w-3.5"
                style={{ color: "var(--av-mint)" }}
              />
              <span
                className="text-xs font-semibold tracking-tight"
                style={{ color: "var(--av-text)" }}
              >
                {isSessionActive ? "Analysieren..." : "Klinische Extraktion"}
              </span>
            </div>
            <span
              className="h-2 w-2 rounded-full"
              style={{
                backgroundColor: isSessionActive
                  ? "var(--av-mint)"
                  : "var(--av-label)",
              }}
            />
          </div>

          {detectedEntities.length > 0 ? (
            <p className="text-xs leading-relaxed" style={{ color: "var(--av-text-muted)" }}>
              <span className="font-semibold" style={{ color: "var(--av-mint)" }}>
                Erkannt:
              </span>{" "}
              <span style={{ color: "var(--av-mint)" }}>
                „{detectedEntities.join(" · ")}“
              </span>
            </p>
          ) : (
            <p className="text-[11px]" style={{ color: "var(--av-text-muted)" }}>
              Wartet auf Patientenaussagen zur automatischen Symptom-Extraktion.
            </p>
          )}
        </div>
      </div>
    </aside>
  );
}
