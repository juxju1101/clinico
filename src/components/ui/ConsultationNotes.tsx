"use client";

import { useEffect } from "react";
import { NotebookPen, Trash2, X } from "lucide-react";
import { cn } from "@/lib/utils";
import { Button } from "./Button";
import { Panel } from "./Panel";

export interface ConsultationNotesPanelProps {
  notes: string;
  onChange: (value: string) => void;
  patientName?: string;
  className?: string;
}

export function ConsultationNotesPanel({
  notes,
  onChange,
  patientName,
  className,
}: ConsultationNotesPanelProps) {
  return (
    <Panel className={cn("flex flex-col gap-3 p-5", className)}>
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <NotebookPen className="h-4 w-4 text-primary" />
          <span className="font-mono text-xs uppercase tracking-wider text-secondary">
            Personal Notes
          </span>
        </div>

        <div className="flex items-center gap-2">
          <span className="font-mono text-[11px] text-muted">
            {notes.length > 0 ? `${notes.length} chars` : "Private scratchpad"}
          </span>
          {notes.length > 0 && (
            <button
              type="button"
              onClick={() => onChange("")}
              aria-label="Clear notes"
              title="Clear notes"
              className="inline-flex h-6 w-6 items-center justify-center rounded-md border border-border bg-surface-muted/50 text-muted transition-colors hover:border-primary hover:text-foreground"
            >
              <Trash2 className="h-3 w-3" />
            </button>
          )}
        </div>
      </div>

      <textarea
        value={notes}
        onChange={(e) => onChange(e.target.value)}
        aria-label={
          patientName
            ? `Personal clinical notes for ${patientName}`
            : "Personal clinical notes"
        }
        placeholder="Jot down symptoms, red flags, differential diagnoses, or next questions…"
        rows={4}
        className="w-full resize-none rounded-xl border border-border bg-surface-muted/40 px-3.5 py-2.5 text-sm leading-relaxed text-foreground placeholder:text-muted focus:border-primary focus:outline-none"
      />
    </Panel>
  );
}

export interface ConsultationNotesModalProps {
  open: boolean;
  onClose: () => void;
  notes: string;
  onChange: (value: string) => void;
  patientName: string;
}

export function ConsultationNotesModal({
  open,
  onClose,
  notes,
  onChange,
  patientName,
}: ConsultationNotesModalProps) {
  useEffect(() => {
    if (!open) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [open, onClose]);

  if (!open) return null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={`Personal notes for ${patientName}`}
      className="fixed inset-0 z-50 flex items-center justify-center bg-background/80 p-3 backdrop-blur-sm sm:p-6"
      onClick={onClose}
    >
      <div className="w-full max-w-lg" onClick={(e) => e.stopPropagation()}>
        <Panel
          variant="elevated"
          className="flex flex-col gap-4 border-border-strong p-5 shadow-panel"
        >
          <div className="flex items-start justify-between gap-3 border-b border-border pb-3">
            <div className="flex items-center gap-2.5">
              <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-primary/40 bg-primary/10 text-primary">
                <NotebookPen className="h-4 w-4" />
              </div>
              <div>
                <span className="font-mono text-[10px] uppercase tracking-wider text-secondary">
                  Personal Notes
                </span>
                <h2 className="text-sm font-semibold text-foreground">
                  {patientName}
                </h2>
              </div>
            </div>

            <button
              type="button"
              onClick={onClose}
              aria-label="Close personal notes"
              className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-border bg-surface text-muted transition-colors hover:border-primary hover:text-foreground"
            >
              <X className="h-4 w-4" />
            </button>
          </div>

          <textarea
            value={notes}
            onChange={(e) => onChange(e.target.value)}
            aria-label={`Personal clinical notes for ${patientName}`}
            placeholder="Jot down symptoms, red flags, differential diagnoses, or next questions…"
            rows={7}
            autoFocus
            className="w-full resize-none rounded-xl border border-border bg-surface px-3.5 py-2.5 text-sm leading-relaxed text-foreground placeholder:text-muted focus:border-primary focus:outline-none"
          />

          <div className="flex items-center justify-between gap-3">
            <span className="font-mono text-[11px] text-muted">
              Saved automatically for this session
            </span>
            <div className="flex items-center gap-2">
              {notes.length > 0 && (
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => onChange("")}
                >
                  Clear
                </Button>
              )}
              <Button variant="primary" size="sm" onClick={onClose}>
                Done
              </Button>
            </div>
          </div>
        </Panel>
      </div>
    </div>
  );
}
