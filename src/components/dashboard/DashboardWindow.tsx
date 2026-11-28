"use client";

import { useEffect, useMemo, useState, useSyncExternalStore } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ChevronRight, History, Loader2, Sparkles } from "lucide-react";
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
  DifficultySlider,
  MobileFrame,
  MobileFrameFooter,
  MobileFrameHeader,
  Panel,
  TimerBadge,
  buttonVariants,
} from "@/components/ui";

type DashboardView = "home" | "difficulty" | "past-chats" | "past-chat-detail";

export function DashboardWindow() {
  const router = useRouter();
  const sessions = useSyncExternalStore(
    subscribeChatSessions,
    getChatSessionsSnapshot,
    getChatSessionsServerSnapshot
  );

  const [view, setView] = useState<DashboardView>("home");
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

  const selectedPastChat = useMemo<StoredChatSession | undefined>(
    () => unfinishedSessions.find((s) => s.id === selectedPastChatId),
    [unfinishedSessions, selectedPastChatId]
  );

  function handleSelectRole(role: PractitionerRole) {
    setSelectedRole(role);
    setView("difficulty");
  }

  function handleOpenPastChat(session: StoredChatSession) {
    setSelectedPastChatId(session.id);
    setView("past-chat-detail");
  }

  const SelectedIcon = selectedRole?.icon;

  return (
    <MobileFrame label="Practitioner selection dashboard">
      {/* Header switches cleanly per view */}
      {view === "home" && (
        <MobileFrameHeader
          brand="Avelios"
          right={
            <span className="font-mono text-[11px] text-muted">Step 1 / 2</span>
          }
        />
      )}

      {view === "difficulty" && (
        <MobileFrameHeader
          backLabel="Back"
          onBack={() => {
            setSelectedRole(null);
            setView("home");
          }}
          right={
            <span className="font-mono text-[11px] text-muted">Step 2 / 2</span>
          }
        />
      )}

      {view === "past-chats" && (
        <MobileFrameHeader
          backLabel="Dashboard"
          onBack={() => setView("home")}
          center={
            <span className="text-xs font-semibold text-foreground">
              Past chats
            </span>
          }
          right={
            <span className="font-mono text-[11px] text-muted">
              {unfinishedSessions.length}
            </span>
          }
        />
      )}

      {view === "past-chat-detail" && (
        <MobileFrameHeader
          backLabel="Past chats"
          onBack={() => setView("past-chats")}
          center={
            <span className="truncate text-xs font-semibold text-foreground">
              {selectedPastChat?.patientName ?? "Past chat"}
            </span>
          }
          right={
            selectedPastChat ? (
              <TimerBadge seconds={selectedPastChat.elapsedSeconds} showLiveDot />
            ) : null
          }
        />
      )}

      {/* VIEW 1: Role Selection + "Continue where you started..." -> Past chats */}
      {view === "home" && (
        <div className="flex flex-1 flex-col justify-between overflow-y-auto px-5 py-4">
          {/* Role Selection */}
          <section aria-label="Role selection">
            <div className="mb-3">
              <h1 className="text-lg font-semibold tracking-tight text-foreground">
                Select Role
              </h1>
              <p className="mt-0.5 text-xs text-muted">
                Choose a medical specialty to start a new session.
              </p>
            </div>

            <ul className="space-y-2">
              {PRACTITIONER_ROLES.map((role) => {
                const Icon = role.icon;
                return (
                  <li key={role.id}>
                    <DepartmentCard
                      name={role.name}
                      description={role.subtitle}
                      icon={<Icon className="h-4 w-4" />}
                      trailing={
                        <ChevronRight className="h-4 w-4 text-muted transition-transform group-hover:translate-x-0.5 group-hover:text-primary" />
                      }
                      onSelect={() => handleSelectRole(role)}
                    />
                  </li>
                );
              })}
            </ul>
          </section>

          {/* Under role selection: "Continue where you started..." -> Past chats only */}
          <section
            aria-label="Continue where you started"
            className="mt-5 border-t border-border pt-4"
          >
            <h2 className="mb-2.5 text-xs font-semibold tracking-tight text-foreground">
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
      )}

      {/* VIEW 2: Difficulty Selection */}
      {view === "difficulty" && selectedRole && (
        <div className="flex flex-1 flex-col justify-between px-5 py-5">
          <div className="space-y-5">
            <Panel className="flex items-center gap-3.5 p-4">
              {SelectedIcon && (
                <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-lg border border-primary/40 bg-primary/10 text-primary dark:bg-background/70">
                  <SelectedIcon className="h-5 w-5" />
                </div>
              )}
              <div className="min-w-0">
                <span className="font-mono text-[10px] uppercase tracking-wider text-secondary">
                  Selected Role
                </span>
                <h1 className="truncate text-base font-semibold text-foreground">
                  {selectedRole.name}
                </h1>
                <p className="truncate text-xs text-muted">
                  {selectedRole.subtitle}
                </p>
              </div>
            </Panel>

            <DifficultySlider
              label="Difficulty Level"
              value={difficulty}
              onChange={setDifficulty}
              showPresets
              helperText={getDifficultySummary(difficulty)}
            />

            {availableCases.length > 0 && (
              <div className="space-y-2">
                <label
                  htmlFor="mobile-case-select"
                  className="flex items-center gap-1.5 text-xs font-semibold text-foreground"
                >
                  <Sparkles className="h-3.5 w-3.5 text-primary" />
                  <span>Patient Case</span>
                </label>
                <select
                  id="mobile-case-select"
                  value={selectedCaseKey}
                  onChange={(e) => {
                    const nextKey = e.target.value;
                    setSelectedCaseKey(nextKey);
                    const match = availableCases.find((c) => c.key === nextKey);
                    setSelectedPersonalityId(match?.defaultPersonalityId ?? "");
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
                              selectedCaseEntry.defaultPersonalityId) === p.id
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

          <div className="pt-4">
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
          </div>
        </div>
      )}

      {/* VIEW 3: Past Chats List (Unfinished patient chats listed here) */}
      {view === "past-chats" && (
        <div className="flex-1 space-y-2.5 overflow-y-auto px-5 py-4">
          <p className="mb-2 text-xs text-muted">
            Select a patient to continue your consultation.
          </p>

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
                      selected={selectedPastChatId === session.id}
                      onSelect={() => handleOpenPastChat(session)}
                    />
                  </li>
                );
              })}
            </ul>
          )}
        </div>
      )}

      {/* VIEW 4: Selected Past Chat Detail */}
      {view === "past-chat-detail" && selectedPastChat && (
        <>
          <div className="flex flex-1 flex-col gap-3 overflow-hidden px-4 pt-3.5">
            <Panel className="flex items-center justify-between gap-3 p-3.5">
              <div className="min-w-0">
                <div className="text-sm font-semibold text-foreground">
                  {selectedPastChat.patientName}
                </div>
                <div className="truncate text-xs text-muted">
                  {selectedPastChat.roleName} · {selectedPastChat.patientMeta}
                </div>
              </div>
              <span className="shrink-0 rounded-md border border-secondary/40 bg-secondary/10 px-2 py-0.5 font-mono text-[10px] font-medium text-secondary">
                Lv.{selectedPastChat.difficulty}
              </span>
            </Panel>

            <ChatTranscript messages={selectedPastChat.messages} />
          </div>

          <MobileFrameFooter>
            <Link
              href={`/patient?sessionId=${encodeURIComponent(selectedPastChat.id)}`}
              className={buttonVariants({
                variant: "primary",
                size: "lg",
                className: "w-full",
              })}
            >
              Continue Consultation
            </Link>
          </MobileFrameFooter>
        </>
      )}
    </MobileFrame>
  );
}
