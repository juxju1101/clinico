"use client";

import {
  useEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
} from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ChevronRight } from "lucide-react";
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
import { useProfileStats } from "@/hooks/useProfileStats";
import {
  ChatTranscript,
  LidarDotMatrix,
  MobileFrame,
  MobileFrameFooter,
  MobileFrameHeader,
  TimerBadge,
  ViewfinderFrame,
  buttonVariants,
} from "@/components/ui";

type DashboardView = "home" | "difficulty" | "session-detail";

export function DashboardWindow() {
  const router = useRouter();
  const stats = useProfileStats();
  const sessions = useSyncExternalStore(
    subscribeChatSessions,
    getChatSessionsSnapshot,
    getChatSessionsServerSnapshot
  );

  const [view, setView] = useState<DashboardView>("home");
  const [selectedRole, setSelectedRole] = useState<PractitionerRole>(
    () => PRACTITIONER_ROLES[0]
  );
  const [customizer, setCustomizer] = useState<CaseCustomizerState>(
    INITIAL_CUSTOMIZER_STATE
  );
  const [selectedSessionId, setSelectedSessionId] = useState<string | null>(
    null
  );
  const [availableCases, setAvailableCases] = useState<ProductionCaseEntry[]>(
    []
  );
  const [isLaunching, setIsLaunching] = useState(false);
  const [launchKind, setLaunchKind] = useState<"start" | "surprise" | null>(
    null
  );
  const isLaunchingRef = useRef(false);

  useEffect(() => {
    void fetchProductionCases().then((cases) => {
      setAvailableCases(cases);
    });
  }, []);

  async function handleStartConsultation() {
    if (isLaunchingRef.current) return;
    isLaunchingRef.current = true;
    setIsLaunching(true);
    setLaunchKind("start");
    let navigated = false;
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
      navigated = true;
      router.push(`/patient?${params.toString()}`);
    } finally {
      if (!navigated) {
        isLaunchingRef.current = false;
        setIsLaunching(false);
        setLaunchKind(null);
      }
    }
  }

  async function handleSurpriseMe() {
    if (isLaunchingRef.current) return;
    isLaunchingRef.current = true;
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
    let navigated = false;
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
      navigated = true;
      router.push(`/patient?${params.toString()}`);
    } finally {
      if (!navigated) {
        isLaunchingRef.current = false;
        setIsLaunching(false);
        setLaunchKind(null);
      }
    }
  }

  const unfinishedSessions = useMemo(
    () => sessions.filter((s) => isUnfinishedSessionStatus(s.status)),
    [sessions]
  );

  const selectedSession = useMemo<StoredChatSession | undefined>(
    () => unfinishedSessions.find((s) => s.id === selectedSessionId),
    [unfinishedSessions, selectedSessionId]
  );

  function handleSelectRole(role: PractitionerRole) {
    setSelectedRole(role);
    setView("difficulty");
  }

  function handleInspectSession(session: StoredChatSession) {
    setSelectedSessionId(session.id);
    setView("session-detail");
  }

  return (
    <MobileFrame label="Practitioner selection dashboard">
      {view === "home" && (
        <MobileFrameHeader
          brand="Clinico"
          right={
            <span className="font-mono text-[10px] tabular-nums text-[#646D78]">
              01 / 02
            </span>
          }
        />
      )}

      {view === "difficulty" && (
        <MobileFrameHeader
          backLabel="Specialties"
          onBack={() => setView("home")}
          right={
            <span className="font-mono text-[10px] tabular-nums text-[#646D78]">
              02 / 02
            </span>
          }
        />
      )}

      {view === "session-detail" && (
        <MobileFrameHeader
          backLabel="Dashboard"
          onBack={() => setView("home")}
          center={
            <span className="truncate text-xs font-normal text-[#F3F5F7]">
              {selectedSession?.patientName ?? "Session log"}
            </span>
          }
          right={
            selectedSession ? (
              <TimerBadge
                seconds={selectedSession.elapsedSeconds}
                showLiveDot
              />
            ) : null
          }
        />
      )}

      {/* VIEW 1: Editorial Hero + Specialty Spec-Rows + Inline Session Log */}
      {view === "home" && (
        <div className="flex-1 overflow-y-auto px-5 py-6">
          <section
            aria-label="Clinical simulation overview"
            className="relative overflow-hidden border-b border-white/[0.08] pb-6"
          >
            <LidarDotMatrix variant="radial" className="-inset-x-4 -top-4" />
            <div className="relative z-10">
              <div className="font-mono text-[10px] uppercase tracking-[0.14em] text-[#646D78]">
                Clinical Simulation
              </div>
              <h1 className="mt-2 text-2xl font-light leading-[1.1] tracking-[-0.03em] text-[#F3F5F7]">
                Every patient, assessed in real time.
              </h1>
              <p className="mt-2.5 text-xs leading-relaxed text-[#9BA3AE]">
                Select a specialty to calibrate parameters and begin.
              </p>

              <ViewfinderFrame className="mt-5 bg-[#0B0E11] px-3 py-2.5">
                <dl className="grid grid-cols-3 divide-x divide-white/[0.08] text-center">
                  <div className="pr-2">
                    <dt className="font-mono text-[9px] uppercase tracking-[0.12em] text-[#646D78]">
                      Cases
                    </dt>
                    <dd className="mt-0.5 font-mono text-sm font-normal tabular-nums text-[#F3F5F7]">
                      {stats.completedCount}
                    </dd>
                  </div>
                  <div className="px-2">
                    <dt className="font-mono text-[9px] uppercase tracking-[0.12em] text-[#646D78]">
                      Score
                    </dt>
                    <dd className="mt-0.5 font-mono text-sm font-normal tabular-nums text-[#F3F5F7]">
                      {stats.overallScorePct}%
                    </dd>
                  </div>
                  <div className="pl-2">
                    <dt className="font-mono text-[9px] uppercase tracking-[0.12em] text-[#646D78]">
                      Practice
                    </dt>
                    <dd className="mt-0.5 font-mono text-sm font-normal tabular-nums text-[#F3F5F7]">
                      {stats.totalMinutes}m
                    </dd>
                  </div>
                </dl>
              </ViewfinderFrame>
            </div>
          </section>

          <section aria-label="Specialty selection" className="mt-7">
            <div className="flex items-baseline justify-between border-b border-white/[0.08] pb-2">
              <span className="font-mono text-[10px] uppercase tracking-[0.14em] text-[#646D78]">
                01 / Specialties
              </span>
              <span className="font-mono text-[10px] tabular-nums text-[#646D78]">
                {String(PRACTITIONER_ROLES.length).padStart(2, "0")}
              </span>
            </div>

            <ul className="divide-y divide-white/[0.08] border-b border-white/[0.08]">
              {PRACTITIONER_ROLES.map((role) => {
                const isSelected = selectedRole.id === role.id;
                return (
                  <li key={role.id}>
                    <button
                      type="button"
                      onClick={() => handleSelectRole(role)}
                      className="group flex w-full items-center justify-between gap-3 py-3.5 text-left transition-colors hover:bg-[#11151A]"
                    >
                      <div className="flex min-w-0 items-center gap-3">
                        <span
                          className={
                            isSelected
                              ? "h-[5px] w-[5px] shrink-0 rounded-full bg-[#C2F038]"
                              : "h-[5px] w-[5px] shrink-0 rounded-full bg-white/[0.16]"
                          }
                        />
                        <div className="min-w-0">
                          <div className="text-sm font-normal text-[#F3F5F7]">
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

          <section aria-label="Session log" className="mt-8 pb-2">
            <div className="flex items-baseline justify-between border-b border-white/[0.08] pb-2">
              <span className="font-mono text-[10px] uppercase tracking-[0.14em] text-[#646D78]">
                02 / Session Log
              </span>
              <span className="font-mono text-[10px] tabular-nums text-[#646D78]">
                {unfinishedSessions.length} open
              </span>
            </div>

            {unfinishedSessions.length === 0 ? (
              <div className="border-b border-white/[0.08] py-6 text-xs text-[#646D78]">
                No in-progress consultations recorded.
              </div>
            ) : (
              <ul className="divide-y divide-white/[0.08] border-b border-white/[0.08]">
                {unfinishedSessions.map((session) => (
                  <li
                    key={session.id}
                    className="flex items-center justify-between gap-3 py-3.5"
                  >
                    <button
                      type="button"
                      onClick={() => handleInspectSession(session)}
                      className="min-w-0 flex-1 text-left"
                    >
                      <div className="flex items-center gap-2">
                        <span className="h-[5px] w-[5px] shrink-0 rounded-full bg-[#C2F038]" />
                        <span className="truncate text-xs font-normal text-[#F3F5F7]">
                          {session.patientName}
                        </span>
                      </div>
                      <div className="mt-0.5 truncate pl-3.5 font-mono text-[10px] tabular-nums text-[#646D78]">
                        {session.roleName} · Lv.{session.difficulty} ·{" "}
                        {session.messages.length}{" "}
                        {session.messages.length === 1 ? "turn" : "turns"}
                      </div>
                    </button>

                    <Link
                      href={`/patient?sessionId=${encodeURIComponent(session.id)}`}
                      className="shrink-0 rounded-full border border-white/[0.14] px-3 py-1 text-[11px] font-medium text-[#F3F5F7] transition-colors hover:border-[#C2F038] hover:text-[#C2F038]"
                    >
                      Resume
                    </Link>
                  </li>
                ))}
              </ul>
            )}
          </section>
        </div>
      )}

      {/* VIEW 2: Sharp #11151A Parameter Instrument Console */}
      {view === "difficulty" && (
        <div className="flex-1 overflow-y-auto bg-[#11151A] px-5 py-6">
          <div className="mb-5 border-b border-white/[0.08] pb-5">
            <div className="flex items-center gap-2 font-mono text-[10px] uppercase tracking-[0.14em] text-[#9BA3AE]">
              <span className="h-[5px] w-[5px] rounded-full bg-[#C2F038]" />
              <span>{selectedRole.name}</span>
            </div>
            <h1 className="mt-2 text-lg font-light tracking-[-0.02em] text-[#F3F5F7]">
              Configure clinical parameters.
            </h1>
            <p className="mt-1 text-xs text-[#646D78]">
              {selectedRole.subtitle}
            </p>
          </div>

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
      )}

      {/* VIEW 3: Inspected Session Log Detail */}
      {view === "session-detail" && selectedSession && (
        <>
          <div className="flex flex-1 flex-col gap-3 overflow-hidden px-5 pt-4">
            <div className="flex items-baseline justify-between gap-3 border-b border-white/[0.08] pb-3.5">
              <div className="min-w-0">
                <div className="text-sm font-normal text-[#F3F5F7]">
                  {selectedSession.patientName}
                </div>
                <div className="mt-0.5 truncate text-xs text-[#646D78]">
                  {selectedSession.roleName} · {selectedSession.patientMeta}
                </div>
              </div>
              <span className="shrink-0 font-mono text-[11px] tabular-nums text-[#9BA3AE]">
                Lv.{selectedSession.difficulty}
              </span>
            </div>

            <ChatTranscript messages={selectedSession.messages} />
          </div>

          <MobileFrameFooter>
            <Link
              href={`/patient?sessionId=${encodeURIComponent(selectedSession.id)}`}
              className={buttonVariants({
                variant: "primary",
                size: "lg",
                className: "w-full",
              })}
            >
              Continue consultation
            </Link>
          </MobileFrameFooter>
        </>
      )}
    </MobileFrame>
  );
}
