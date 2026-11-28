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
    <div className={cn("flex flex-col", className)}>
      {/* Mode Switcher */}
      <div className={cn("flex justify-center", isLg ? "mb-4" : "mb-3")}>
        <div
          role="tablist"
          aria-label="Communication mode"
          className={cn(
            "inline-grid grid-cols-2 border border-border bg-surface-muted",
            isLg ? "rounded-2xl p-1 text-sm" : "rounded-xl p-0.5 text-xs"
          )}
        >
          <button
            type="button"
            role="tab"
            aria-selected={mode === "talk"}
            onClick={() => onModeChange("talk")}
            className={cn(
              "inline-flex items-center justify-center font-medium transition-colors",
              isLg ? "gap-2 rounded-xl px-7 py-2" : "gap-1.5 rounded-lg px-4 py-1.5",
              mode === "talk"
                ? "bg-surface text-foreground shadow-subtle dark:bg-surface-elevated dark:text-primary"
                : "text-muted hover:text-foreground"
            )}
          >
            <Mic className={cn("text-primary", isLg ? "h-4 w-4" : "h-3.5 w-3.5")} />
            Talk
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={mode === "write"}
            onClick={() => onModeChange("write")}
            className={cn(
              "inline-flex items-center justify-center font-medium transition-colors",
              isLg ? "gap-2 rounded-xl px-7 py-2" : "gap-1.5 rounded-lg px-4 py-1.5",
              mode === "write"
                ? "bg-surface text-foreground shadow-subtle dark:bg-surface-elevated dark:text-primary"
                : "text-muted hover:text-foreground"
            )}
          >
            <MessageSquare
              className={cn("text-secondary", isLg ? "h-4 w-4" : "h-3.5 w-3.5")}
            />
            Write
          </button>
        </div>
      </div>

      {/* Talk Controls */}
      {mode === "talk" && (
        <div className={cn("flex flex-col items-center", isLg ? "gap-3 py-1" : "gap-2")}>
          <button
            type="button"
            onClick={onToggleListening}
            disabled={isBusy}
            aria-label={
              isListening ? "Stop listening and send" : "Start speaking"
            }
            className={cn(
              "flex items-center justify-center rounded-full border transition-all disabled:opacity-50",
              isLg ? "h-20 w-20" : "h-14 w-14",
              isListening
                ? "scale-105 border-secondary bg-secondary text-secondary-foreground shadow-[0_0_24px_rgba(77,169,255,0.4)]"
                : "border-primary/40 bg-primary text-primary-foreground shadow-subtle hover:bg-primary-hover"
            )}
          >
            {isListening ? (
              <MicOff className={isLg ? "h-7 w-7" : "h-5 w-5"} />
            ) : (
              <Mic className={isLg ? "h-7 w-7" : "h-5 w-5"} />
            )}
          </button>

          <p className={cn("text-center text-muted", isLg ? "text-sm" : "text-[11px]")}>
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
          className={cn("flex items-center", isLg ? "gap-3" : "gap-2")}
        >
          <input
            type="text"
            value={draftText}
            onChange={(e) => onDraftChange(e.target.value)}
            placeholder={placeholder}
            disabled={isBusy}
            className={cn(
              "flex-1 border border-border bg-surface text-foreground placeholder:text-muted focus:border-primary focus:outline-none disabled:opacity-60",
              isLg
                ? "rounded-2xl px-4 py-3.5 text-sm"
                : "rounded-xl px-3.5 py-2.5 text-xs"
            )}
          />
          <Button
            type="submit"
            size={isLg ? "lg" : "icon"}
            disabled={!draftText.trim() || isBusy}
            aria-label="Send message"
            className={isLg ? "rounded-2xl px-5" : undefined}
          >
            <Send className="h-4 w-4" />
            {isLg && <span>Send</span>}
          </Button>
        </form>
      )}
    </div>
  );
}
