"use client";

import { ArrowUp, BarChart3, ChevronDown, ClipboardCheck, ExternalLink, FileText, Mic, MicOff, PersonStanding, ScanFace, UserRound } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useRef, useState, type FormEvent } from "react";
import { createVipEventBus } from "@/lib/event-bus";
import { SessionAvatar } from "@/modules/avatar/SessionAvatar";
import type { EmotionState } from "@/types/patient";

const SESSION_ID = "practice-interview";
const PATIENT_AVATAR = { url: "/avatars/brunette.glb", body: "F" } as const;
const AVATAR_VIEWS = [
  { view: "full", label: "Full body", icon: PersonStanding },
  { view: "mid", label: "Mid view", icon: UserRound },
  { view: "head", label: "Head view", icon: ScanFace },
] as const;
const OPENING = "Hi. I've been getting this cough for a few days, and it kept me up again last night.";

const PRACTICE_TOPICS = [
  { label: "Onset and duration", match: /when|start|how long|days?/i, reply: "It started about four days ago. It was mild at first, but it gets worse at night." },
  { label: "Cough characteristics", match: /dry|phlegm|mucus|blood|wet/i, reply: "It's mostly dry. I haven't noticed any blood." },
  { label: "Associated symptoms", match: /breath|fever|chest|pain|temperature|other symptoms/i, reply: "I haven't felt feverish. I get a little winded going up the stairs." },
  { label: "Impact on daily life", match: /sleep|work|daily|worry|concern/i, reply: "I'm not sleeping well, and I'm worried I'll have to miss work." },
  { label: "Relevant history", match: /asthma|smok|medicat|allerg|history|similar|migraine|eczema|reflux/i, reply: "I've had migraines, eczema, and acid reflux. I don't smoke or take any regular medication." },
] as const;

type Message = { id: string; speaker: "student" | "patient"; text: string };
type Recognition = {
  lang: string;
  onresult: ((event: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void) | null;
  onerror: (() => void) | null;
  onend: (() => void) | null;
  start(): void;
  stop(): void;
  abort(): void;
};

const outlineButton = "grid size-11 shrink-0 place-items-center rounded-full bg-vip-navy text-white hover:bg-vip-surface aria-pressed:bg-vip-navy aria-pressed:text-vip-accent";
const headerButton = "grid size-11 place-items-center rounded-full text-vip-muted hover:bg-white/10 hover:text-white aria-[current=page]:bg-white/10 aria-[current=page]:text-vip-accent";
const focus = "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-vip-primary";

const INTAKE = [
  ["Reason for visit", "Cough for several days, mainly at night."],
  ["Preliminary assessment", "Possible respiratory infection. Diagnosis pending."],
  ["Past medical history", ""],
  ["Medications and allergies", "No medications or allergies documented."],
] as const;

const PAST_CONDITIONS = [
  { name: "Migraine", descriptionUrl: "https://medlineplus.gov/migraine.html" },
  { name: "Eczema", descriptionUrl: "https://medlineplus.gov/eczema.html" },
  { name: "Acid reflux", descriptionUrl: "https://medlineplus.gov/gerd.html" },
] as const;
type Condition = (typeof PAST_CONDITIONS)[number]["name"];
type DiagnosisCodes = Partial<Record<Condition, string>>;

function IntakeDropdown({
  compact = false,
  diagnosisCodes,
  onDiagnosisCodeChange,
}: {
  compact?: boolean;
  diagnosisCodes: DiagnosisCodes;
  onDiagnosisCodeChange: (condition: Condition, code: string) => void;
}) {
  return (
    <details className={compact ? "group relative z-10 shrink-0" : "group"}>
      <summary
        aria-label="Patient data"
        className={`flex min-h-11 cursor-pointer list-none items-center gap-1.5 px-3 text-sm font-medium text-vip-navy hover:bg-slate-100 [&::-webkit-details-marker]:hidden ${focus} ${compact ? "rounded-full" : "px-4"}`}
      >
        <FileText size={16} className="shrink-0 text-vip-primary" aria-hidden="true" />
        <span>Patient data</span>
        <ChevronDown size={15} className="ml-auto shrink-0 transition-transform group-open:rotate-180" aria-hidden="true" />
      </summary>
      <ol className={`list-decimal space-y-2.5 bg-white py-3 pr-3 pl-8 text-sm text-slate-700 marker:font-semibold marker:text-vip-primary ${compact ? "absolute right-0 mt-1 max-h-[min(16rem,42dvh)] w-[min(17rem,calc(100vw-2rem))] overflow-y-auto rounded-lg border border-slate-200 shadow-lg" : "border-t border-slate-200"}`}>
        {INTAKE.map(([label, detail]) => (
          <li key={label} className="pl-1">
            <span className="block text-xs font-semibold text-vip-navy">{label}</span>
            {label === "Past medical history" ? (
              <ul className="mt-2 space-y-2">
                {PAST_CONDITIONS.map(({ name: condition, descriptionUrl }) => (
                  <li key={condition}>
                    <div className="grid grid-cols-[minmax(0,1fr)_7.5rem] items-center gap-2 text-xs text-vip-navy">
                      <a href={descriptionUrl} target="_blank" rel="noopener noreferrer" aria-label={`${condition} description (opens in a new tab)`} className={`inline-flex items-center gap-1 rounded-sm text-vip-primary underline underline-offset-2 ${focus}`}>
                        {condition} <ExternalLink size={11} className="shrink-0" aria-hidden="true" />
                      </a>
                      <input
                        type="text"
                        aria-label={`Diagnosis code for ${condition}`}
                        placeholder="Diagnosis code"
                        value={diagnosisCodes[condition] ?? ""}
                        onChange={(event) => onDiagnosisCodeChange(condition, event.target.value)}
                        autoCapitalize="characters"
                        spellCheck={false}
                        className={`min-w-0 rounded-md border border-slate-200 bg-slate-50 px-2 py-1.5 text-base placeholder:text-xs sm:text-sm ${focus}`}
                      />
                    </div>
                  </li>
                ))}
              </ul>
            ) : (
              <span className="mt-0.5 block leading-snug">{detail}</span>
            )}
          </li>
        ))}
      </ol>
    </details>
  );
}

export function InterviewScreen() {
  const [eventBus] = useState(createVipEventBus);
  const [messages, setMessages] = useState<Message[]>([{ id: "opening", speaker: "patient", text: OPENING }]);
  const [draft, setDraft] = useState("");
  const [diagnosisCodes, setDiagnosisCodes] = useState<DiagnosisCodes>({});
  const pathname = usePathname();
  const panel = pathname === "/session/feedback" ? "feedback" : pathname === "/session/statistics" ? "statistics" : "interview";
  const [camera, setCamera] = useState<(typeof AVATAR_VIEWS)[number]>(AVATAR_VIEWS[2]);
  const [listening, setListening] = useState(false);
  const [micStatus, setMicStatus] = useState("");
  const recognition = useRef<Recognition | null>(null);
  const transcript = useRef<HTMLDivElement>(null);
  const messageInput = useRef<HTMLTextAreaElement>(null);
  const emotion = useRef<EmotionState>("neutral");

  const questions = messages.filter((message) => message.speaker === "student");
  const covered = PRACTICE_TOPICS.filter((topic) => questions.some((question) => topic.match.test(question.text)));

  function updateDiagnosisCode(condition: Condition, code: string) {
    setDiagnosisCodes((current) => ({ ...current, [condition]: code }));
  }

  useEffect(() => {
    if (transcript.current) transcript.current.scrollTop = transcript.current.scrollHeight;
  }, [messages, panel]);

  useEffect(() => {
    if (panel !== "interview") recognition.current?.stop();
  }, [panel]);

  useEffect(() => () => {
    const active = recognition.current;
    if (!active) return;
    active.onend = null;
    active.onerror = null;
    active.onresult = null;
    active.abort();
  }, []);

  function sendMessage(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const text = draft.trim();
    if (!text || listening) return;

    const topic = PRACTICE_TOPICS.find((item) => item.match.test(text));
    const reply = topic?.reply ?? "I can try to explain. What would you like to know about the cough or how I've been feeling?";
    setMessages((current) => [
      ...current,
      { id: crypto.randomUUID(), speaker: "student", text },
      { id: crypto.randomUUID(), speaker: "patient", text: reply },
    ]);
    setDraft("");

    const nextEmotion = topic === PRACTICE_TOPICS[3] ? "anxious" : "neutral";
    eventBus.emit({
      type: "EMOTION_CHANGE",
      sessionId: SESSION_ID,
      timestamp: Date.now(),
      payload: { previousEmotion: emotion.current, currentEmotion: nextEmotion, intensity: 0.65 },
    });
    emotion.current = nextEmotion;
  }

  function toggleMicrophone() {
    if (recognition.current) {
      recognition.current.stop();
      return;
    }
    const speechWindow = window as Window & {
      SpeechRecognition?: new () => Recognition;
      webkitSpeechRecognition?: new () => Recognition;
    };
    const SpeechRecognition = speechWindow.SpeechRecognition ?? speechWindow.webkitSpeechRecognition;
    if (!SpeechRecognition) {
      setMicStatus("Dictation is unavailable in this browser. You can type your question below.");
      return;
    }
    const active = new SpeechRecognition();
    recognition.current = active;
    active.lang = "en";
    active.onresult = (event) => {
      const text = event.results[0]?.[0]?.transcript.trim();
      if (text) setDraft((current) => current.trim() ? `${current.trim()} ${text}` : text);
    };
    active.onerror = () => setMicStatus("Dictation couldn’t capture speech. Check microphone access or type your question.");
    active.onend = () => {
      recognition.current = null;
      setListening(false);
      messageInput.current?.focus();
    };
    try {
      active.start();
      setMicStatus("");
      setListening(true);
    } catch {
      recognition.current = null;
      setMicStatus("The microphone couldn’t start. You can type your question instead.");
    }
  }

  return (
    <div className="flex h-dvh min-h-[28rem] flex-col bg-slate-50 font-sans text-vip-navy">
      <header className="shrink-0 border-b border-vip-border bg-vip-navy text-white">
        <div className="mx-auto flex max-w-[1440px] items-center justify-between gap-2 px-3 py-2.5 sm:px-5">
          <Link href="/" className={`flex items-center gap-3 rounded-vip ${focus}`}>
            <span aria-hidden="true" className="relative grid size-9 place-items-center rounded-lg bg-vip-accent/10">
              <span className="size-5 -rotate-12 rounded-full border-4 border-vip-accent border-r-transparent" />
              <span className="absolute right-1.5 top-2 size-1.5 rounded-full bg-vip-accent" />
            </span>
            <span className="text-lg font-semibold tracking-tight">Clinico</span>
          </Link>
          <div className="flex shrink-0">
            <Link href="/session/feedback" aria-label="Feedback" title="Feedback" aria-current={panel === "feedback" ? "page" : undefined} className={`${headerButton} ${focus}`}>
              <ClipboardCheck size={20} aria-hidden="true" />
            </Link>
            <Link href="/session/statistics" aria-label="Statistics" title="Statistics" aria-current={panel === "statistics" ? "page" : undefined} className={`${headerButton} ${focus}`}>
              <BarChart3 size={20} aria-hidden="true" />
            </Link>
          </div>
        </div>
      </header>

      <main className="mx-auto flex min-h-0 w-full max-w-[1440px] flex-1 flex-col overflow-y-auto md:px-5 md:py-4 md:[scrollbar-gutter:stable]">
        {panel === "interview" && <h1 className="sr-only">Patient interview</h1>}
        <div className={panel === "interview"
          ? "flex min-h-0 flex-1 flex-col gap-2.5 md:grid md:grid-cols-[16rem_minmax(0,1fr)] md:gap-5 lg:grid-cols-[18rem_minmax(0,1fr)]"
          : "mx-auto flex w-full max-w-xl flex-col pt-3"
        }>
          <aside hidden={panel !== "interview"} aria-label="Patient chart" className={panel === "interview" ? "hidden self-start overflow-hidden rounded-vip border border-slate-200 bg-white md:block" : "hidden"}>
            <IntakeDropdown diagnosisCodes={diagnosisCodes} onDiagnosisCodeChange={updateDiagnosisCode} />
          </aside>
          <div className="flex min-h-0 w-full min-w-0 flex-1 flex-col overflow-hidden bg-white md:rounded-lg md:border md:border-slate-200">
            <section aria-label="Virtual patient" className={panel === "interview" ? "shrink-0 overflow-hidden border-b border-slate-200" : "hidden"}>
              <div className="flex items-center justify-between gap-2 px-4 py-2.5">
                <div>
                  <h2 className="font-semibold">Sarah Mitchell</h2>
                  <p className="text-xs text-slate-600">Pulmonology practice case</p>
                </div>
                <div className="md:hidden"><IntakeDropdown compact diagnosisCodes={diagnosisCodes} onDiagnosisCodeChange={updateDiagnosisCode} /></div>
              </div>
              <div className="relative h-[clamp(12rem,50dvh,25rem)] w-full overflow-hidden bg-slate-800 md:h-[clamp(18rem,58dvh,34rem)]">
                <SessionAvatar sessionId={SESSION_ID} eventBus={eventBus} baselineEmotion="neutral" config={{ ...PATIENT_AVATAR, cameraView: camera.view }} className={camera.view === "head" ? "-translate-x-[7%] md:-translate-x-[3%]" : undefined} />
                <div role="group" aria-label="Avatar camera view" className="absolute top-2 left-2 flex flex-col gap-0.5 rounded-full border border-white/15 bg-slate-900/90 p-0.5">
                  {AVATAR_VIEWS.map((option) => {
                    const { view, label, icon: Icon } = option;
                    return (
                    <button
                      key={view}
                      type="button"
                      aria-label={label}
                      title={label}
                      aria-pressed={camera.view === view}
                      onClick={() => setCamera(option)}
                      className={`grid size-10 place-items-center rounded-full text-slate-300 hover:bg-white/10 aria-pressed:bg-white/15 aria-pressed:text-vip-accent ${focus}`}
                    >
                      <Icon size={18} aria-hidden="true" />
                    </button>
                    );
                  })}
                </div>
              </div>
            </section>

            <section aria-label={panel === "interview" ? "Patient chat" : undefined} aria-labelledby={panel === "interview" ? undefined : "session-panel-title"} className="flex min-h-28 flex-1 flex-col overflow-hidden">
              {panel !== "interview" && (
                <div className="flex shrink-0 items-center justify-between gap-3 border-b border-slate-200 px-4 py-3">
                  <h1 id="session-panel-title" className="text-lg font-semibold">{panel === "feedback" ? "Practice feedback" : "Session statistics"}</h1>
                  <Link href="/session" className={`rounded-vip text-sm font-medium text-vip-primary ${focus}`}>Back to chat</Link>
                </div>
              )}
              {panel === "interview" ? (
                <>
                  <div ref={transcript} role="log" aria-label="Interview transcript" className="flex min-h-0 flex-1 flex-col gap-1 overflow-y-auto px-4 py-4 sm:px-5">
                    {messages.map((message, index) => {
                      const patient = message.speaker === "patient";
                      const startsGroup = messages[index - 1]?.speaker !== message.speaker;
                      return (
                        <div key={message.id} className={`max-w-[88%] ${patient ? "self-start" : "self-end"} ${startsGroup && index > 0 ? "mt-3" : ""}`}>
                          {startsGroup && (
                            <p className={`mb-1 px-1 text-xs font-medium text-slate-600 ${patient ? "" : "text-right"}`}>
                              {patient ? "Sarah Mitchell" : "You"}
                            </p>
                          )}
                          <p className={`rounded-xl px-3.5 py-2.5 text-sm leading-relaxed wrap-anywhere text-vip-navy ${patient ? "bg-slate-100" : "bg-blue-50"}`}>{message.text}</p>
                        </div>
                      );
                    })}
                  </div>
                  <form onSubmit={sendMessage} className="shrink-0 border-t border-slate-200 bg-white px-2.5 pt-1 pb-[max(0.25rem,env(safe-area-inset-bottom))]">
                    <div className="flex items-center gap-2">
                      <button type="button" aria-label={listening ? "Stop dictation" : "Dictate with microphone"} aria-pressed={listening} onClick={toggleMicrophone} className={`${outlineButton} ${focus}`}>
                        {listening ? <MicOff size={19} aria-hidden="true" /> : <Mic size={19} aria-hidden="true" />}
                      </button>
                      <textarea ref={messageInput} aria-label="Question for Sarah" placeholder="Ask Sarah a question…" rows={1} value={draft} onChange={(event) => setDraft(event.target.value)} onKeyDown={(event) => {
                        if (event.key === "Enter" && !event.shiftKey && !event.nativeEvent.isComposing) {
                          event.preventDefault();
                          event.currentTarget.form?.requestSubmit();
                        }
                      }} className={`h-10 min-w-0 flex-1 resize-none rounded-full border border-slate-200 px-3.5 py-1.5 text-base sm:text-sm ${focus}`} />
                      <button type="submit" aria-label="Send question" disabled={!draft.trim() || listening} className={`grid size-11 shrink-0 place-items-center rounded-full bg-vip-primary text-white hover:bg-blue-700 disabled:bg-slate-100 disabled:text-slate-500 ${focus}`}><ArrowUp size={19} aria-hidden="true" /></button>
                    </div>
                    <p role="status" className={listening || micStatus ? "mt-2 px-0.5 text-xs text-slate-600" : "sr-only"}>{listening ? "Listening…" : micStatus}</p>
                  </form>
                </>
              ) : panel === "feedback" ? (
                <div className="space-y-4 overflow-y-auto p-5">
                  <p className="text-sm leading-relaxed text-slate-600">Review which history topics your questions covered in this practice case.</p>
                  <ul className="divide-y divide-slate-100">
                    {PRACTICE_TOPICS.map((topic) => (
                      <li key={topic.label} className="flex justify-between gap-3 py-3 text-sm">
                        <span>{topic.label}</span><span className={covered.includes(topic) ? "font-medium text-emerald-700" : "text-slate-500"}>{covered.includes(topic) ? "Covered" : "To explore"}</span>
                      </li>
                    ))}
                  </ul>
                </div>
              ) : (
                <dl className="grid grid-cols-2 content-start gap-3 overflow-y-auto p-4">
                  {[
                    ["Questions asked", questions.length],
                    ["Patient replies", messages.length - questions.length - 1],
                    ["Topics covered", `${covered.length} / ${PRACTICE_TOPICS.length}`],
                  ].map(([label, value]) => (
                    <div key={label} className="rounded-vip border border-slate-200 bg-slate-50 p-4">
                      <dt className="text-xs text-slate-600">{label}</dt>
                      <dd className="mt-1 text-2xl font-semibold tracking-tight tabular-nums">{value}</dd>
                    </div>
                  ))}
                </dl>
              )}
            </section>
          </div>
        </div>
      </main>
    </div>
  );
}
