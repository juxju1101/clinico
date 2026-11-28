"use client";

import { useEffect, useMemo, useState, useSyncExternalStore } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ChevronRight, History } from "lucide-react";
import {
  getChatSessionsServerSnapshot,
  getChatSessionsSnapshot,
  isUnfinishedSessionStatus,
  subscribeChatSessions,
  type StoredChatSession,
} from "@/lib/chat-sessions";
import {
  PRACTITIONER_ROLES,
  type PractitionerRole,
} from "@/lib/clinical-presets";
import {
  buildSurpriseMeOptions,
  fetchProductionCases,
  generateProductionCaseClient,
  loadProductionCaseClient,
  type ProductionCaseEntry,
} from "@/lib/patient-engine-client";
import {
  CaseCustomizerPanel,
  INITIAL_CUSTOMIZER_STATE,
  type CaseCustomizerState,
} from "@/components/dashboard/CaseCustomizerPanel";
import {
  ChatSessionCard,
  ChatTranscript,
  DepartmentCard,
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
  const [customizer, setCustomizer] = useState<CaseCustomizerState>(
    INITIAL_CUSTOMIZER_STATE
  );
  const [selectedPastChatId, setSelectedPastChatId] = useState<string | null>(
    null
  );
  const [availableCases, setAvailableCases] = useState<ProductionCaseEntry[]>(
    []
  );
  const [isLaunching, setIsLaunching] = useState(false);
  const [launchKind, setLaunchKind] = useState<"start" | "surprise" | null>(
    null
  );

  useEffect(() => {
    void fetchProductionCases().then((cases) => {
      setAvailableCases(cases);
    });
  }, []);

  async function handleStartConsultation() {
    if (!selectedRole || isLaunching) return;
    setIsLaunching(true);
    setLaunchKind("start");
    try {
      const parsedAge =
        customizer.age.trim() !== "" ? Number(customizer.age) : null;
      const validAge =
        parsedAge !== null && Number.isInteger(parsedAge) && parsedAge >= 0 && parsedAge <= 120
          ? parsedAge
          : null;

      const resolvedCaseKey =
        customizer.selectedCaseKey || availableCases[0]?.key || "";
      const loaded =
        customizer.mode === "prebuilt" && resolvedCaseKey
          ? await loadProductionCaseClient(
              resolvedCaseKey,
              customizer.selectedPersonalityId || undefined
            )
          : await generateProductionCaseClient(selectedRole.id, {
              difficulty: customizer.difficulty,
              age: validAge,
              sex: customizer.sex,
              personality: customizer.personality,
              chiefComplaint: customizer.chiefComplaint,
            });

      const params = new URLSearchParams({
        role: selectedRole.id,
        difficulty: String(loaded?.difficulty ?? customizer.difficulty ?? 5),
      });
      if (loaded) {
        params.set("caseKey", loaded.key);
        params.set("personalityId", loaded.personalityId);
      }
      router.push(`/patient?${params.toString()}`);
    } finally {
      setIsLaunching(false);
      setLaunchKind(null);
    }
  }

  async function handleSurpriseMe() {
    if (!selectedRole || isLaunching) return;
    const surprise = buildSurpriseMeOptions(selectedRole.id);
    setCustomizer((prev) => ({
      ...prev,
      mode: "generate",
      difficulty: surprise.difficulty ?? null,
      age: surprise.age !== undefined && surprise.age !== null ? String(surprise.age) : "",
      sex: surprise.sex ?? "any",
      personality: surprise.personality ?? "Any",
      chiefComplaint: "",
    }));
    setIsLaunching(true);
    setLaunchKind("surprise");
    try {
      const loaded = await generateProductionCaseClient(selectedRole.id, surprise);
      const params = new URLSearchParams({
        role: selectedRole.id,
        difficulty: String(loaded?.difficulty ?? surprise.difficulty ?? 5),
      });
      if (loaded) {
        params.set("caseKey", loaded.key);
        params.set("personalityId", loaded.personalityId);
      }
      router.push(`/patient?${params.toString()}`);
    } finally {
      setIsLaunching(false);
      setLaunchKind(null);
    }
  }

  const unfinishedSessions = useMemo(
    () => sessions.filter((s) => isUnfinishedSessionStatus(s.status)),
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
        <div className="flex flex-1 flex-col justify-between overflow-y-auto px-5 py-5">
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

            <CaseCustomizerPanel
              idPrefix="mobile"
              compact
              state={customizer}
              onChange={setCustomizer}
              availableCases={availableCases}
              isLaunching={isLaunching}
              launchKind={launchKind}
              onStartConsultation={() => void handleStartConsultation()}
              onSurpriseMe={() => void handleSurpriseMe()}
            />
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
                      status={
                        session.status === "completed"
                          ? "completed"
                          : "in_progress"
                      }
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
