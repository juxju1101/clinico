"use client";

import {
  Loader2,
  MessageSquare,
  Mic,
  MicOff,
  Send,
  Volume2,
  VolumeX,
} from "lucide-react";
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
  isMuted?: boolean;
  isConnecting?: boolean;
  audioEnabled?: boolean;
  onToggleAudio?: () => void;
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
  isMuted,
  isConnecting = false,
  audioEnabled = true,
  onToggleAudio,
  isBusy = false,
  voiceHint,
  placeholder = "Ask the patient a question…",
  size = "md",
  className,
}: InteractionDockProps) {
  const isLg = size === "lg";
  const micMuted = isMuted ?? !isListening;

  const statusLabel = isConnecting
    ? "Connecting"
    : micMuted
      ? "Mic muted"
      : "Mic live";

  const statusDetail = voiceHint
    ? voiceHint
    : isConnecting
      ? "Connecting voice…"
      : micMuted
        ? "Mic muted · Tap Unmute or hold Space"
        : "Mic live · Speak naturally";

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
        <div className="flex flex-col gap-2.5 sm:flex-row sm:items-center sm:justify-between sm:gap-4">
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onToggleListening}
              disabled={isBusy || isConnecting}
              aria-pressed={isConnecting ? undefined : micMuted}
              aria-label={
                isConnecting
                  ? "Connecting microphone"
                  : micMuted
                    ? "Unmute microphone"
                    : "Mute microphone"
              }
              className={cn(
                "inline-flex shrink-0 items-center justify-center gap-2 rounded-full border font-medium transition-colors disabled:opacity-45",
                isLg ? "h-10 px-4 text-xs" : "h-9 px-3.5 text-xs",
                isConnecting
                  ? "border-[var(--border-input)] bg-[var(--bg-surface-elevated)] text-[var(--text-secondary)]"
                  : micMuted
                    ? "border-rose-500/60 bg-rose-500/12 text-rose-400 hover:border-rose-500/80"
                    : "border-[var(--accent-primary)]/60 bg-[var(--accent-primary)]/12 text-[var(--accent-primary)] hover:border-[var(--accent-primary)]"
              )}
            >
              {isConnecting ? (
                <>
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  <span>Connecting…</span>
                </>
              ) : micMuted ? (
                <>
                  <MicOff className="h-3.5 w-3.5" />
                  <span>Unmute</span>
                </>
              ) : (
                <>
                  <Mic className="h-3.5 w-3.5" />
                  <span>Mute</span>
                </>
              )}
            </button>

            {onToggleAudio && (
              <button
                type="button"
                onClick={onToggleAudio}
                aria-pressed={!audioEnabled}
                aria-label={
                  audioEnabled ? "Mute patient audio" : "Unmute patient audio"
                }
                className={cn(
                  "inline-flex shrink-0 items-center justify-center gap-1.5 rounded-full border font-medium transition-colors",
                  isLg ? "h-10 px-3.5 text-xs" : "h-9 px-3 text-xs",
                  audioEnabled
                    ? "border-[var(--border-input)] bg-[var(--bg-surface-elevated)] text-[var(--text-primary)] hover:border-[var(--border-bracket)]"
                    : "border-rose-500/50 bg-rose-500/10 text-rose-400 hover:border-rose-500/75"
                )}
              >
                {audioEnabled ? (
                  <>
                    <Volume2 className="h-3.5 w-3.5 text-[var(--text-secondary)]" />
                    <span>Speaker</span>
                  </>
                ) : (
                  <>
                    <VolumeX className="h-3.5 w-3.5" />
                    <span>Speaker muted</span>
                  </>
                )}
              </button>
            )}
          </div>

          <div className="min-w-0 sm:text-right">
            <div className="flex items-center gap-2 font-mono text-xs uppercase tracking-[0.12em] text-[var(--text-secondary)] sm:justify-end">
              <span
                className={cn(
                  "h-[5px] w-[5px] rounded-full",
                  isConnecting
                    ? "animate-pulse bg-amber-400"
                    : micMuted
                      ? "bg-rose-400"
                      : "bg-[var(--accent-primary)]"
                )}
              />
              <span>{statusLabel}</span>
            </div>
            <p className="mt-0.5 truncate text-xs leading-relaxed text-[var(--text-muted)]">
              {voiceHint ? (
                <span className="font-medium text-[var(--text-secondary)]">
                  {statusDetail}
                </span>
              ) : (
                statusDetail
              )}
            </p>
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
