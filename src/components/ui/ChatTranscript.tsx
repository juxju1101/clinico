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
        "flex-1 overflow-y-auto divide-y divide-white/[0.06]",
        className
      )}
    >
      {messages.map((msg, index) => {
        const isDoctor = msg.speaker === "doctor";
        return (
          <div
            key={msg.id}
            className={cn(isLg ? "py-4" : "py-3")}
          >
            <div className="mb-1.5 flex items-center gap-2 font-mono text-[10px] uppercase tracking-[0.14em]">
              <span className="tabular-nums text-[#646D78]">
                {String(index + 1).padStart(2, "0")}
              </span>
              <span
                className={cn(
                  "h-[5px] w-[5px] rounded-full",
                  isDoctor ? "bg-[#C2F038]" : "bg-white/25"
                )}
              />
              <span className={isDoctor ? "text-[#F3F5F7]" : "text-[#9BA3AE]"}>
                {isDoctor ? "Clinician" : "Patient"}
              </span>
            </div>
            <p
              className={cn(
                "leading-relaxed",
                isLg ? "text-sm" : "text-xs",
                isDoctor
                  ? "border-l-2 border-[#C2F038]/55 pl-3.5 text-[#F3F5F7]"
                  : "text-[#D6DCE3]"
              )}
            >
              {msg.text}
            </p>
          </div>
        );
      })}

      {interimText && (
        <div className={cn(isLg ? "py-4" : "py-3")}>
          <div className="mb-1.5 flex items-center gap-2 font-mono text-[10px] uppercase tracking-[0.14em]">
            <span className="h-[5px] w-[5px] rounded-full bg-[#C2F038]" />
            <span className="text-[#C2F038]">Clinician · Live</span>
          </div>
          <p
            className={cn(
              "border-l-2 border-[#C2F038]/55 pl-3.5 italic leading-relaxed text-[#9BA3AE]",
              isLg ? "text-sm" : "text-xs"
            )}
          >
            {interimText}…
          </p>
        </div>
      )}

      {isThinking && (
        <div className={cn(isLg ? "py-4" : "py-3")}>
          <div className="mb-1.5 flex items-center gap-2 font-mono text-[10px] uppercase tracking-[0.14em]">
            <span className="h-[5px] w-[5px] rounded-full bg-white/25" />
            <span className="text-[#9BA3AE]">Patient</span>
          </div>
          <p
            className={cn(
              "leading-relaxed text-[#646D78]",
              isLg ? "text-sm" : "text-xs"
            )}
          >
            {thinkingLabel}
          </p>
        </div>
      )}
    </div>
  );
}
