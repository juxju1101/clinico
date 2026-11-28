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
        isLg ? "space-y-3" : "space-y-2.5",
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
              "rounded-[2px] border leading-relaxed",
              isLg
                ? "max-w-[78%] px-4 py-3 text-sm"
                : "max-w-[85%] px-3.5 py-2 text-xs",
              msg.speaker === "doctor"
                ? "border-white/[0.14] bg-[#0B0E11] text-[#F3F5F7]"
                : "border-white/[0.08] bg-[#11151A] text-[#F3F5F7]"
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
              "rounded-[2px] border border-[#C2F038]/40 bg-[#0B0E11] italic text-[#9BA3AE]",
              isLg
                ? "max-w-[78%] px-4 py-3 text-sm"
                : "max-w-[85%] px-3.5 py-2 text-xs"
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
              "rounded-[2px] border border-white/[0.08] bg-[#11151A] text-[#646D78]",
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
