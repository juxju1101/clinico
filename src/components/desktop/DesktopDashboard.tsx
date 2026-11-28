"use client";

import { useMemo, useState, useSyncExternalStore } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Check, ChevronRight, Shuffle, Stethoscope } from "lucide-react";
import {
  getChatSessionsServerSnapshot,
  getChatSessionsSnapshot,
  subscribeChatSessions,
  type StoredChatSession,
} from "@/lib/chat-sessions";
import {
  PRACTITIONER_ROLES,
  ROLE_PATIENTS,
  getDifficultySummary,
  type PractitionerRole,
} from "@/lib/clinical-presets";
import { useProfileStats } from "@/hooks/useProfileStats";
import { ClinicalPointCloud } from "@/components/desktop/ClinicalPointCloud";
import {
  Button,
  ChatSessionCard,
  ChatTranscript,
  ClinicoLogo,
  DesktopFrame,
  DesktopHeader,
  DifficultySlider,
  Panel,
  TimerBadge,
  buttonVariants,
} from "@/components/ui";

type DesktopView = "home" | "specialties" | "past-chats";

export function DesktopDashboard() {
  const router = useRouter();
  const stats = useProfileStats();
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

  const activePastChat = useMemo<StoredChatSession | undefined>(() => {
    if (unfinishedSessions.length === 0) return undefined;
    return (
      unfinishedSessions.find((s) => s.id === selectedPastChatId) ??
      unfinishedSessions[0]
    );
  }, [unfinishedSessions, selectedPastChatId]);

  const bestSkill = useMemo(() => {
    if (stats.completedCount === 0 || stats.skillAverages.length === 0) {
      return null;
    }
    return [...stats.skillAverages].sort((a, b) => b.percentage - a.percentage)[0];
  }, [stats.completedCount, stats.skillAverages]);

  const selectedSpecialtyStat = selectedRole
    ? stats.specialtyStats.find((item) => item.role.id === selectedRole.id)
    : undefined;

  function handlePickRandomRole() {
    const randomRole =
      PRACTITIONER_ROLES[
        Math.floor(Math.random() * PRACTITIONER_ROLES.length)
      ];
    if (randomRole) setSelectedRole(randomRole);
  }

  const SelectedIcon = selectedRole?.icon;

  return (
    <DesktopFrame
      label="Practitioner desktop dashboard"
      className={view === "specialties" ? "h-dvh overflow-hidden" : undefined}
    >
      <DesktopHeader
        brand="Clinico"
        showBrand={view !== "home"}
        onBrandClick={() => setView("home")}
        subtitle={
          view === "specialties"
            ? "Specialties"
            : view === "past-chats"
              ? "Past chats"
              : undefined
        }
        backLabel={view !== "home" ? "Dashboard" : undefined}
        onBack={view !== "home" ? () => setView("home") : undefined}
        right={
          view === "past-chats" ? (
            <span className="font-mono text-xs text-muted">
              {unfinishedSessions.length} unfinished
            </span>
          ) : null
        }
      />

      {/* VIEW 1: Editorial Hero Landing Screen */}
      {view === "home" && (
        <main className="flex w-full flex-1 flex-col px-6 pb-8 pt-6 sm:px-8 lg:px-12">
          <div className="mb-3">
            <ClinicoLogo size="lg" />
          </div>

          <section
            aria-label="Clinical simulation overview"
            className="my-auto grid w-full grid-cols-1 items-center gap-6 lg:grid-cols-12 lg:gap-8"
          >
            {/* Left: Bold Headline, Subcopy, Pill CTAs & Corner-Bracketed Telemetry Strip */}
            <div className="flex flex-col items-start gap-7 lg:col-span-5">
              <div className="space-y-4">
                <h1 className="text-4xl font-semibold leading-[1.04] tracking-tight text-foreground sm:text-5xl xl:text-[3.4rem]">
                  Every patient,
                  <br />
                  practiced
                  <br />
                  from anywhere.
                </h1>
                <p className="max-w-md text-sm leading-relaxed text-muted sm:text-base">
                  Turn every clinical specialty into an interactive patient
                  consultation you can measure.
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-3">
                <Button
                  variant="primary"
                  size="lg"
                  className="rounded-full px-6"
                  onClick={() => setView("specialties")}
                >
                  Choose a Specialty
                </Button>
                <Button
                  variant="outline"
                  size="lg"
                  className="rounded-full px-6"
                  onClick={() => setView("past-chats")}
                >
                  Past chats ({unfinishedSessions.length})
                </Button>
              </div>

              {/* Corner-bracketed 4-stat telemetry strip */}
              <div className="relative mt-1 w-full max-w-md px-4 py-3">
                <span
                  aria-hidden="true"
                  className="pointer-events-none absolute left-0 top-0 h-2.5 w-2.5 border-l border-t border-border-strong"
                />
                <span
                  aria-hidden="true"
                  className="pointer-events-none absolute right-0 top-0 h-2.5 w-2.5 border-r border-t border-border-strong"
                />
                <span
                  aria-hidden="true"
                  className="pointer-events-none absolute bottom-0 left-0 h-2.5 w-2.5 border-b border-l border-border-strong"
                />
                <span
                  aria-hidden="true"
                  className="pointer-events-none absolute bottom-0 right-0 h-2.5 w-2.5 border-b border-r border-border-strong"
                />

                <dl className="grid grid-cols-4 divide-x divide-border">
                  <div className="pr-3">
                    <dt className="text-[11px] text-muted">Cases</dt>
                    <dd className="mt-1 font-mono text-lg font-semibold tabular-nums text-foreground">
                      {stats.completedCount}
                    </dd>
                  </div>
                  <div className="px-3">
                    <dt className="text-[11px] text-muted">Score</dt>
                    <dd className="mt-1 font-mono text-lg font-semibold tabular-nums text-foreground">
                      {stats.overallScorePct}
                      <span className="ml-0.5 text-xs font-normal text-muted">
                        %
                      </span>
                    </dd>
                  </div>
                  <div className="px-3">
                    <dt className="text-[11px] text-muted">Streak</dt>
                    <dd className="mt-1 font-mono text-lg font-semibold tabular-nums text-foreground">
                      {stats.currentStreakDays}
                      <span className="ml-0.5 text-xs font-normal text-muted">
                        d
                      </span>
                    </dd>
                  </div>
                  <div className="pl-3">
                    <dt className="text-[11px] text-muted">Practice</dt>
                    <dd className="mt-1 font-mono text-lg font-semibold tabular-nums text-foreground">
                      {stats.totalMinutes}
                      <span className="ml-0.5 text-xs font-normal text-muted">
                        m
                      </span>
                    </dd>
                  </div>
                </dl>
              </div>
            </div>

            {/* Right: Interactive 3D Clinical Telemetry Point-Cloud */}
            <div className="lg:col-span-7 lg:-ml-6 xl:-ml-10">
              <ClinicalPointCloud
                topLabel="Specialties"
                topValue="6 Departments"
                topDetail="Cardio · Neuro · Emergency · +3"
                midLabel="Consultations"
                midValue={`${stats.completedCount} completed`}
                midDetail={`${unfinishedSessions.length} active · ${stats.completionRatePct}% rate`}
                bottomLabel="Overall Clinical Score"
                bottomValue={`${stats.overallScorePct}%`}
                bottomUnit="avg"
                bottomDetail={
                  bestSkill
                    ? `Top: ${bestSkill.label} (${bestSkill.percentage}%)`
                    : `${stats.currentStreakDays}d streak · ${stats.totalMinutes}m`
                }
              />
            </div>
          </section>
        </main>
      )}

      {/* VIEW 2: Specialty Selection & Difficulty Configurator */}
      {view === "specialties" && (
        <main className="flex min-h-0 w-full flex-1 flex-col overflow-hidden px-6 py-5 sm:px-8 lg:px-12 lg:py-6">
          {/* Editorial Section Header */}
          <div className="mb-5 flex shrink-0 flex-col gap-1.5">
            <span className="font-mono text-[11px] uppercase tracking-widest text-secondary">
              Clinical Simulation Setup
            </span>
            <h1 className="text-2xl font-semibold tracking-tight text-foreground sm:text-3xl">
              Choose a Specialty
            </h1>
            <p className="max-w-xl text-sm text-muted">
              Select a medical department to configure patient difficulty and
              begin your consultation.
            </p>
          </div>

          <div className="grid min-h-0 w-full flex-1 grid-cols-1 gap-6 overflow-hidden lg:grid-cols-12 lg:gap-8">
            {/* Left Column: Rich 2x3 Specialty Cards (independently scrollable if needed) */}
            <section
              aria-label="Role selection"
              className="min-h-0 overflow-y-auto pr-1 lg:col-span-7 xl:col-span-8"
            >
              <ul className="grid grid-cols-1 gap-3.5 sm:grid-cols-2 xl:grid-cols-3">
                {PRACTITIONER_ROLES.map((role) => {
                  const Icon = role.icon;
                  const isSelected = selectedRole?.id === role.id;
                  const patient = ROLE_PATIENTS[role.id];
                  const specialtyStat = stats.specialtyStats.find(
                    (item) => item.role.id === role.id
                  );

                  return (
                    <li key={role.id}>
                      <button
                        type="button"
                        onClick={() => setSelectedRole(role)}
                        aria-pressed={isSelected}
                        className={
                          isSelected
                            ? "group flex h-full w-full flex-col justify-between rounded-xl border border-primary bg-surface-elevated p-5 text-left shadow-subtle ring-1 ring-primary/30 transition-colors"
                            : "group flex h-full w-full flex-col justify-between rounded-xl border border-border bg-surface p-5 text-left shadow-subtle transition-colors hover:border-primary/45 hover:bg-surface-elevated"
                        }
                      >
                        <div>
                          <div className="flex items-start justify-between gap-3">
                            <div
                              className={
                                isSelected
                                  ? "flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border border-primary bg-primary/15 text-primary transition-colors"
                                  : "flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border border-primary/35 bg-primary/10 text-primary transition-colors group-hover:border-primary/60 dark:border-border dark:bg-background/70"
                              }
                            >
                              <Icon className="h-5 w-5" />
                            </div>

                            {isSelected ? (
                              <span className="inline-flex items-center gap-1 rounded-full border border-primary/40 bg-primary/15 px-2.5 py-0.5 font-mono text-[10px] font-medium text-primary">
                                <Check className="h-3 w-3" />
                                Selected
                              </span>
                            ) : (
                              <ChevronRight className="mt-1 h-4 w-4 text-muted transition-transform group-hover:translate-x-0.5 group-hover:text-primary" />
                            )}
                          </div>

                          <h2 className="mt-3.5 text-base font-semibold tracking-tight text-foreground">
                            {role.name}
                          </h2>
                          <p className="mt-1 text-xs leading-relaxed text-muted">
                            {role.subtitle}
                          </p>
                        </div>

                        <div className="mt-4 flex items-center justify-between gap-2 border-t border-border/80 pt-3 font-mono text-[11px]">
                          <span className="truncate text-muted">
                            {patient?.chart.recordId ?? role.id}
                          </span>
                          <span
                            className={
                              specialtyStat && specialtyStat.completedCount > 0
                                ? "shrink-0 text-primary"
                                : "shrink-0 text-secondary"
                            }
                          >
                            {specialtyStat && specialtyStat.completedCount > 0
                              ? `${specialtyStat.completedCount} cases · ${specialtyStat.averagePct}%`
                              : "Ready"}
                          </span>
                        </div>
                      </button>
                    </li>
                  );
                })}
              </ul>
            </section>

            {/* Right Column: Compact Consultation Setup Panel (independently scrollable if needed) */}
            <aside
              aria-label="Consultation setup"
              className="flex min-h-0 flex-col lg:col-span-5 xl:col-span-4"
            >
              <Panel className="flex max-h-full min-h-0 flex-col gap-5 overflow-y-auto p-5 lg:p-6">
                {selectedRole ? (
                  <>
                    <div className="flex items-center gap-3.5 border-b border-border pb-4">
                      {SelectedIcon && (
                        <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl border border-primary/40 bg-primary/10 text-primary dark:bg-background/70">
                          <SelectedIcon className="h-5 w-5" />
                        </div>
                      )}
                      <div className="min-w-0">
                        <span className="font-mono text-[10px] uppercase tracking-wider text-secondary">
                          Selected Specialty
                        </span>
                        <h2 className="truncate text-lg font-semibold text-foreground">
                          {selectedRole.name}
                        </h2>
                        <p className="truncate text-xs text-muted">
                          {selectedRole.subtitle}
                        </p>
                      </div>
                    </div>

                    <dl className="grid grid-cols-3 divide-x divide-border rounded-lg border border-border bg-surface-muted/50 px-3 py-2.5 text-center">
                      <div className="pr-2">
                        <dt className="text-[10px] text-muted">Completed</dt>
                        <dd className="mt-0.5 font-mono text-sm font-semibold tabular-nums text-foreground">
                          {selectedSpecialtyStat?.completedCount ?? 0}
                        </dd>
                      </div>
                      <div className="px-2">
                        <dt className="text-[10px] text-muted">Specialty Avg</dt>
                        <dd className="mt-0.5 font-mono text-sm font-semibold tabular-nums text-foreground">
                          {selectedSpecialtyStat &&
                          selectedSpecialtyStat.completedCount > 0
                            ? `${selectedSpecialtyStat.averagePct}%`
                            : "—"}
                        </dd>
                      </div>
                      <div className="pl-2">
                        <dt className="text-[10px] text-muted">Difficulty</dt>
                        <dd className="mt-0.5 font-mono text-sm font-semibold tabular-nums text-primary">
                          Lv.{difficulty}
                        </dd>
                      </div>
                    </dl>

                    <DifficultySlider
                      label="Difficulty Level"
                      value={difficulty}
                      onChange={setDifficulty}
                      showPresets
                      helperText={getDifficultySummary(difficulty)}
                    />

                    <div className="space-y-2.5 pt-1">
                      <Button
                        variant="primary"
                        size="lg"
                        className="w-full rounded-full"
                        onClick={handleStartConsultation}
                      >
                        Start Consultation
                      </Button>
                      <Button
                        variant="outline"
                        size="sm"
                        className="w-full rounded-full"
                        onClick={handlePickRandomRole}
                      >
                        <Shuffle className="h-3.5 w-3.5" />
                        Switch Randomly
                      </Button>
                    </div>
                  </>
                ) : (
                  <div className="flex flex-col items-center justify-center gap-4 py-10 text-center">
                    <div className="flex h-14 w-14 items-center justify-center rounded-2xl border border-primary/35 bg-primary/10 text-primary">
                      <Stethoscope className="h-6 w-6" />
                    </div>
                    <div className="max-w-xs space-y-1.5">
                      <h2 className="text-base font-semibold text-foreground">
                        Select a Specialty
                      </h2>
                      <p className="text-xs leading-relaxed text-muted">
                        Click any medical department on the left to choose a
                        difficulty level and launch your session.
                      </p>
                    </div>
                    <Button
                      variant="outline"
                      size="md"
                      className="mt-1 rounded-full px-5"
                      onClick={handlePickRandomRole}
                    >
                      <Shuffle className="h-3.5 w-3.5" />
                      Random Specialty
                    </Button>
                  </div>
                )}
              </Panel>
            </aside>
          </div>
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
