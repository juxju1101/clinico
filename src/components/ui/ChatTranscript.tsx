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
  className?: string;
}

export function ChatTranscript({
  messages,
  interimText,
  isThinking = false,
  thinkingLabel = "Patient is thinking…",
  className,
}: ChatTranscriptProps) {
  const scrollRef = useRef<HTMLDivElement | null>(null);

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
        "flex-1 space-y-2.5 overflow-y-auto px-0.5 py-1",
        className
      )}
    >
      {messages.map((msg) => (
        <div
          key={msg.id}
          className={cn(
            "flex",
            msg.speaker === "doctor" ? "justify-end" : "justify-start"
          )}
        >
          <div
            className={cn(
              "max-w-[85%] rounded-2xl border px-3.5 py-2 text-xs leading-relaxed shadow-subtle",
              msg.speaker === "doctor"
                ? "rounded-tr-sm border-primary/50 bg-primary/10 text-foreground dark:bg-surface-elevated"
                : "rounded-tl-sm border-border bg-surface text-foreground"
            )}
          >
            {msg.text}
          </div>
        </div>
      ))}

      {interimText && (
        <div className="flex justify-end">
          <div className="max-w-[85%] rounded-2xl rounded-tr-sm border border-secondary/50 bg-secondary/10 px-3.5 py-2 text-xs italic text-foreground">
            {interimText}…
          </div>
        </div>
      )}

      {isThinking && (
        <div className="flex justify-start">
          <div className="rounded-2xl rounded-tl-sm border border-border bg-surface px-3.5 py-2 text-xs text-muted">
            {thinkingLabel}
          </div>
        </div>
      )}
    </div>
  );
}
