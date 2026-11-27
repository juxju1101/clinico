"use client";

import { useMemo, useState, useSyncExternalStore } from "react";
import Link from "next/link";
import { ChevronRight, History } from "lucide-react";
import { cn } from "@/lib/utils";
import {
  getChatSessionsServerSnapshot,
  getChatSessionsSnapshot,
  subscribeChatSessions,
  type StoredChatSession,
} from "@/lib/chat-sessions";
import {
  DIFFICULTY_TIERS,
  PRACTITIONER_ROLES,
  getDifficultySummary,
  type PractitionerRole,
} from "@/lib/clinical-presets";
import {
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

            <div className="space-y-3">
              <span className="text-sm font-medium text-foreground">
                Difficulty Level
              </span>

              <div className="grid grid-cols-3 gap-2">
                {DIFFICULTY_TIERS.map((tier) => {
                  const isActive =
                    (tier.id === "easy" && difficulty <= 3) ||
                    (tier.id === "medium" &&
                      difficulty >= 4 &&
                      difficulty <= 7) ||
                    (tier.id === "hard" && difficulty >= 8);
                  return (
                    <button
                      key={tier.id}
                      type="button"
                      onClick={() => setDifficulty(tier.level)}
                      className={cn(
                        "rounded-xl border px-2.5 py-2.5 text-center transition-colors",
                        isActive
                          ? "border-primary bg-surface-elevated text-foreground shadow-subtle"
                          : "border-border bg-surface text-muted hover:border-border-strong hover:text-foreground"
                      )}
                    >
                      <div className="text-xs font-medium">{tier.label}</div>
                      <div className="mt-0.5 font-mono text-[11px] text-secondary">
                        Lv. {tier.level}
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>

            <DifficultySlider
              label="Fine-tune intensity"
              value={difficulty}
              onChange={setDifficulty}
              helperText={getDifficultySummary(difficulty)}
            />
          </div>

          <div className="pt-4">
            <Link
              href={`/patient?role=${encodeURIComponent(selectedRole.id)}&difficulty=${difficulty}`}
              className={buttonVariants({
                variant: "primary",
                size: "lg",
                className: "w-full",
              })}
            >
              Start Consultation
            </Link>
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
