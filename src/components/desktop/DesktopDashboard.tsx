"use client";

import { useEffect, useMemo, useState, useSyncExternalStore } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ChevronRight, History, Stethoscope } from "lucide-react";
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
  ChatTranscript,
  DesktopFrame,
  DesktopHeader,
  Panel,
  TimerBadge,
  ViewfinderFrame,
  buttonVariants,
} from "@/components/ui";
import { cn } from "@/lib/utils";

type DesktopView = "home" | "past-chats";

function formatScanDuration(seconds: number): string {
  const mins = Math.floor(seconds / 60);
  const secs = Math.max(0, Math.floor(seconds % 60));
  return `${String(mins).padStart(2, "0")}:${String(secs).padStart(2, "0")}`;
}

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
        parsedAge !== null &&
        Number.isInteger(parsedAge) &&
        parsedAge >= 0 &&
        parsedAge <= 120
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
      age:
        surprise.age !== undefined && surprise.age !== null
          ? String(surprise.age)
          : "",
      sex: surprise.sex ?? "any",
      personality: surprise.personality ?? "Any",
      chiefComplaint: "",
    }));
    setIsLaunching(true);
    setLaunchKind("surprise");
    try {
      const loaded = await generateProductionCaseClient(
        selectedRole.id,
        surprise
      );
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
        brand="AVELIOS"
        subtitle={view === "past-chats" ? "Scan Log" : "Clinical Simulation"}
        backLabel={view === "past-chats" ? "Dashboard" : undefined}
        onBack={view === "past-chats" ? () => setView("home") : undefined}
        right={
          view === "past-chats" ? (
            <span className="font-mono text-xs tabular-nums text-[#646D78]">
              {unfinishedSessions.length} active
            </span>
          ) : null
        }
      />

      {/* VIEW 1: Architectural Role Spec-Rows + Razor-Sharp Configuration Panel */}
      {view === "home" && (
        <main className="grid w-full flex-1 grid-cols-1 gap-10 px-6 py-8 sm:px-8 lg:grid-cols-12 lg:gap-12 lg:px-12">
          {/* Left Column: Practitioner Roles Spec-Row List + Continue */}
          <div className="flex flex-col justify-between gap-10 lg:col-span-7 xl:col-span-8">
            <section aria-label="Role selection">
              <div className="mb-6 flex items-baseline justify-between border-b border-white/[0.08] pb-4">
                <div>
                  <span className="font-mono text-[11px] uppercase tracking-[0.14em] text-[#646D78]">
                    01 / Clinical Discipline
                  </span>
                  <h1 className="mt-1 text-2xl font-light tracking-[-0.02em] text-[#F3F5F7] lg:text-3xl">
                    Select Role
                  </h1>
                </div>
                <span className="font-mono text-xs tabular-nums text-[#646D78]">
                  {PRACTITIONER_ROLES.length} specialties
                </span>
              </div>

              <ul className="divide-y divide-white/[0.08] border-b border-white/[0.08]">
                {PRACTITIONER_ROLES.map((role, index) => {
                  const Icon = role.icon;
                  const isSelected = selectedRole?.id === role.id;
                  return (
                    <li key={role.id}>
                      <button
                        type="button"
                        onClick={() => setSelectedRole(role)}
                        className={cn(
                          "group flex w-full items-center justify-between gap-4 px-3 py-4 text-left transition-colors",
                          isSelected
                            ? "bg-[#11151A] text-[#F3F5F7]"
                            : "bg-transparent text-[#9BA3AE] hover:bg-[#11151A]/60 hover:text-[#F3F5F7]"
                        )}
                      >
                        <div className="flex min-w-0 items-center gap-4">
                          <span className="w-6 shrink-0 font-mono text-[11px] tabular-nums text-[#646D78]">
                            {String(index + 1).padStart(2, "0")}
                          </span>
                          <span
                            className={cn(
                              "h-[5px] w-[5px] shrink-0 rounded-full transition-colors",
                              isSelected
                                ? "bg-[#C2F038]"
                                : "bg-white/[0.14] group-hover:bg-white/[0.35]"
                            )}
                          />
                          <Icon
                            className={cn(
                              "h-4 w-4 shrink-0 transition-colors",
                              isSelected ? "text-[#F3F5F7]" : "text-[#646D78]"
                            )}
                          />
                          <div className="min-w-0">
                            <div className="text-sm font-medium text-[#F3F5F7]">
                              {role.name}
                            </div>
                            <p className="truncate text-xs text-[#646D78]">
                              {role.subtitle}
                            </p>
                          </div>
                        </div>

                        <div className="flex shrink-0 items-center gap-3">
                          <span className="hidden font-mono text-[11px] uppercase tracking-wider text-[#646D78] sm:inline">
                            {isSelected ? "Active" : "Select"}
                          </span>
                          <ChevronRight
                            className={cn(
                              "h-4 w-4 transition-transform group-hover:translate-x-0.5",
                              isSelected ? "text-[#C2F038]" : "text-[#646D78]"
                            )}
                          />
                        </div>
                      </button>
                    </li>
                  );
                })}
              </ul>
            </section>

            {/* Under role selection: "Continue where you started..." -> Past chats Scan-Log */}
            <section aria-label="Continue where you started" className="pt-2">
              <div className="mb-3 flex items-center justify-between">
                <h2 className="font-mono text-[11px] uppercase tracking-[0.14em] text-[#646D78]">
                  Continue where you started
                </h2>
                <span className="font-mono text-[11px] tabular-nums text-[#646D78]">
                  {unfinishedSessions.length} open
                </span>
              </div>

              <button
                type="button"
                onClick={() => setView("past-chats")}
                className="group flex w-full items-center justify-between gap-4 border-y border-white/[0.08] px-3 py-4 text-left transition-colors hover:bg-[#11151A]"
              >
                <div className="flex items-center gap-4">
                  <History className="h-4 w-4 text-[#9BA3AE]" />
                  <div>
                    <div className="text-sm font-medium text-[#F3F5F7]">
                      Past chats
                    </div>
                    <p className="text-xs text-[#646D78]">
                      {unfinishedSessions.length > 0
                        ? `${unfinishedSessions.length} unfinished consultations in scan log`
                        : "No unfinished consultations"}
                    </p>
                  </div>
                </div>
                <div className="flex items-center gap-2 text-xs text-[#9BA3AE]">
                  <span className="font-mono text-[11px] uppercase tracking-wider">
                    Open Log
                  </span>
                  <ChevronRight className="h-4 w-4 text-[#646D78] transition-transform group-hover:translate-x-0.5 group-hover:text-[#F3F5F7]" />
                </div>
              </button>
            </section>
          </div>

          {/* Right Column: Razor-Sharp #11151A Technical Configuration Container */}
          <aside
            aria-label="Consultation setup"
            className="flex flex-col lg:col-span-5 xl:col-span-4"
          >
            <Panel
              variant="elevated"
              className="flex flex-1 flex-col justify-between gap-6 p-6 lg:p-7"
            >
              {selectedRole ? (
                <div className="space-y-6">
                  <div className="flex items-center justify-between gap-3 border-b border-white/[0.08] pb-4">
                    <div className="flex min-w-0 items-center gap-3.5">
                      {SelectedIcon && (
                        <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-[2px] border border-white/[0.12] bg-[#0B0E11] text-[#F3F5F7]">
                          <SelectedIcon className="h-4 w-4" />
                        </div>
                      )}
                      <div className="min-w-0">
                        <div className="flex items-center gap-2">
                          <span className="h-[5px] w-[5px] rounded-full bg-[#C2F038]" />
                          <span className="font-mono text-[10px] uppercase tracking-[0.14em] text-[#9BA3AE]">
                            Active Discipline
                          </span>
                        </div>
                        <h2 className="mt-0.5 truncate text-base font-medium text-[#F3F5F7]">
                          {selectedRole.name}
                        </h2>
                        <p className="truncate text-xs text-[#646D78]">
                          {selectedRole.subtitle}
                        </p>
                      </div>
                    </div>
                  </div>

                  <CaseCustomizerPanel
                    idPrefix="desktop"
                    state={customizer}
                    onChange={setCustomizer}
                    availableCases={availableCases}
                    isLaunching={isLaunching}
                    launchKind={launchKind}
                    onStartConsultation={() => void handleStartConsultation()}
                    onSurpriseMe={() => void handleSurpriseMe()}
                  />
                </div>
              ) : (
                <ViewfinderFrame className="flex flex-1 flex-col items-center justify-center gap-3 bg-[#0B0E11] p-8 text-center">
                  <Stethoscope className="h-5 w-5 text-[#646D78]" />
                  <div className="max-w-xs space-y-1.5">
                    <h2 className="text-sm font-medium text-[#F3F5F7]">
                      Choose a Practitioner Role
                    </h2>
                    <p className="text-xs leading-relaxed text-[#646D78]">
                      Select any specialty on the left to configure patient
                      difficulty and start your consultation.
                    </p>
                  </div>
                </ViewfinderFrame>
              )}
            </Panel>
          </aside>
        </main>
      )}

      {/* VIEW 2: Desktop Past Chats Scan-Log Table + Transcript Split */}
      {view === "past-chats" && (
        <main className="grid w-full flex-1 grid-cols-1 gap-8 px-6 py-8 sm:px-8 lg:grid-cols-12 lg:gap-10 lg:px-12">
          <div className="space-y-4 lg:col-span-6 xl:col-span-6">
            <div className="flex items-baseline justify-between border-b border-white/[0.08] pb-3">
              <div>
                <span className="font-mono text-[11px] uppercase tracking-[0.14em] text-[#646D78]">
                  Session Archive
                </span>
                <h1 className="mt-1 text-2xl font-light tracking-[-0.02em] text-[#F3F5F7]">
                  Past chats
                </h1>
              </div>
              <span className="font-mono text-xs tabular-nums text-[#646D78]">
                {unfinishedSessions.length} records
              </span>
            </div>

            {unfinishedSessions.length === 0 ? (
              <div className="border-b border-white/[0.08] py-10 text-center text-xs text-[#646D78]">
                No unfinished chats right now.
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full border-collapse text-left">
                  <thead>
                    <tr className="border-b border-white/[0.08] font-mono text-[10px] uppercase tracking-[0.12em] text-[#646D78]">
                      <th className="py-2.5 pr-3 font-normal">Patient</th>
                      <th className="py-2.5 pr-3 font-normal">Department</th>
                      <th className="py-2.5 pr-3 font-normal">Difficulty</th>
                      <th className="py-2.5 pr-3 font-normal">Duration</th>
                      <th className="py-2.5 text-right font-normal">Action</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-white/[0.08]">
                    {unfinishedSessions.map((session) => {
                      const isSelected = activePastChat?.id === session.id;
                      return (
                        <tr
                          key={session.id}
                          onClick={() => setSelectedPastChatId(session.id)}
                          className={cn(
                            "cursor-pointer transition-colors",
                            isSelected
                              ? "bg-[#11151A]"
                              : "hover:bg-[#11151A]/60"
                          )}
                        >
                          <td className="py-3.5 pr-3">
                            <div className="flex items-center gap-2.5">
                              <span
                                className={cn(
                                  "h-[5px] w-[5px] shrink-0 rounded-full",
                                  isSelected
                                    ? "bg-[#C2F038]"
                                    : "bg-white/[0.14]"
                                )}
                              />
                              <span className="text-xs font-medium text-[#F3F5F7]">
                                {session.patientName}
                              </span>
                            </div>
                          </td>
                          <td className="py-3.5 pr-3 text-xs text-[#9BA3AE]">
                            {session.roleName}
                          </td>
                          <td className="py-3.5 pr-3 font-mono text-xs tabular-nums text-[#9BA3AE]">
                            Lv.{session.difficulty}
                          </td>
                          <td className="py-3.5 pr-3 font-mono text-xs tabular-nums text-[#646D78]">
                            {formatScanDuration(session.elapsedSeconds)}
                          </td>
                          <td className="py-3.5 text-right">
                            <Link
                              href={`/patient?sessionId=${encodeURIComponent(session.id)}`}
                              onClick={(e) => e.stopPropagation()}
                              className="inline-flex items-center gap-1 rounded-full border border-white/[0.14] px-3 py-1 text-[11px] font-medium text-[#F3F5F7] transition-colors hover:border-[#C2F038] hover:text-[#C2F038]"
                            >
                              Resume
                            </Link>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </div>

          <div className="flex flex-col lg:col-span-6 xl:col-span-6">
            {activePastChat ? (
              <Panel
                variant="elevated"
                className="flex h-[calc(100dvh-8.5rem)] min-h-[480px] flex-col overflow-hidden p-6"
              >
                <div className="flex items-center justify-between gap-3 border-b border-white/[0.08] pb-3.5">
                  <div className="min-w-0">
                    <h2 className="text-base font-medium text-[#F3F5F7]">
                      {activePastChat.patientName}
                    </h2>
                    <p className="truncate text-xs text-[#646D78]">
                      {activePastChat.roleName} · {activePastChat.patientMeta}
                    </p>
                  </div>

                  <div className="flex shrink-0 items-center gap-2">
                    <span className="rounded-[2px] border border-white/[0.12] bg-[#0B0E11] px-2 py-0.5 font-mono text-[11px] tabular-nums text-[#9BA3AE]">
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

                <div className="border-t border-white/[0.08] pt-4">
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
              <ViewfinderFrame className="flex h-64 items-center justify-center bg-[#0B0E11] p-6 text-xs text-[#646D78]">
                Select a patient on the left to inspect the conversation.
              </ViewfinderFrame>
            )}
          </div>
        </main>
      )}
    </DesktopFrame>
  );
}
