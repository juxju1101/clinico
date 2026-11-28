"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { ClinicalBadge, SectionMicroLabel } from "@/components/avelios/AveliosPrimitives";
import type { CaseListEntry, SessionCase } from "@/modules/patient-agent/case-library";

const DEPARTMENTS = ["", "ER", "GP", "specialist"] as const;
const SEXES = ["", "female", "male", "intersex"] as const;
const RELATIONSHIPS = ["", "self", "parent", "caregiver", "guardian", "spouse_partner", "sibling", "other"] as const;

/** "a, b ; c" -> ["a", "b", "c"] style lists; empty -> undefined. */
const list = (text: string, separator: string) => {
  const items = text.split(separator).map((t) => t.trim()).filter(Boolean);
  return items.length > 0 ? items : undefined;
};

/**
 * B4.2 dev control: load a saved patient case or generate a new one, through
 * the server routes. Only the session payload and its presentation summary
 * reach the browser, never the case file.
 */
export function PatientEnginePanel({
  activeCase,
  disabled,
  onCase,
  avatarStyle = "stylized",
}: {
  activeCase: SessionCase | null;
  disabled: boolean;
  onCase: (sessionCase: SessionCase) => Promise<void>;
  /** "realistic" requests the experimental photo-based models (avatar-v2). */
  avatarStyle?: "stylized" | "realistic";
}) {
  const [cases, setCases] = useState<CaseListEntry[]>([]);
  const [invalid, setInvalid] = useState(0);
  const [selectedKey, setSelectedKey] = useState("");
  const [department, setDepartment] = useState<(typeof DEPARTMENTS)[number]>("");
  const [difficulty, setDifficulty] = useState("");
  const [mode, setMode] = useState<"student" | "teacher">("student");
  const [age, setAge] = useState("");
  const [sex, setSex] = useState<(typeof SEXES)[number]>("");
  const [behaviours, setBehaviours] = useState("");
  const [condition, setCondition] = useState("");
  const [symptoms, setSymptoms] = useState("");
  const [history, setHistory] = useState("");
  const [objectives, setObjectives] = useState("");
  const [relationship, setRelationship] = useState<(typeof RELATIONSHIPS)[number]>("");
  const [instructions, setInstructions] = useState("");
  const [busy, setBusy] = useState<"" | "load" | "generate">("");
  const [error, setError] = useState<string | null>(null);
  // Only the latest request may apply its result (no stale loads after a quicker one).
  const requestRef = useRef(0);

  const refresh = useCallback(async () => {
    const res = await fetch("/api/dev/patient-session/cases");
    if (!res.ok) return;
    const data = (await res.json()) as { cases: CaseListEntry[]; invalid: number };
    setCases(data.cases);
    setInvalid(data.invalid);
    setSelectedKey((key) => key || data.cases[0]?.key || "");
  }, []);

  useEffect(() => {
    // Initial listing; setState happens after the fetch resolves.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void refresh();
  }, [refresh]);

  const run = async (kind: "load" | "generate") => {
    const id = ++requestRef.current;
    setBusy(kind);
    setError(null);
    try {
      const res =
        kind === "load"
          ? await fetch("/api/dev/patient-session/load", {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({ key: selectedKey, avatarStyle }),
            })
          : await fetch("/api/dev/patient-session/generate", {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({
                avatarStyle,
                mode,
                ...(department ? { department } : {}),
                ...(difficulty ? { difficulty: Number(difficulty) } : {}),
                ...(age ? { age: Number(age) } : {}),
                ...(sex ? { sex } : {}),
                ...(list(behaviours, ",") ? { behaviours: list(behaviours, ",") } : {}),
                ...(mode === "teacher"
                  ? {
                      ...(condition.trim() ? { condition: condition.trim() } : {}),
                      ...(list(symptoms, ";") ? { symptoms: list(symptoms, ";") } : {}),
                      ...(list(history, ";") ? { history: list(history, ";") } : {}),
                      ...(list(objectives, ";") ? { learningObjectives: list(objectives, ";") } : {}),
                      ...(relationship ? { intervieweeRelationship: relationship } : {}),
                      ...(instructions.trim() ? { additionalInstructions: instructions.trim() } : {}),
                    }
                  : {}),
              }),
            });
      const data = await res.json();
      if (id !== requestRef.current) return;
      if (!res.ok) {
        const issues = (data.issues ?? []).map((i: { path: string; message: string }) => `${i.path}: ${i.message}`);
        setError([data.error ?? `HTTP ${res.status}`, ...issues].join("\n"));
        return;
      }
      await onCase(data as SessionCase);
      if (kind === "generate") {
        await refresh();
        setSelectedKey((data as SessionCase).key);
      }
    } catch (err) {
      if (id === requestRef.current) setError(err instanceof Error ? err.message : String(err));
    } finally {
      if (id === requestRef.current) setBusy("");
    }
  };

  const fieldStyle = { backgroundColor: "var(--av-bg)", borderColor: "var(--av-border)", color: "var(--av-text)" };
  const p = activeCase?.presentation;

  return (
    <div className="space-y-2 rounded-lg border p-3" style={{ backgroundColor: "var(--av-surface-subtle)", borderColor: "var(--av-border)" }}>
      <SectionMicroLabel>Patient Engine (PatientCaseV1)</SectionMicroLabel>

      <select
        aria-label="Saved patient case"
        value={selectedKey}
        onChange={(e) => setSelectedKey(e.target.value)}
        className="h-8 w-full rounded-md border px-2 text-xs"
        style={fieldStyle}
      >
        {cases.length === 0 && <option value="">No saved cases yet</option>}
        {cases.map((c) => (
          <option key={c.key} value={c.key}>
            {c.label}
          </option>
        ))}
      </select>
      {invalid > 0 && (
        <p className="text-[11px]" style={{ color: "var(--av-text-muted)" }}>
          {invalid} file(s) skipped: they do not validate.
        </p>
      )}
      <button
        type="button"
        disabled={disabled || busy !== "" || !selectedKey}
        onClick={() => void run("load")}
        className="w-full rounded-md px-3 py-1.5 text-xs font-semibold text-white disabled:opacity-50"
        style={{ backgroundColor: "var(--av-blue)" }}
      >
        {busy === "load" ? "Loading..." : "Load case"}
      </button>

      <div className="flex gap-1" role="radiogroup" aria-label="Generation mode">
        {(["student", "teacher"] as const).map((m) => (
          <button
            key={m}
            type="button"
            role="radio"
            aria-checked={mode === m}
            onClick={() => setMode(m)}
            className="flex-1 rounded-md border px-2 py-1 text-xs font-semibold capitalize"
            style={{
              backgroundColor: mode === m ? "var(--av-blue)" : "var(--av-surface)",
              borderColor: mode === m ? "var(--av-blue)" : "var(--av-border)",
              color: mode === m ? "#FFFFFF" : "var(--av-text-muted)",
            }}
          >
            {m}
          </button>
        ))}
      </div>

      <div className="flex gap-1.5">
        <select
          aria-label="Department"
          value={department}
          onChange={(e) => setDepartment(e.target.value as (typeof DEPARTMENTS)[number])}
          className="h-8 flex-1 rounded-md border px-2 text-xs"
          style={fieldStyle}
        >
          {DEPARTMENTS.map((d) => (
            <option key={d} value={d}>
              {d || "Any department"}
            </option>
          ))}
        </select>
        <input
          aria-label="Difficulty"
          type="number"
          min={1}
          max={10}
          placeholder="Diff"
          value={difficulty}
          onChange={(e) => setDifficulty(e.target.value)}
          className="h-8 w-16 rounded-md border px-2 text-xs"
          style={fieldStyle}
        />
      </div>
      <div className="flex gap-1.5">
        <input
          aria-label="Patient age"
          type="number"
          min={0}
          max={120}
          placeholder="Age"
          value={age}
          onChange={(e) => setAge(e.target.value)}
          className="h-8 w-16 rounded-md border px-2 text-xs"
          style={fieldStyle}
        />
        <select
          aria-label="Patient sex"
          value={sex}
          onChange={(e) => setSex(e.target.value as (typeof SEXES)[number])}
          className="h-8 flex-1 rounded-md border px-2 text-xs"
          style={fieldStyle}
        >
          {SEXES.map((x) => (
            <option key={x} value={x}>
              {x || "Any sex"}
            </option>
          ))}
        </select>
      </div>
      <input
        aria-label="Behaviours"
        placeholder="Behaviours, comma-separated (e.g. anxious, talkative)"
        value={behaviours}
        onChange={(e) => setBehaviours(e.target.value)}
        className="h-8 w-full rounded-md border px-2 text-xs"
        style={fieldStyle}
      />

      {mode === "teacher" && (
        <div className="space-y-1.5">
          <input
            aria-label="Condition"
            placeholder="Condition (e.g. community-acquired pneumonia)"
            value={condition}
            onChange={(e) => setCondition(e.target.value)}
            className="h-8 w-full rounded-md border px-2 text-xs"
            style={fieldStyle}
          />
          <input
            aria-label="Symptoms"
            placeholder="Symptoms, separated by ;"
            value={symptoms}
            onChange={(e) => setSymptoms(e.target.value)}
            className="h-8 w-full rounded-md border px-2 text-xs"
            style={fieldStyle}
          />
          <input
            aria-label="History"
            placeholder="History, separated by ;"
            value={history}
            onChange={(e) => setHistory(e.target.value)}
            className="h-8 w-full rounded-md border px-2 text-xs"
            style={fieldStyle}
          />
          <input
            aria-label="Learning objectives"
            placeholder="Learning objectives, separated by ;"
            value={objectives}
            onChange={(e) => setObjectives(e.target.value)}
            className="h-8 w-full rounded-md border px-2 text-xs"
            style={fieldStyle}
          />
          <select
            aria-label="Who is interviewed"
            value={relationship}
            onChange={(e) => setRelationship(e.target.value as (typeof RELATIONSHIPS)[number])}
            className="h-8 w-full rounded-md border px-2 text-xs"
            style={fieldStyle}
          >
            {RELATIONSHIPS.map((r) => (
              <option key={r} value={r}>
                {r ? `Interviewee: ${r.replace("_", "/")}` : "Interviewee: generator decides"}
              </option>
            ))}
          </select>
          <textarea
            aria-label="Additional instructions"
            rows={2}
            placeholder="Additional instructions (optional)"
            value={instructions}
            onChange={(e) => setInstructions(e.target.value)}
            className="w-full resize-y rounded-md border p-2 text-xs"
            style={fieldStyle}
          />
        </div>
      )}

      <button
        type="button"
        disabled={disabled || busy !== ""}
        onClick={() => void run("generate")}
        className="w-full rounded-md border px-3 py-1.5 text-xs font-semibold disabled:opacity-50"
        style={{ backgroundColor: "var(--av-surface)", borderColor: "var(--av-border)" }}
      >
        {busy === "generate" ? "Generating (up to a few minutes)..." : "Generate new case"}
      </button>

      {error && (
        <p className="whitespace-pre-wrap rounded border px-2 py-1.5 text-xs" style={{ backgroundColor: "var(--av-danger-soft)", borderColor: "var(--av-danger-border)", color: "var(--av-danger)" }}>
          {error}
        </p>
      )}

      {activeCase && p && (
        <div className="space-y-1 text-[11px]" data-testid="engine-presentation">
          <div className="font-semibold">{activeCase.label}</div>
          <div>
            Speaker: {activeCase.payload.speakerMeta.relationship}, {activeCase.payload.speakerMeta.age}
            {activeCase.payload.speakerMeta.sex ? ` ${activeCase.payload.speakerMeta.sex}` : ""}
          </div>
          <div className="flex flex-wrap items-center gap-1">
            Voice: {p.voice.gemini} / {p.voice.openai}
            <ClinicalBadge tone={p.voice.fit === "matched" ? "mint" : "warning"}>{p.voice.fit}</ClinicalBadge>
          </div>
          <div className="flex flex-wrap items-center gap-1">
            Avatar: {p.avatar.supported ? p.avatar.avatarUrl : "audio-only"}
            {!p.avatar.supported && <ClinicalBadge tone="warning">unsupported</ClinicalBadge>}
          </div>
          <div>
            Emotion: {p.emotion.baseline} → {p.emotion.voice} → {p.emotion.avatarMood}
          </div>
          {activeCase.compatibility.length > 0 && (
            <ul className="list-disc pl-4" style={{ color: "var(--av-text-muted)" }}>
              {activeCase.compatibility.map((n, i) => (
                <li key={i}>
                  {n.field} ({n.action}): {n.reason}
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
    </div>
  );
}
