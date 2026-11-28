"use client";

import { useMemo, useState, useSyncExternalStore } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ChevronRight } from "lucide-react";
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
import { useProfileStats } from "@/hooks/useProfileStats";
import {
  Button,
  ChatSessionCard,
  ChatTranscript,
  ClinicoLogo,
  DepartmentCard,
  DifficultySlider,
  MobileFrame,
  MobileFrameFooter,
  MobileFrameHeader,
  Panel,
  TimerBadge,
  buttonVariants,
} from "@/components/ui";

type DashboardView =
  | "home"
  | "specialties"
  | "difficulty"
  | "past-chats"
  | "past-chat-detail";

export function DashboardWindow() {
  const router = useRouter();
  const stats = useProfileStats();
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

  function handleStartConsultation() {
    if (!selectedRole) return;
    const params = new URLSearchParams({
      role: selectedRole.id,
      difficulty: String(difficulty),
      chat: crypto.randomUUID(),
    });
    router.push(`/patient?${params.toString()}`);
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
          brand="Clinico"
          showBrand={false}
          onBrandClick={() => setView("home")}
        />
      )}

      {view === "specialties" && (
        <MobileFrameHeader
          backLabel="Dashboard"
          onBack={() => setView("home")}
          center={
            <span className="text-xs font-semibold text-foreground">
              Specialties
            </span>
          }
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
            setView("specialties");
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

      {/* VIEW 1: Landing Hero */}
      {view === "home" && (
        <div className="flex flex-1 flex-col justify-between overflow-y-auto px-5 py-5">
          <div>
            <ClinicoLogo size="lg" />
          </div>

          <div className="my-auto space-y-6 pt-4">
            <div className="space-y-3">
              <h1 className="text-3xl font-semibold leading-[1.06] tracking-tight text-foreground">
                Every patient,
                <br />
                practiced
                <br />
                from anywhere.
              </h1>
              <p className="text-sm leading-relaxed text-muted">
                Turn every clinical specialty into an interactive patient
                consultation you can measure.
              </p>
            </div>

            <div className="flex flex-col gap-2.5">
              <Button
                variant="primary"
                size="lg"
                className="w-full rounded-full"
                onClick={() => setView("specialties")}
              >
                Choose a Specialty
              </Button>
              <Button
                variant="outline"
                size="lg"
                className="w-full rounded-full"
                onClick={() => setView("past-chats")}
              >
                Past chats ({unfinishedSessions.length})
              </Button>
            </div>
          </div>

          {/* Compact Corner-Bracketed Telemetry Strip */}
          <div className="relative mt-6 px-3.5 py-2.5">
            <span
              aria-hidden="true"
              className="pointer-events-none absolute left-0 top-0 h-2 w-2 border-l border-t border-border-strong"
            />
            <span
              aria-hidden="true"
              className="pointer-events-none absolute right-0 top-0 h-2 w-2 border-r border-t border-border-strong"
            />
            <span
              aria-hidden="true"
              className="pointer-events-none absolute bottom-0 left-0 h-2 w-2 border-b border-l border-border-strong"
            />
            <span
              aria-hidden="true"
              className="pointer-events-none absolute bottom-0 right-0 h-2 w-2 border-b border-r border-border-strong"
            />
            <dl className="grid grid-cols-3 divide-x divide-border text-center">
              <div className="pr-2">
                <dt className="text-[10px] text-muted">Cases</dt>
                <dd className="font-mono text-sm font-semibold tabular-nums text-foreground">
                  {stats.completedCount}
                </dd>
              </div>
              <div className="px-2">
                <dt className="text-[10px] text-muted">Score</dt>
                <dd className="font-mono text-sm font-semibold tabular-nums text-foreground">
                  {stats.overallScorePct}%
                </dd>
              </div>
              <div className="pl-2">
                <dt className="text-[10px] text-muted">Practice</dt>
                <dd className="font-mono text-sm font-semibold tabular-nums text-foreground">
                  {stats.totalMinutes}m
                </dd>
              </div>
            </dl>
          </div>
        </div>
      )}

      {/* VIEW 2: Role Selection (after clicking Choose a Specialty) */}
      {view === "specialties" && (
        <div className="flex flex-1 flex-col overflow-y-auto px-5 py-4">
          <section aria-label="Role selection">
            <div className="mb-3">
              <h1 className="text-xl font-semibold leading-tight tracking-tight text-foreground">
                Choose a Specialty
              </h1>
              <p className="mt-0.5 text-xs text-muted">
                Select a medical specialty to start a new session.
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
        </div>
      )}

      {/* VIEW 3: Difficulty Selection */}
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
          </div>

          <div className="pt-4">
            <Button
              variant="primary"
              size="lg"
              className="w-full rounded-full"
              onClick={handleStartConsultation}
            >
              Start Consultation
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
