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
  thinkingLabel = "Patient is thinking…",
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
        "flex-1 overflow-y-auto px-0.5 py-1",
        isLg ? "space-y-3.5" : "space-y-2.5",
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
              "rounded-2xl border leading-relaxed shadow-subtle",
              isLg
                ? "max-w-[75%] px-4 py-3 text-sm"
                : "max-w-[85%] px-3.5 py-2 text-xs",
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
          <div
            className={cn(
              "rounded-2xl rounded-tr-sm border border-secondary/50 bg-secondary/10 italic text-foreground",
              isLg ? "max-w-[75%] px-4 py-3 text-sm" : "max-w-[85%] px-3.5 py-2 text-xs"
            )}
          >
            {interimText}…
          </div>
        </div>
      )}

      {isThinking && (
        <div className="flex justify-start">
          <div
            className={cn(
              "rounded-2xl rounded-tl-sm border border-border bg-surface text-muted",
              isLg ? "px-4 py-3 text-sm" : "px-3.5 py-2 text-xs"
            )}
          >
            {thinkingLabel}
          </div>
        </div>
      )}
    </div>
  );
}
