"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import {
  Loader2,
  MessageSquare,
  Mic,
  MicOff,
  Send,
  SlidersHorizontal,
  Volume2,
  VolumeX,
} from "lucide-react";
import { cn } from "@/lib/utils";
import {
  calibrateAmbientMic,
  type NoiseCalibrationProfile,
} from "@/modules/voice/noiseCalibration";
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
  onCalibrateMic?: () => Promise<NoiseCalibrationProfile | void> | void;
  isBusy?: boolean;
  voiceHint?: string | null;
  placeholder?: string;
  size?: "md" | "lg";
  className?: string;
  rightActions?: React.ReactNode;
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
  onCalibrateMic,
  isBusy = false,
  voiceHint,
  placeholder = "Ask the patient a question…",
  size = "md",
  className,
  rightActions,
}: InteractionDockProps) {
  const isLg = size === "lg";
  const micMuted = Boolean(isMuted) || !isListening;

  const [isCalibrating, setIsCalibrating] = useState(false);
  const dockRef = useRef<HTMLDivElement | null>(null);
  const inputRef = useRef<HTMLInputElement | null>(null);
  const shouldRestoreFocusRef = useRef(false);
  const prevModeRef = useRef<InteractionMode>(mode);
  const wasBusyRef = useRef(isBusy);

  const focusInputSafely = useCallback(() => {
    if (typeof document === "undefined") return;
    if (document.querySelector('[role="dialog"][aria-modal="true"]')) return;
    const active = document.activeElement;
    if (
      active &&
      active !== document.body &&
      !dockRef.current?.contains(active)
    ) {
      return;
    }
    const input = inputRef.current;
    if (!input) return;
    if (document.activeElement !== input) {
      input.focus({ preventScroll: true });
    }
  }, []);

  useEffect(() => {
    const switchedToWrite =
      prevModeRef.current === "talk" && mode === "write";
    prevModeRef.current = mode;

    const finishedBusyAfterSubmit =
      wasBusyRef.current &&
      !isBusy &&
      mode === "write" &&
      shouldRestoreFocusRef.current;

    wasBusyRef.current = isBusy;

    if (switchedToWrite || finishedBusyAfterSubmit) {
      if (finishedBusyAfterSubmit) {
        shouldRestoreFocusRef.current = false;
      }
      const rafId = requestAnimationFrame(() => {
        focusInputSafely();
      });
      return () => cancelAnimationFrame(rafId);
    }
  }, [isBusy, mode, focusInputSafely]);

  const handleTextSubmit = useCallback(
    (e: React.FormEvent) => {
      e.preventDefault();
      if (isBusy || !draftText.trim()) return;
      shouldRestoreFocusRef.current = true;
      onSendText();
      requestAnimationFrame(() => focusInputSafely());
    },
    [isBusy, draftText, onSendText, focusInputSafely]
  );

  const handleCalibrate = useCallback(async () => {
    if (isCalibrating) return;
    setIsCalibrating(true);
    try {
      if (onCalibrateMic) {
        await onCalibrateMic();
      } else {
        await calibrateAmbientMic();
      }
    } catch {
      // Non-fatal: microphone remains usable with default thresholds
    } finally {
      setIsCalibrating(false);
    }
  }, [isCalibrating, onCalibrateMic]);

  return (
    <div
      ref={dockRef}
      className={cn("flex flex-col", isLg ? "gap-4" : "gap-3", className)}
    >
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
        <div className="flex flex-col gap-2.5 md:flex-row md:items-center md:justify-between md:gap-4">
          <div className="flex items-center justify-center gap-3 md:justify-start md:gap-2">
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
                "h-11 w-11 md:w-auto",
                isLg ? "md:h-10 md:px-4 md:text-xs" : "md:h-9 md:px-3.5 md:text-xs",
                isConnecting
                  ? "border-[var(--border-input)] bg-[var(--bg-surface-elevated)] text-[var(--text-secondary)]"
                  : micMuted
                    ? "border-rose-600/50 bg-rose-500/12 text-rose-700 hover:border-rose-600/80 dark:border-rose-500/60 dark:bg-rose-500/15 dark:text-rose-400 dark:hover:border-rose-500/80"
                    : "border-emerald-600/50 bg-emerald-500/12 text-emerald-700 hover:border-emerald-600/80 dark:border-emerald-500/50 dark:bg-emerald-500/12 dark:text-emerald-400 dark:hover:border-emerald-500/80"
              )}
            >
              {isConnecting ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin md:h-3.5 md:w-3.5" />
                  <span className="hidden md:inline">Connecting…</span>
                </>
              ) : micMuted ? (
                <>
                  <MicOff className="h-4 w-4 md:h-3.5 md:w-3.5" />
                  <span className="hidden md:inline">Unmute</span>
                </>
              ) : (
                <>
                  <Mic className="h-4 w-4 md:h-3.5 md:w-3.5" />
                  <span className="hidden md:inline">Mute</span>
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
                  "h-11 w-11 md:w-auto",
                  isLg ? "md:h-10 md:px-3.5 md:text-xs" : "md:h-9 md:px-3 md:text-xs",
                  audioEnabled
                    ? "border-[var(--border-input)] bg-[var(--bg-surface-elevated)] text-[var(--text-primary)] hover:border-[var(--border-bracket)]"
                    : "border-rose-600/50 bg-rose-500/12 text-rose-700 hover:border-rose-600/80 dark:border-rose-500/60 dark:bg-rose-500/15 dark:text-rose-400 dark:hover:border-rose-500/80"
                )}
              >
                {audioEnabled ? (
                  <>
                    <Volume2 className="h-4 w-4 text-[var(--text-secondary)] md:h-3.5 md:w-3.5" />
                    <span className="hidden md:inline">Speaker</span>
                  </>
                ) : (
                  <>
                    <VolumeX className="h-4 w-4 md:h-3.5 md:w-3.5" />
                    <span className="hidden md:inline">Speaker muted</span>
                  </>
                )}
              </button>
            )}

            <button
              type="button"
              onClick={() => void handleCalibrate()}
              disabled={isCalibrating}
              aria-label={
                isCalibrating
                  ? "Calibrating ambient microphone"
                  : "Calibrate ambient microphone"
              }
              title="Measure 2.5s room noise floor for adaptive mic gating"
              className={cn(
                "relative inline-flex shrink-0 items-center justify-center gap-1.5 rounded-full border font-medium transition-colors disabled:opacity-60",
                "h-11 w-11 md:w-auto",
                isLg ? "md:h-10 md:px-3.5 md:text-xs" : "md:h-9 md:px-3 md:text-xs",
                isCalibrating
                  ? "border-[var(--accent-primary)]/60 bg-[var(--accent-primary)]/10 text-[var(--accent-primary)]"
                  : "border-[var(--border-input)] bg-[var(--bg-surface-elevated)] text-[var(--text-secondary)] hover:border-[var(--border-bracket)] hover:text-[var(--text-primary)]"
              )}
            >
              {isCalibrating ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin md:h-3.5 md:w-3.5" />
                  <span className="hidden md:inline">Calibrating…</span>
                  <span className="absolute right-2 top-2 h-1.5 w-1.5 animate-pulse rounded-full bg-[var(--accent-primary)] md:hidden" />
                </>
              ) : (
                <>
                  <SlidersHorizontal className="h-4 w-4 md:h-3.5 md:w-3.5" />
                  <span className="hidden md:inline">Calibrate</span>
                </>
              )}
            </button>
          </div>

          {rightActions && (
            <div className="ml-auto flex shrink-0 items-center gap-2">
              {rightActions}
            </div>
          )}
        </div>
      )}

      {/* Write Controls */}
      {mode === "write" && (
        <div className={cn("flex items-center", isLg ? "gap-3" : "gap-2")}>
          <form
            onSubmit={handleTextSubmit}
            className={cn("flex flex-1 items-center", isLg ? "gap-3" : "gap-2")}
          >
            <input
              ref={inputRef}
              type="text"
              value={draftText}
              onChange={(e) => onDraftChange(e.target.value)}
              placeholder={placeholder}
              aria-busy={isBusy}
              className={cn(
                "flex-1 rounded-[2px] border border-[var(--border-input)] bg-[var(--bg-canvas)] text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:border-[var(--accent-primary)] focus:outline-none",
                isLg ? "px-4 py-2.5 text-sm" : "px-3 py-2 text-[13px]"
              )}
            />
            <Button
              type="submit"
              size={isLg ? "md" : "icon"}
              disabled={!draftText.trim() || isBusy}
              onMouseDown={(e) => e.preventDefault()}
              aria-label="Send message"
              className={isLg ? "px-5" : undefined}
            >
              <Send className="h-4 w-4" />
              {isLg && <span>Send</span>}
            </Button>
          </form>
          {rightActions && (
            <div className="ml-auto flex shrink-0 items-center gap-2">
              {rightActions}
            </div>
          )}
        </div>
      )}

      {voiceHint && (
        <div
          role="status"
          aria-live="polite"
          className="font-mono text-[11px] leading-snug text-rose-700 dark:text-rose-400"
        >
          {voiceHint}
        </div>
      )}
    </div>
  );
}
