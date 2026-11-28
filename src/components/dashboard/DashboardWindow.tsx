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
  ChatTranscript,
  MobileFrame,
  MobileFrameFooter,
  MobileFrameHeader,
  Panel,
  TimerBadge,
  buttonVariants,
} from "@/components/ui";

type DashboardView = "home" | "difficulty" | "past-chats" | "past-chat-detail";

function formatScanDuration(seconds: number): string {
  const mins = Math.floor(seconds / 60);
  const secs = Math.max(0, Math.floor(seconds % 60));
  return `${String(mins).padStart(2, "0")}:${String(secs).padStart(2, "0")}`;
}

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
      {view === "home" && (
        <MobileFrameHeader
          brand="AVELIOS"
          right={
            <span className="font-mono text-[11px] tabular-nums text-[#646D78]">
              01 / 02
            </span>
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
            <span className="font-mono text-[11px] tabular-nums text-[#646D78]">
              02 / 02
            </span>
          }
        />
      )}

      {view === "past-chats" && (
        <MobileFrameHeader
          backLabel="Dashboard"
          onBack={() => setView("home")}
          center={
            <span className="text-xs font-medium text-[#F3F5F7]">
              Scan Log
            </span>
          }
          right={
            <span className="font-mono text-[11px] tabular-nums text-[#646D78]">
              {unfinishedSessions.length}
            </span>
          }
        />
      )}

      {view === "past-chat-detail" && (
        <MobileFrameHeader
          backLabel="Scan Log"
          onBack={() => setView("past-chats")}
          center={
            <span className="truncate text-xs font-medium text-[#F3F5F7]">
              {selectedPastChat?.patientName ?? "Past chat"}
            </span>
          }
          right={
            selectedPastChat ? (
              <TimerBadge
                seconds={selectedPastChat.elapsedSeconds}
                showLiveDot
              />
            ) : null
          }
        />
      )}

      {/* VIEW 1: Role Selection Spec-Rows + Past Chats */}
      {view === "home" && (
        <div className="flex flex-1 flex-col justify-between overflow-y-auto px-5 py-5">
          <section aria-label="Role selection">
            <div className="mb-3 border-b border-white/[0.08] pb-3">
              <span className="font-mono text-[10px] uppercase tracking-[0.14em] text-[#646D78]">
                Clinical Discipline
              </span>
              <h1 className="mt-0.5 text-xl font-light tracking-[-0.02em] text-[#F3F5F7]">
                Select Role
              </h1>
            </div>

            <ul className="divide-y divide-white/[0.08] border-b border-white/[0.08]">
              {PRACTITIONER_ROLES.map((role, index) => {
                const Icon = role.icon;
                return (
                  <li key={role.id}>
                    <button
                      type="button"
                      onClick={() => handleSelectRole(role)}
                      className="group flex w-full items-center justify-between gap-3 py-3.5 text-left transition-colors hover:bg-[#11151A]"
                    >
                      <div className="flex min-w-0 items-center gap-3">
                        <span className="w-5 shrink-0 font-mono text-[10px] tabular-nums text-[#646D78]">
                          {String(index + 1).padStart(2, "0")}
                        </span>
                        <Icon className="h-4 w-4 shrink-0 text-[#9BA3AE]" />
                        <div className="min-w-0">
                          <div className="text-sm font-medium text-[#F3F5F7]">
                            {role.name}
                          </div>
                          <p className="truncate text-xs text-[#646D78]">
                            {role.subtitle}
                          </p>
                        </div>
                      </div>
                      <ChevronRight className="h-4 w-4 shrink-0 text-[#646D78] transition-transform group-hover:translate-x-0.5 group-hover:text-[#C2F038]" />
                    </button>
                  </li>
                );
              })}
            </ul>
          </section>

          <section aria-label="Continue where you started" className="mt-6">
            <h2 className="mb-2 font-mono text-[10px] uppercase tracking-[0.14em] text-[#646D78]">
              Continue where you started
            </h2>

            <button
              type="button"
              onClick={() => setView("past-chats")}
              className="group flex w-full items-center justify-between gap-3 border-y border-white/[0.08] py-3.5 text-left transition-colors hover:bg-[#11151A]"
            >
              <div className="flex items-center gap-3">
                <History className="h-4 w-4 text-[#9BA3AE]" />
                <div>
                  <div className="text-sm font-medium text-[#F3F5F7]">
                    Past chats
                  </div>
                  <p className="text-xs text-[#646D78]">
                    {unfinishedSessions.length > 0
                      ? `${unfinishedSessions.length} unfinished consultations`
                      : "No unfinished consultations"}
                  </p>
                </div>
              </div>
              <ChevronRight className="h-4 w-4 shrink-0 text-[#646D78] transition-transform group-hover:translate-x-0.5 group-hover:text-[#F3F5F7]" />
            </button>
          </section>
        </div>
      )}

      {/* VIEW 2: Difficulty & Case Configuration */}
      {view === "difficulty" && selectedRole && (
        <div className="flex flex-1 flex-col justify-between overflow-y-auto px-5 py-5">
          <div className="space-y-5">
            <Panel variant="elevated" className="flex items-center gap-3.5 p-4">
              {SelectedIcon && (
                <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-[2px] border border-white/[0.12] bg-[#0B0E11] text-[#F3F5F7]">
                  <SelectedIcon className="h-4 w-4" />
                </div>
              )}
              <div className="min-w-0">
                <div className="flex items-center gap-1.5">
                  <span className="h-[5px] w-[5px] rounded-full bg-[#C2F038]" />
                  <span className="font-mono text-[10px] uppercase tracking-[0.14em] text-[#9BA3AE]">
                    Active Discipline
                  </span>
                </div>
                <h1 className="mt-0.5 truncate text-base font-medium text-[#F3F5F7]">
                  {selectedRole.name}
                </h1>
                <p className="truncate text-xs text-[#646D78]">
                  {selectedRole.subtitle}
                </p>
              </div>
            </Panel>

            <Panel variant="elevated" className="p-4">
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
            </Panel>
          </div>
        </div>
      )}

      {/* VIEW 3: Past Chats Scan-Log List */}
      {view === "past-chats" && (
        <div className="flex-1 overflow-y-auto px-5 py-4">
          <p className="mb-3 text-xs text-[#646D78]">
            Select a patient to inspect and continue your consultation.
          </p>

          {unfinishedSessions.length === 0 ? (
            <div className="border-y border-white/[0.08] py-8 text-center text-xs text-[#646D78]">
              No unfinished chats right now.
            </div>
          ) : (
            <ul className="divide-y divide-white/[0.08] border-y border-white/[0.08]">
              {unfinishedSessions.map((session) => (
                <li key={session.id}>
                  <button
                    type="button"
                    onClick={() => handleOpenPastChat(session)}
                    className="group flex w-full items-center justify-between gap-3 py-3.5 text-left transition-colors hover:bg-[#11151A]"
                  >
                    <div className="min-w-0 space-y-1">
                      <div className="flex items-center gap-2">
                        <span className="h-[5px] w-[5px] rounded-full bg-[#C2F038]" />
                        <span className="text-xs font-medium text-[#F3F5F7]">
                          {session.patientName}
                        </span>
                        <span className="font-mono text-[11px] tabular-nums text-[#9BA3AE]">
                          Lv.{session.difficulty}
                        </span>
                      </div>
                      <div className="truncate text-[11px] text-[#646D78]">
                        {session.roleName} ·{" "}
                        {formatScanDuration(session.elapsedSeconds)}
                      </div>
                    </div>
                    <ChevronRight className="h-4 w-4 shrink-0 text-[#646D78] group-hover:text-[#F3F5F7]" />
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}

      {/* VIEW 4: Selected Past Chat Detail */}
      {view === "past-chat-detail" && selectedPastChat && (
        <>
          <div className="flex flex-1 flex-col gap-3 overflow-hidden px-4 pt-3.5">
            <Panel
              variant="elevated"
              className="flex items-center justify-between gap-3 p-3.5"
            >
              <div className="min-w-0">
                <div className="text-sm font-medium text-[#F3F5F7]">
                  {selectedPastChat.patientName}
                </div>
                <div className="truncate text-xs text-[#646D78]">
                  {selectedPastChat.roleName} · {selectedPastChat.patientMeta}
                </div>
              </div>
              <span className="shrink-0 rounded-[2px] border border-white/[0.12] bg-[#0B0E11] px-2 py-0.5 font-mono text-[10px] tabular-nums text-[#9BA3AE]">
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
