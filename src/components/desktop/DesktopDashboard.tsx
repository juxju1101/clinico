"use client";

import { useEffect, useMemo, useState, useSyncExternalStore } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ChevronRight, History, Loader2, Sparkles, Stethoscope } from "lucide-react";
import {
  getChatSessionsServerSnapshot,
  getChatSessionsSnapshot,
  subscribeChatSessions,
  type StoredChatSession,
} from "@/lib/chat-sessions";
import {
  PRACTITIONER_ROLES,
  getDifficultySummary,
  type PractitionerRole,
} from "@/lib/clinical-presets";
import {
  fetchProductionCases,
  generateProductionCaseClient,
  loadProductionCaseClient,
  type ProductionCaseEntry,
} from "@/lib/patient-engine-client";
import {
  Button,
  ChatSessionCard,
  ChatTranscript,
  DepartmentCard,
  DesktopFrame,
  DesktopHeader,
  DifficultySlider,
  Panel,
  TimerBadge,
  buttonVariants,
} from "@/components/ui";

type DesktopView = "home" | "past-chats";

export function DesktopDashboard() {
  const router = useRouter();
  const sessions = useSyncExternalStore(
    subscribeChatSessions,
    getChatSessionsSnapshot,
    getChatSessionsServerSnapshot
  );

  const [view, setView] = useState<DesktopView>("home");
  const [selectedRole, setSelectedRole] = useState<PractitionerRole | null>(
    null
  );
  const [difficulty, setDifficulty] = useState<number>(5);
  const [selectedPastChatId, setSelectedPastChatId] = useState<string | null>(
    null
  );
  const [availableCases, setAvailableCases] = useState<ProductionCaseEntry[]>(
    []
  );
  const [selectedCaseKey, setSelectedCaseKey] = useState<string>("generate");
  const [selectedPersonalityId, setSelectedPersonalityId] =
    useState<string>("");
  const [isLaunching, setIsLaunching] = useState(false);

  useEffect(() => {
    void fetchProductionCases().then((cases) => {
      setAvailableCases(cases);
    });
  }, []);

  const selectedCaseEntry = useMemo(
    () => availableCases.find((c) => c.key === selectedCaseKey),
    [availableCases, selectedCaseKey]
  );

  async function handleStartConsultation() {
    if (!selectedRole || isLaunching) return;
    setIsLaunching(true);
    try {
      const loaded =
        selectedCaseKey === "generate"
          ? await generateProductionCaseClient(selectedRole.id, difficulty)
          : await loadProductionCaseClient(
              selectedCaseKey,
              selectedPersonalityId || undefined
            );

      const params = new URLSearchParams({
        role: selectedRole.id,
        difficulty: String(loaded?.difficulty ?? difficulty),
      });
      if (loaded) {
        params.set("caseKey", loaded.key);
        params.set("personalityId", loaded.personalityId);
      }
      router.push(`/patient?${params.toString()}`);
    } finally {
      setIsLaunching(false);
    }
  }

  const unfinishedSessions = useMemo(
    () => sessions.filter((s) => s.status === "in_progress"),
    [sessions]
  );

  const activePastChat = useMemo<StoredChatSession | undefined>(() => {
    if (unfinishedSessions.length === 0) return undefined;
    return (
      unfinishedSessions.find((s) => s.id === selectedPastChatId) ??
      unfinishedSessions[0]
    );
  }, [unfinishedSessions, selectedPastChatId]);

  const SelectedIcon = selectedRole?.icon;

  return (
    <DesktopFrame label="Practitioner desktop dashboard">
      <DesktopHeader
        brand="Avelios"
        subtitle={view === "past-chats" ? "Past chats" : "Clinical Simulation"}
        backLabel={view === "past-chats" ? "Dashboard" : undefined}
        onBack={view === "past-chats" ? () => setView("home") : undefined}
        right={
          view === "past-chats" ? (
            <span className="font-mono text-xs text-muted">
              {unfinishedSessions.length} unfinished
            </span>
          ) : null
        }
      />

      {/* VIEW 1: Desktop Role Selection + Difficulty Configurator */}
      {view === "home" && (
        <main className="grid w-full flex-1 grid-cols-1 gap-8 px-6 py-8 sm:px-8 lg:grid-cols-12 lg:gap-10 lg:px-12">
          {/* Left Column: Practitioner Roles + "Continue where you started..." */}
          <div className="flex flex-col justify-between gap-8 lg:col-span-7 xl:col-span-8">
            <section aria-label="Role selection">
              <div className="mb-5">
                <h1 className="text-2xl font-semibold tracking-tight text-foreground lg:text-3xl">
                  Select Role
                </h1>
                <p className="mt-1.5 text-sm text-muted">
                  Choose a medical specialty to configure difficulty and begin a
                  consultation.
                </p>
              </div>

              <ul className="grid grid-cols-1 gap-3.5 sm:grid-cols-2 xl:grid-cols-3">
                {PRACTITIONER_ROLES.map((role) => {
                  const Icon = role.icon;
                  const isSelected = selectedRole?.id === role.id;
                  return (
                    <li key={role.id}>
                      <DepartmentCard
                        name={role.name}
                        description={role.subtitle}
                        icon={<Icon className="h-4 w-4" />}
                        selected={isSelected}
                        trailing={
                          <ChevronRight className="h-4 w-4 text-muted transition-transform group-hover:translate-x-0.5 group-hover:text-primary" />
                        }
                        onSelect={() => setSelectedRole(role)}
                      />
                    </li>
                  );
                })}
              </ul>
            </section>

            {/* Under role selection: "Continue where you started..." -> Past chats only */}
            <section
              aria-label="Continue where you started"
              className="border-t border-border pt-6"
            >
              <h2 className="mb-3 text-sm font-semibold tracking-tight text-foreground">
                Continue where you started...
              </h2>

              <DepartmentCard
                name="Past chats"
                description={
                  unfinishedSessions.length > 0
                    ? `${unfinishedSessions.length} unfinished consultations`
                    : "No unfinished consultations"
                }
                icon={<History className="h-4 w-4" />}
                trailing={
                  <ChevronRight className="h-4 w-4 text-muted transition-transform group-hover:translate-x-0.5 group-hover:text-primary" />
                }
                onSelect={() => setView("past-chats")}
              />
            </section>
          </div>

          {/* Right Column: Difficulty Selection & Launch Panel */}
          <aside
            aria-label="Consultation setup"
            className="flex flex-col lg:col-span-5 xl:col-span-4"
          >
            <Panel className="flex flex-1 flex-col justify-between gap-6 p-6 lg:p-8">
              {selectedRole ? (
                <>
                  <div className="space-y-6">
                    <div className="flex items-center gap-3.5 border-b border-border pb-4">
                      {SelectedIcon && (
                        <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl border border-primary/40 bg-primary/10 text-primary dark:bg-background/70">
                          <SelectedIcon className="h-5 w-5" />
                        </div>
                      )}
                      <div className="min-w-0">
                        <span className="font-mono text-[10px] uppercase tracking-wider text-secondary">
                          Selected Role
                        </span>
                        <h2 className="truncate text-lg font-semibold text-foreground">
                          {selectedRole.name}
                        </h2>
                        <p className="truncate text-xs text-muted">
                          {selectedRole.subtitle}
                        </p>
                      </div>
                    </div>

                    <DifficultySlider
                      label="Difficulty Level"
                      value={difficulty}
                      onChange={setDifficulty}
                      showPresets
                      helperText={getDifficultySummary(difficulty)}
                    />

                    {availableCases.length > 0 && (
                      <div className="space-y-2 border-t border-border pt-4">
                        <label
                          htmlFor="desktop-case-select"
                          className="flex items-center gap-1.5 text-xs font-semibold text-foreground"
                        >
                          <Sparkles className="h-3.5 w-3.5 text-primary" />
                          <span>Patient Case</span>
                        </label>
                        <select
                          id="desktop-case-select"
                          value={selectedCaseKey}
                          onChange={(e) => {
                            const nextKey = e.target.value;
                            setSelectedCaseKey(nextKey);
                            const match = availableCases.find(
                              (c) => c.key === nextKey
                            );
                            setSelectedPersonalityId(
                              match?.defaultPersonalityId ?? ""
                            );
                            if (match) setDifficulty(match.difficulty);
                          }}
                          className="w-full rounded-xl border border-border bg-surface px-3 py-2 text-xs text-foreground focus:border-primary focus:outline-none"
                        >
                          <option value="generate">
                            Generate new Patient Engine case
                          </option>
                          {availableCases.map((entry) => (
                            <option key={entry.key} value={entry.key}>
                              {entry.label}
                            </option>
                          ))}
                        </select>

                        {selectedCaseEntry &&
                          selectedCaseEntry.personalities.length > 1 && (
                            <div className="flex flex-wrap gap-1.5 pt-1">
                              {selectedCaseEntry.personalities.map((p) => (
                                <button
                                  key={p.id}
                                  type="button"
                                  onClick={() => setSelectedPersonalityId(p.id)}
                                  className={`rounded-full border px-2.5 py-1 text-[11px] font-medium transition-colors ${
                                    (selectedPersonalityId ||
                                      selectedCaseEntry.defaultPersonalityId) ===
                                    p.id
                                      ? "border-primary bg-primary/15 text-foreground"
                                      : "border-border bg-surface text-muted hover:border-primary/50"
                                  }`}
                                >
                                  {p.label}
                                </button>
                              ))}
                            </div>
                          )}
                      </div>
                    )}
                  </div>

                  <Button
                    variant="primary"
                    size="lg"
                    className="w-full"
                    disabled={isLaunching}
                    onClick={() => void handleStartConsultation()}
                  >
                    {isLaunching ? (
                      <>
                        <Loader2 className="h-4 w-4 animate-spin" />
                        Preparing Case…
                      </>
                    ) : (
                      "Start Consultation"
                    )}
                  </Button>
                </>
              ) : (
                <div className="flex flex-1 flex-col items-center justify-center gap-3 py-12 text-center">
                  <div className="flex h-14 w-14 items-center justify-center rounded-2xl border border-primary/35 bg-primary/10 text-primary">
                    <Stethoscope className="h-6 w-6" />
                  </div>
                  <div className="max-w-xs space-y-1.5">
                    <h2 className="text-base font-semibold text-foreground">
                      Choose a Practitioner Role
                    </h2>
                    <p className="text-xs leading-relaxed text-muted">
                      Select any specialty on the left to adjust the patient
                      difficulty level and start your consultation.
                    </p>
                  </div>
                </div>
              )}
            </Panel>
          </aside>
        </main>
      )}

      {/* VIEW 2: Desktop Past Chats Split View */}
      {view === "past-chats" && (
        <main className="grid w-full flex-1 grid-cols-1 gap-6 px-6 py-8 sm:px-8 lg:grid-cols-12 lg:gap-8 lg:px-12">
          <div className="space-y-3 lg:col-span-5 xl:col-span-4">
            <div>
              <h1 className="text-2xl font-semibold tracking-tight text-foreground">
                Past chats
              </h1>
              <p className="mt-0.5 text-xs text-muted">
                Select a patient to review and continue your consultation.
              </p>
            </div>

            {unfinishedSessions.length === 0 ? (
              <Panel className="p-6 text-center text-xs text-muted">
                No unfinished chats right now.
              </Panel>
            ) : (
              <ul className="space-y-2.5">
                {unfinishedSessions.map((session) => {
                  const lastMessage =
                    session.messages[session.messages.length - 1]?.text ??
                    "Consultation started";
                  return (
                    <li key={session.id}>
                      <ChatSessionCard
                        patientName={session.patientName}
                        roleName={session.roleName}
                        difficulty={session.difficulty}
                        previewText={lastMessage}
                        elapsedSeconds={session.elapsedSeconds}
                        updatedAt={session.updatedAt}
                        status={session.status}
                        selected={activePastChat?.id === session.id}
                        onSelect={() => setSelectedPastChatId(session.id)}
                      />
                    </li>
                  );
                })}
              </ul>
            )}
          </div>

          <div className="flex flex-col lg:col-span-7 xl:col-span-8">
            {activePastChat ? (
              <Panel className="flex h-[calc(100dvh-8.5rem)] min-h-[480px] flex-col overflow-hidden p-6">
                <div className="flex items-center justify-between gap-3 border-b border-border pb-3.5">
                  <div className="min-w-0">
                    <h2 className="text-base font-semibold text-foreground">
                      {activePastChat.patientName}
                    </h2>
                    <p className="truncate text-xs text-muted">
                      {activePastChat.roleName} · {activePastChat.patientMeta}
                    </p>
                  </div>

                  <div className="flex shrink-0 items-center gap-2">
                    <span className="rounded-md border border-secondary/40 bg-secondary/10 px-2 py-0.5 font-mono text-[11px] font-medium text-secondary">
                      Lv.{activePastChat.difficulty}
                    </span>
                    <TimerBadge
                      seconds={activePastChat.elapsedSeconds}
                      showLiveDot
                    />
                  </div>
                </div>

                <ChatTranscript
                  messages={activePastChat.messages}
                  size="lg"
                  className="my-4"
                />

                <div className="border-t border-border pt-4">
                  <Link
                    href={`/patient?sessionId=${encodeURIComponent(activePastChat.id)}`}
                    className={buttonVariants({
                      variant: "primary",
                      size: "lg",
                      className: "w-full",
                    })}
                  >
                    Continue Consultation
                  </Link>
                </div>
              </Panel>
            ) : (
              <Panel className="flex h-64 items-center justify-center p-6 text-xs text-muted">
                Select a patient on the left to inspect the conversation.
              </Panel>
            )}
          </div>
        </main>
      )}
    </DesktopFrame>
  );
}
