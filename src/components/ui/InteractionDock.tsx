"use client";

import { MessageSquare, Mic, MicOff, Send } from "lucide-react";
import { cn } from "@/lib/utils";
import { Button } from "./Button";

export type InteractionMode = "talk" | "write";

export interface InteractionDockProps {
  mode: InteractionMode;
  onModeChange: (mode: InteractionMode) => void;
  draftText: string;
  onDraftChange: (value: string) => void;
  onSendText: () => void;
  isListening: boolean;
  onToggleListening: () => void;
  isBusy?: boolean;
  voiceHint?: string | null;
  placeholder?: string;
  size?: "md" | "lg";
  className?: string;
}

export function InteractionDock({
  mode,
  onModeChange,
  draftText,
  onDraftChange,
  onSendText,
  isListening,
  onToggleListening,
  isBusy = false,
  voiceHint,
  placeholder = "Ask the patient a question…",
  size = "md",
  className,
}: InteractionDockProps) {
  const isLg = size === "lg";

  return (
    <div className={cn("flex flex-col", isLg ? "gap-4" : "gap-3", className)}>
      <div className="flex items-center justify-between gap-3">
        {/* Talk | Write Pill Switcher */}
        <div
          role="tablist"
          aria-label="Communication mode"
          className="inline-grid grid-cols-2 rounded-full border border-[var(--border-input)] bg-[var(--bg-canvas)] p-1 text-xs"
        >
          <button
            type="button"
            role="tab"
            aria-selected={mode === "talk"}
            onClick={() => onModeChange("talk")}
            className={cn(
              "inline-flex items-center justify-center rounded-full font-medium transition-colors",
              isLg ? "gap-2 px-5 py-1.5" : "gap-1.5 px-3.5 py-1",
              mode === "talk"
                ? "bg-[var(--accent-primary)] text-[var(--text-on-accent)]"
                : "text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
            )}
          >
            <Mic className={isLg ? "h-3.5 w-3.5" : "h-3 w-3"} />
            Talk
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={mode === "write"}
            onClick={() => onModeChange("write")}
            className={cn(
              "inline-flex items-center justify-center rounded-full font-medium transition-colors",
              isLg ? "gap-2 px-5 py-1.5" : "gap-1.5 px-3.5 py-1",
              mode === "write"
                ? "bg-[var(--accent-primary)] text-[var(--text-on-accent)]"
                : "text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
            )}
          >
            <MessageSquare className={isLg ? "h-3.5 w-3.5" : "h-3 w-3"} />
            Write
          </button>
        </div>

        <span className="hidden font-mono text-xs uppercase tracking-[0.12em] text-[var(--text-muted)] sm:inline">
          {mode === "talk" ? "Voice stream" : "Text input"}
        </span>
      </div>

      {/* Talk Controls */}
      {mode === "talk" && (
        <div className="flex items-center justify-between gap-4">
          <div className="flex min-w-0 items-center gap-3.5">
            <button
              type="button"
              onClick={onToggleListening}
              disabled={isBusy}
              aria-label={
                isListening ? "Stop listening and send" : "Start speaking"
              }
              className={cn(
                "flex shrink-0 items-center justify-center rounded-full border transition-colors disabled:opacity-45",
                isLg ? "h-11 w-11" : "h-10 w-10",
                isListening
                  ? "border-[var(--accent-primary)] bg-[var(--bg-surface-elevated)] text-[var(--accent-primary)]"
                  : "border-transparent bg-[var(--accent-primary)] text-[var(--text-on-accent)] hover:bg-[var(--accent-primary-hover)]"
              )}
            >
              {isListening ? (
                <MicOff className="h-4 w-4" />
              ) : (
                <Mic className="h-4 w-4" />
              )}
            </button>

            <div className="min-w-0">
              <div className="flex items-center gap-2 font-mono text-xs uppercase tracking-[0.12em] text-[var(--text-secondary)]">
                <span
                  className={cn(
                    "h-[5px] w-[5px] rounded-full",
                    isListening
                      ? "bg-[var(--accent-primary)]"
                      : "bg-[var(--dot-subtle)]"
                  )}
                />
                <span>{isListening ? "Mic open" : "Standby"}</span>
              </div>
              <p className="mt-0.5 truncate text-xs leading-relaxed text-[var(--text-muted)]">
                {voiceHint ? (
                  <span className="font-medium text-[var(--text-secondary)]">
                    {voiceHint}
                  </span>
                ) : isListening ? (
                  "Listening — tap to pause"
                ) : (
                  "Tap microphone or hold spacebar to speak"
                )}
              </p>
            </div>
          </div>
        </div>
      )}

      {/* Write Controls */}
      {mode === "write" && (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            onSendText();
          }}
          className={cn("flex items-center", isLg ? "gap-3" : "gap-2")}
        >
          <input
            type="text"
            value={draftText}
            onChange={(e) => onDraftChange(e.target.value)}
            placeholder={placeholder}
            disabled={isBusy}
            className={cn(
              "flex-1 rounded-[2px] border border-[var(--border-input)] bg-[var(--bg-canvas)] text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:border-[var(--accent-primary)] focus:outline-none disabled:opacity-50",
              isLg ? "px-4 py-2.5 text-sm" : "px-3 py-2 text-[13px]"
            )}
          />
          <Button
            type="submit"
            size={isLg ? "md" : "icon"}
            disabled={!draftText.trim() || isBusy}
            aria-label="Send message"
            className={isLg ? "px-5" : undefined}
          >
            <Send className="h-4 w-4" />
            {isLg && <span>Send</span>}
          </Button>
        </form>
      )}
    </div>
  );
}
