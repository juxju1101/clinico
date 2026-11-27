"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { CheckCircle2 } from "lucide-react";
import {
  getChatSessionById,
  upsertChatSession,
  type ChatSessionStatus,
} from "@/lib/chat-sessions";
import { ROLE_PATIENTS, type PatientProfile } from "@/lib/clinical-presets";
import { AvatarViewport } from "@/modules/avatar";
import type { EmotionState } from "@/types/patient";
import {
  Button,
  ChatTranscript,
  InteractionDock,
  MobileFrame,
  MobileFrameFooter,
  MobileFrameHeader,
  TimerBadge,
  type ChatBubbleItem,
  type InteractionMode,
} from "@/components/ui";

interface BrowserSpeechRecognitionEvent {
  results: ArrayLike<ArrayLike<{ transcript: string }> & { isFinal: boolean }>;
}

interface BrowserSpeechRecognition {
  lang: string;
  interimResults: boolean;
  continuous: boolean;
  onresult: ((event: BrowserSpeechRecognitionEvent) => void) | null;
  onerror: (() => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
}

export function PatientSessionView() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const sessionIdParam = searchParams.get("sessionId");
  const roleParam = searchParams.get("role") ?? "family-doctor";
  const difficultyParam = Number(searchParams.get("difficulty") ?? "5");

  const initialStored = useMemo(() => {
    if (!sessionIdParam) return undefined;
    return getChatSessionById(sessionIdParam);
  }, [sessionIdParam]);

  const effectiveRoleId = initialStored?.roleId ?? roleParam;
  const difficulty = initialStored
    ? initialStored.difficulty
    : Number.isFinite(difficultyParam)
      ? Math.max(1, Math.min(10, Math.round(difficultyParam)))
      : 5;

  const profile = useMemo<PatientProfile>(() => {
    return ROLE_PATIENTS[effectiveRoleId] ?? ROLE_PATIENTS["family-doctor"];
  }, [effectiveRoleId]);

  const [sessionId] = useState<string>(
    () => initialStored?.id ?? `session-${crypto.randomUUID()}`
  );
  const [status, setStatus] = useState<ChatSessionStatus>(
    () => initialStored?.status ?? "in_progress"
  );
  const [mode, setMode] = useState<InteractionMode>("talk");
  const [messages, setMessages] = useState<ChatBubbleItem[]>(
    () =>
      initialStored?.messages ?? [
        {
          id: "opening-line",
          speaker: "patient",
          text: profile.openingLine,
        },
      ]
  );
  const [emotion, setEmotion] = useState<EmotionState>(
    () => initialStored?.emotion ?? profile.initialEmotion
  );
  const [draftText, setDraftText] = useState("");
  const [interimVoiceText, setInterimVoiceText] = useState("");
  const [isListening, setIsListening] = useState(false);
  const [isThinking, setIsThinking] = useState(false);
  const [isSpeaking, setIsSpeaking] = useState(false);
  const [audioEnabled, setAudioEnabled] = useState(true);
  const [voiceError, setVoiceError] = useState<string | null>(null);
  const [elapsedSeconds, setElapsedSeconds] = useState(
    () => initialStored?.elapsedSeconds ?? 0
  );

  const recognitionRef = useRef<BrowserSpeechRecognition | null>(null);
  const speakTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const elapsedSecondsRef = useRef<number>(elapsedSeconds);

  useEffect(() => {
    elapsedSecondsRef.current = elapsedSeconds;
  }, [elapsedSeconds]);

  // Elapsed timer
  useEffect(() => {
    const id = setInterval(() => {
      setElapsedSeconds((s) => s + 1);
    }, 1000);
    return () => clearInterval(id);
  }, []);

  // Persist session updates on conversation/status changes and unmount
  useEffect(() => {
    const persist = () => {
      upsertChatSession({
        id: sessionId,
        roleId: profile.roleId,
        roleName: profile.roleName,
        patientName: profile.patientName,
        patientMeta: profile.patientMeta,
        difficulty,
        status,
        elapsedSeconds: elapsedSecondsRef.current,
        updatedAt: "Just now",
        emotion,
        messages,
      });
    };
    persist();
    return persist;
  }, [sessionId, profile, difficulty, status, emotion, messages]);

  useEffect(() => {
    return () => {
      recognitionRef.current?.stop();
      if (speakTimerRef.current) clearTimeout(speakTimerRef.current);
      if (typeof window !== "undefined" && "speechSynthesis" in window) {
        window.speechSynthesis.cancel();
      }
    };
  }, []);

  const speakReply = useCallback(
    (text: string) => {
      if (speakTimerRef.current) {
        clearTimeout(speakTimerRef.current);
      }
      setIsSpeaking(true);

      const fallbackDuration = Math.min(5500, Math.max(1600, text.length * 42));

      if (
        audioEnabled &&
        typeof window !== "undefined" &&
        "speechSynthesis" in window
      ) {
        try {
          window.speechSynthesis.cancel();
          const utterance = new SpeechSynthesisUtterance(text);
          utterance.rate = 1;
          utterance.onend = () => setIsSpeaking(false);
          utterance.onerror = () => setIsSpeaking(false);
          window.speechSynthesis.speak(utterance);
          speakTimerRef.current = setTimeout(
            () => setIsSpeaking(false),
            fallbackDuration + 2500
          );
          return;
        } catch {
          // Fall through to visual lip-sync timer
        }
      }

      speakTimerRef.current = setTimeout(
        () => setIsSpeaking(false),
        fallbackDuration
      );
    },
    [audioEnabled]
  );

  const sendMessage = useCallback(
    async (rawText: string, via: InteractionMode) => {
      const trimmed = rawText.trim();
      if (!trimmed || isThinking) return;

      const userMsg: ChatBubbleItem = {
        id: crypto.randomUUID(),
        speaker: "doctor",
        text: trimmed,
      };

      const nextHistory = [...messages, userMsg];
      setMessages(nextHistory);
      setStatus("in_progress");
      if (via === "write") setDraftText("");
      setInterimVoiceText("");
      setIsThinking(true);

      try {
        const res = await fetch("/api/patient/chat", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            roleName: profile.roleName,
            patientName: profile.patientName,
            patientSummary: profile.summary,
            difficulty,
            messages: nextHistory.map((m) => ({
              speaker: m.speaker,
              text: m.text,
            })),
          }),
        });

        const data = (await res.json()) as {
          reply?: string;
          emotion?: EmotionState;
        };

        const replyText =
          data.reply ??
          "Could you ask that one more time? I want to make sure I understood you.";
        if (data.emotion) {
          setEmotion(data.emotion);
        }

        setMessages((prev) => [
          ...prev,
          { id: crypto.randomUUID(), speaker: "patient", text: replyText },
        ]);
        setIsThinking(false);
        speakReply(replyText);
      } catch {
        setIsThinking(false);
        const fallbackText =
          "Sorry, I lost my train of thought for a second. Could you repeat that?";
        setMessages((prev) => [
          ...prev,
          { id: crypto.randomUUID(), speaker: "patient", text: fallbackText },
        ]);
        speakReply(fallbackText);
      }
    },
    [difficulty, isThinking, messages, profile, speakReply]
  );

  function toggleVoiceRecording() {
    setVoiceError(null);

    if (isListening) {
      recognitionRef.current?.stop();
      setIsListening(false);
      if (interimVoiceText.trim()) {
        void sendMessage(interimVoiceText, "talk");
      }
      return;
    }

    if (typeof window === "undefined") return;
    const win = window as unknown as {
      SpeechRecognition?: new () => BrowserSpeechRecognition;
      webkitSpeechRecognition?: new () => BrowserSpeechRecognition;
    };
    const SpeechRec = win.SpeechRecognition ?? win.webkitSpeechRecognition;

    if (!SpeechRec) {
      setVoiceError(
        "Voice recognition is unavailable in this browser. Switch to Write mode below."
      );
      return;
    }

    try {
      const recognition = new SpeechRec();
      recognition.lang = "en-US";
      recognition.interimResults = true;
      recognition.continuous = false;

      let latestTranscript = "";

      recognition.onresult = (event) => {
        let combined = "";
        let hasFinal = false;
        for (let i = 0; i < event.results.length; i++) {
          const result = event.results[i];
          combined += result[0]?.transcript ?? "";
          if (result.isFinal) hasFinal = true;
        }
        latestTranscript = combined.trim();
        setInterimVoiceText(latestTranscript);
        if (hasFinal && latestTranscript) {
          recognition.stop();
          setIsListening(false);
          void sendMessage(latestTranscript, "talk");
          latestTranscript = "";
        }
      };

      recognition.onerror = () => {
        setIsListening(false);
        setVoiceError(
          "Could not access microphone. You can switch to Write mode anytime."
        );
      };

      recognition.onend = () => {
        setIsListening(false);
        if (latestTranscript) {
          void sendMessage(latestTranscript, "talk");
          latestTranscript = "";
        }
      };

      recognitionRef.current = recognition;
      setInterimVoiceText("");
      setIsListening(true);
      recognition.start();
    } catch {
      setIsListening(false);
      setVoiceError("Could not start microphone. Try Write mode instead.");
    }
  }

  function handleModeChange(nextMode: InteractionMode) {
    if (nextMode === "write" && isListening) {
      recognitionRef.current?.stop();
      setIsListening(false);
    }
    setMode(nextMode);
  }

  function handleToggleAudio() {
    setAudioEnabled((prev) => {
      const next = !prev;
      if (!next && typeof window !== "undefined" && "speechSynthesis" in window) {
        window.speechSynthesis.cancel();
        setIsSpeaking(false);
      }
      return next;
    });
  }

  function handleCompleteSession() {
    upsertChatSession({
      id: sessionId,
      roleId: profile.roleId,
      roleName: profile.roleName,
      patientName: profile.patientName,
      patientMeta: profile.patientMeta,
      difficulty,
      status: "completed",
      elapsedSeconds,
      updatedAt: "Just now",
      emotion,
      messages,
    });
    router.push("/");
  }

  return (
    <MobileFrame label="Patient consultation screen">
      <MobileFrameHeader
        backLabel="Roles"
        backHref="/"
        center={
          <div className="flex items-center gap-1.5 font-mono text-[11px] text-secondary">
            <span>{profile.roleName}</span>
            <span className="text-muted">·</span>
            <span className="text-primary">Lv.{difficulty}</span>
          </div>
        }
        right={
          <div className="flex items-center gap-1.5">
            <TimerBadge seconds={elapsedSeconds} showLiveDot />
            <Button
              variant="outline"
              size="sm"
              onClick={handleCompleteSession}
              title="Finish consultation"
              className="h-6 rounded-full px-2 text-[10px]"
            >
              <CheckCircle2 className="h-3 w-3 text-primary" />
              Done
            </Button>
          </div>
        }
      />

      <div
        className={
          mode === "talk"
            ? "flex flex-1 flex-col justify-center overflow-hidden px-4 py-4"
            : "flex flex-1 flex-col gap-3 overflow-hidden px-4 pt-3.5"
        }
      >
        <AvatarViewport
          patientName={profile.patientName}
          patientMeta={profile.patientMeta}
          emotion={emotion}
          isSpeaking={isSpeaking}
          isListening={isListening}
          isThinking={isThinking}
          audioEnabled={audioEnabled}
          onToggleAudio={handleToggleAudio}
          className={mode === "talk" ? "flex-1 justify-center py-6" : undefined}
        />

        {mode === "write" && (
          <ChatTranscript
            messages={messages}
            interimText={interimVoiceText}
            isThinking={isThinking}
          />
        )}
      </div>

      <MobileFrameFooter>
        <InteractionDock
          mode={mode}
          onModeChange={handleModeChange}
          draftText={draftText}
          onDraftChange={setDraftText}
          onSendText={() => void sendMessage(draftText, "write")}
          isListening={isListening}
          onToggleListening={toggleVoiceRecording}
          isBusy={isThinking}
          voiceHint={voiceError}
        />
      </MobileFrameFooter>
    </MobileFrame>
  );
}
