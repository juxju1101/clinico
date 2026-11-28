"use client";

import { useEffect, useRef } from "react";
import { cn } from "@/lib/utils";

export interface ChatBubbleItem {
  id: string;
  speaker: "doctor" | "patient";
  text: string;
}

export interface ChatTranscriptProps {
  messages: ChatBubbleItem[];
  interimText?: string;
  isThinking?: boolean;
  thinkingLabel?: string;
  size?: "md" | "lg";
  className?: string;
}

export function ChatTranscript({
  messages,
  interimText,
  isThinking = false,
  thinkingLabel = "Formulating response…",
  size = "md",
  className,
}: ChatTranscriptProps) {
  const scrollRef = useRef<HTMLDivElement | null>(null);
  const isLg = size === "lg";

  useEffect(() => {
    if (scrollRef.current) {
      scrollRef.current.scrollTop = scrollRef.current.scrollHeight;
    }
  }, [messages, isThinking, interimText]);

  return (
    <div
      ref={scrollRef}
      aria-label="Consultation transcript"
      className={cn(
        "flex-1 divide-y divide-[var(--border-hairline)] overflow-y-auto pr-1",
        className
      )}
    >
      {messages.map((msg, index) => {
        const isDoctor = msg.speaker === "doctor";
        return (
          <div key={msg.id} className={cn(isLg ? "py-4" : "py-3")}>
            <div className="mb-1.5 flex items-center gap-2 font-mono text-xs uppercase tracking-[0.12em]">
              <span className="tabular-nums text-[var(--text-muted)]">
                {String(index + 1).padStart(2, "0")}
              </span>
              <span
                className={cn(
                  "h-[5px] w-[5px] rounded-full",
                  isDoctor
                    ? "bg-[var(--accent-secondary)]"
                    : "bg-[var(--dot-subtle)]"
                )}
              />
              <span
                className={
                  isDoctor
                    ? "text-[var(--accent-secondary)]"
                    : "text-[var(--text-secondary)]"
                }
              >
                {isDoctor ? "Clinician" : "Patient"}
              </span>
            </div>
            <p
              className={cn(
                "leading-relaxed",
                isLg ? "text-sm" : "text-[13px]",
                isDoctor
                  ? "border-l-2 border-[var(--accent-secondary)]/60 pl-3.5 text-[var(--text-primary)]"
                  : "text-[var(--text-secondary)]"
              )}
            >
              {msg.text}
            </p>
          </div>
        );
      })}

      {interimText && (
        <div className={cn(isLg ? "py-4" : "py-3")}>
          <div className="mb-1.5 flex items-center gap-2 font-mono text-xs uppercase tracking-[0.12em]">
            <span className="h-[5px] w-[5px] rounded-full bg-[var(--accent-primary)]" />
            <span className="text-[var(--accent-primary)]">
              Clinician · Live
            </span>
          </div>
          <p
            className={cn(
              "border-l-2 border-[var(--accent-primary)]/60 pl-3.5 italic leading-relaxed text-[var(--text-secondary)]",
              isLg ? "text-sm" : "text-[13px]"
            )}
          >
            {interimText}…
          </p>
        </div>
      )}

      {isThinking && (
        <div className={cn(isLg ? "py-4" : "py-3")}>
          <div className="mb-1.5 flex items-center gap-2 font-mono text-xs uppercase tracking-[0.12em]">
            <span className="h-[5px] w-[5px] rounded-full bg-[var(--dot-subtle)]" />
            <span className="text-[var(--text-secondary)]">Patient</span>
          </div>
          <p
            className={cn(
              "leading-relaxed text-[var(--text-muted)]",
              isLg ? "text-sm" : "text-[13px]"
            )}
          >
            {thinkingLabel}
          </p>
        </div>
      )}
    </div>
  );
}
