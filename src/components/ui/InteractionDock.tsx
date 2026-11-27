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
  className,
}: InteractionDockProps) {
  return (
    <div className={cn("flex flex-col", className)}>
      {/* Mode Switcher */}
      <div className="mb-3 flex justify-center">
        <div
          role="tablist"
          aria-label="Communication mode"
          className="inline-grid grid-cols-2 rounded-xl border border-border bg-surface-muted p-0.5 text-xs"
        >
          <button
            type="button"
            role="tab"
            aria-selected={mode === "talk"}
            onClick={() => onModeChange("talk")}
            className={cn(
              "inline-flex items-center justify-center gap-1.5 rounded-lg px-4 py-1.5 font-medium transition-colors",
              mode === "talk"
                ? "bg-surface text-foreground shadow-subtle dark:bg-surface-elevated dark:text-primary"
                : "text-muted hover:text-foreground"
            )}
          >
            <Mic className="h-3.5 w-3.5 text-primary" />
            Talk
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={mode === "write"}
            onClick={() => onModeChange("write")}
            className={cn(
              "inline-flex items-center justify-center gap-1.5 rounded-lg px-4 py-1.5 font-medium transition-colors",
              mode === "write"
                ? "bg-surface text-foreground shadow-subtle dark:bg-surface-elevated dark:text-primary"
                : "text-muted hover:text-foreground"
            )}
          >
            <MessageSquare className="h-3.5 w-3.5 text-secondary" />
            Write
          </button>
        </div>
      </div>

      {/* Talk Controls */}
      {mode === "talk" && (
        <div className="flex flex-col items-center gap-2">
          <button
            type="button"
            onClick={onToggleListening}
            disabled={isBusy}
            aria-label={
              isListening ? "Stop listening and send" : "Start speaking"
            }
            className={cn(
              "flex h-14 w-14 items-center justify-center rounded-full border transition-all disabled:opacity-50",
              isListening
                ? "scale-105 border-secondary bg-secondary text-secondary-foreground shadow-[0_0_24px_rgba(77,169,255,0.4)]"
                : "border-primary/40 bg-primary text-primary-foreground shadow-subtle hover:bg-primary-hover"
            )}
          >
            {isListening ? (
              <MicOff className="h-5 w-5" />
            ) : (
              <Mic className="h-5 w-5" />
            )}
          </button>

          <p className="text-center text-[11px] text-muted">
            {voiceHint ? (
              <span className="font-medium text-secondary">{voiceHint}</span>
            ) : isListening ? (
              "Listening… tap again to send"
            ) : (
              "Tap microphone to speak with the patient"
            )}
          </p>
        </div>
      )}

      {/* Write Controls */}
      {mode === "write" && (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            onSendText();
          }}
          className="flex items-center gap-2"
        >
          <input
            type="text"
            value={draftText}
            onChange={(e) => onDraftChange(e.target.value)}
            placeholder={placeholder}
            disabled={isBusy}
            className="flex-1 rounded-xl border border-border bg-surface px-3.5 py-2.5 text-xs text-foreground placeholder:text-muted focus:border-primary focus:outline-none disabled:opacity-60"
          />
          <Button
            type="submit"
            size="icon"
            disabled={!draftText.trim() || isBusy}
            aria-label="Send message"
          >
            <Send className="h-4 w-4" />
          </Button>
        </form>
      )}
    </div>
  );
}
