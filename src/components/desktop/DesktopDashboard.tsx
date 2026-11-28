"use client";

import {
  Fragment,
  useEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
} from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ChevronDown, ChevronRight } from "lucide-react";
import {
  getChatSessionsServerSnapshot,
  getChatSessionsSnapshot,
  isUnfinishedSessionStatus,
  subscribeChatSessions,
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
import { ClinicalPointCloud } from "@/components/desktop/ClinicalPointCloud";
import { useProfileStats } from "@/hooks/useProfileStats";
import {
  Button,
  ChatTranscript,
  DesktopFrame,
  DesktopHeader,
  TimerBadge,
  ViewfinderFrame,
  buttonVariants,
} from "@/components/ui";
import { cn } from "@/lib/utils";

export function DesktopDashboard() {
  const router = useRouter();
  const stats = useProfileStats();
  const sessions = useSyncExternalStore(
    subscribeChatSessions,
    getChatSessionsSnapshot,
    getChatSessionsServerSnapshot
  );

  const [selectedRole, setSelectedRole] = useState<PractitionerRole>(
    () => PRACTITIONER_ROLES[0]
  );
  const [customizer, setCustomizer] = useState<CaseCustomizerState>(
    INITIAL_CUSTOMIZER_STATE
  );
  const [expandedSessionId, setExpandedSessionId] = useState<string | null>(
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

  const bestSkill = useMemo(() => {
    if (stats.completedCount === 0 || stats.skillAverages.length === 0) {
      return null;
    }
    return [...stats.skillAverages].sort(
      (a, b) => b.percentage - a.percentage
    )[0];
  }, [stats.completedCount, stats.skillAverages]);

  function scrollToWorkspace() {
    document
      .getElementById("clinical-workspace")
      ?.scrollIntoView({ behavior: "smooth", block: "start" });
  }

  return (
    <DesktopFrame label="Practitioner desktop dashboard">
      <DesktopHeader brand="Clinico" subtitle="Clinical Simulation" />

      <main className="flex w-full flex-1 flex-col px-6 pb-16 pt-8 sm:px-8 lg:px-12 lg:pt-10">
        {/* Editorial Hero + Live 3D Clinical Point-Cloud */}
        <section
          aria-label="Clinical simulation overview"
          className="grid w-full grid-cols-1 items-center gap-8 border-b border-white/[0.08] pb-12 lg:grid-cols-12 lg:gap-10"
        >
          <div className="flex flex-col items-start gap-7 lg:col-span-5">
            <div>
              <div className="font-mono text-[10px] uppercase tracking-[0.16em] text-[#646D78]">
                Clinical Simulation // Instrument
              </div>
              <h1 className="mt-3 text-4xl font-light leading-[1.06] tracking-[-0.03em] text-[#F3F5F7] xl:text-5xl">
                Every patient,
                <br />
                assessed in real time.
              </h1>
              <p className="mt-4 max-w-md text-sm leading-relaxed text-[#9BA3AE]">
                Turn every clinical specialty into a live voice or text patient
                consultation with measurable diagnostic telemetry.
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-3">
              <Button
                variant="primary"
                size="lg"
                onClick={scrollToWorkspace}
              >
                Choose a Specialty
              </Button>
              <Button
                variant="outline"
                size="lg"
                disabled={isLaunching}
                onClick={() => void handleSurpriseMe()}
              >
                {isLaunching && launchKind === "surprise"
                  ? "Generating case…"
                  : "Surprise Me"}
              </Button>
            </div>

            {/* Corner-bracketed 4-stat telemetry strip */}
            <ViewfinderFrame className="w-full max-w-md bg-[#0B0E11] px-4 py-3.5">
              <dl className="grid grid-cols-4 divide-x divide-white/[0.08]">
                <div className="pr-3">
                  <dt className="font-mono text-[10px] uppercase tracking-[0.12em] text-[#646D78]">
                    Cases
                  </dt>
                  <dd className="mt-1 font-mono text-lg font-normal tabular-nums text-[#F3F5F7]">
                    {stats.completedCount}
                  </dd>
                </div>
                <div className="px-3">
                  <dt className="font-mono text-[10px] uppercase tracking-[0.12em] text-[#646D78]">
                    Score
                  </dt>
                  <dd className="mt-1 font-mono text-lg font-normal tabular-nums text-[#F3F5F7]">
                    {stats.overallScorePct}
                    <span className="ml-0.5 text-xs text-[#646D78]">%</span>
                  </dd>
                </div>
                <div className="px-3">
                  <dt className="font-mono text-[10px] uppercase tracking-[0.12em] text-[#646D78]">
                    Streak
                  </dt>
                  <dd className="mt-1 font-mono text-lg font-normal tabular-nums text-[#F3F5F7]">
                    {stats.currentStreakDays}
                    <span className="ml-0.5 text-xs text-[#646D78]">d</span>
                  </dd>
                </div>
                <div className="pl-3">
                  <dt className="font-mono text-[10px] uppercase tracking-[0.12em] text-[#646D78]">
                    Practice
                  </dt>
                  <dd className="mt-1 font-mono text-lg font-normal tabular-nums text-[#F3F5F7]">
                    {stats.totalMinutes}
                    <span className="ml-0.5 text-xs text-[#646D78]">m</span>
                  </dd>
                </div>
              </dl>
            </ViewfinderFrame>
          </div>

          <div className="lg:col-span-7">
            <ClinicalPointCloud
              topLabel="Specialties"
              topValue={`${PRACTITIONER_ROLES.length} Departments`}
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

        {/* Clinical Instrument Workspace: Specialty List + Session Log (Left) & Parameter Console (Right) */}
        <div
          id="clinical-workspace"
          className="grid w-full grid-cols-1 gap-12 pt-12 lg:grid-cols-12 lg:items-start lg:gap-14"
        >
          {/* Left Column: Specialty Spec-Row List + Frameless Session Log Table */}
          <div className="flex flex-col lg:col-span-7">
            {/* 01 / Specialties Spec-Row List (No cards, no icons) */}
            <section aria-label="Specialty selection">
            <div className="flex items-baseline justify-between border-b border-white/[0.08] pb-3">
              <span className="font-mono text-[10px] uppercase tracking-[0.14em] text-[#646D78]">
                01 / Specialties
              </span>
              <span className="font-mono text-[11px] tabular-nums text-[#646D78]">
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
                      onClick={() => setSelectedRole(role)}
                      className={cn(
                        "group flex w-full items-center justify-between gap-4 px-3 py-4 text-left transition-colors",
                        isSelected
                          ? "bg-[#11151A] text-[#F3F5F7]"
                          : "bg-transparent text-[#9BA3AE] hover:bg-[#11151A]/50 hover:text-[#F3F5F7]"
                      )}
                    >
                      <div className="flex min-w-0 items-center gap-3.5">
                        <span
                          className={cn(
                            "h-[5px] w-[5px] shrink-0 rounded-full transition-colors",
                            isSelected
                              ? "bg-[#C2F038]"
                              : "bg-white/[0.14] group-hover:bg-white/[0.35]"
                          )}
                        />
                        <div className="min-w-0">
                          <div className="text-[15px] font-normal text-[#F3F5F7]">
                            {role.name}
                          </div>
                          <p className="mt-0.5 truncate text-xs text-[#646D78]">
                            {role.subtitle}
                          </p>
                        </div>
                      </div>

                      <div className="flex shrink-0 items-center gap-3">
                        <span
                          className={cn(
                            "font-mono text-[10px] uppercase tracking-[0.12em]",
                            isSelected ? "text-[#C2F038]" : "text-[#646D78]"
                          )}
                        >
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

          {/* 02 / Frameless Session Log Table */}
          <section aria-label="Session log" className="mt-14">
            <div className="flex items-baseline justify-between border-b border-white/[0.08] pb-3">
              <span className="font-mono text-[10px] uppercase tracking-[0.14em] text-[#646D78]">
                02 / Session Log
              </span>
              <span className="font-mono text-[11px] tabular-nums text-[#646D78]">
                {unfinishedSessions.length} open
              </span>
            </div>

            {unfinishedSessions.length === 0 ? (
              <div className="border-b border-white/[0.08] py-8 text-xs text-[#646D78]">
                No in-progress consultations recorded.
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full border-collapse text-left">
                  <thead>
                    <tr className="border-b border-white/[0.08] font-mono text-[10px] uppercase tracking-[0.12em] text-[#646D78]">
                      <th className="py-3 pr-3 font-normal">Patient</th>
                      <th className="py-3 pr-3 font-normal">Department</th>
                      <th className="py-3 pr-3 font-normal">Level</th>
                      <th className="py-3 pr-3 font-normal">Turns</th>
                      <th className="py-3 text-right font-normal">Resume</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-white/[0.08] border-b border-white/[0.08]">
                    {unfinishedSessions.map((session) => {
                      const isExpanded = expandedSessionId === session.id;
                      return (
                        <Fragment key={session.id}>
                          <tr
                            onClick={() =>
                              setExpandedSessionId(isExpanded ? null : session.id)
                            }
                            className={cn(
                              "cursor-pointer transition-colors",
                              isExpanded
                                ? "bg-[#11151A]"
                                : "hover:bg-[#11151A]/50"
                            )}
                          >
                            <td className="py-3.5 pr-3">
                              <div className="flex items-center gap-2.5">
                                <span
                                  className={cn(
                                    "h-[5px] w-[5px] shrink-0 rounded-full",
                                    isExpanded
                                      ? "bg-[#C2F038]"
                                      : "bg-white/[0.14]"
                                  )}
                                />
                                <span className="text-xs font-normal text-[#F3F5F7]">
                                  {session.patientName}
                                </span>
                                {isExpanded ? (
                                  <ChevronDown className="h-3.5 w-3.5 text-[#646D78]" />
                                ) : (
                                  <ChevronRight className="h-3.5 w-3.5 text-[#646D78]" />
                                )}
                              </div>
                            </td>
                            <td className="py-3.5 pr-3 text-xs text-[#9BA3AE]">
                              {session.roleName}
                            </td>
                            <td className="py-3.5 pr-3 font-mono text-xs tabular-nums text-[#9BA3AE]">
                              Lv.{session.difficulty}
                            </td>
                            <td className="py-3.5 pr-3 font-mono text-xs tabular-nums text-[#646D78]">
                              {session.messages.length}
                            </td>
                            <td className="py-3.5 text-right">
                              <Link
                                href={`/patient?sessionId=${encodeURIComponent(session.id)}`}
                                onClick={(e) => e.stopPropagation()}
                                className="inline-flex items-center rounded-full border border-white/[0.14] px-3 py-1 text-[11px] font-medium text-[#F3F5F7] transition-colors hover:border-[#C2F038] hover:text-[#C2F038]"
                              >
                                Resume
                              </Link>
                            </td>
                          </tr>

                          {isExpanded && (
                            <tr className="bg-[#11151A]">
                              <td colSpan={5} className="p-0">
                                <div className="space-y-5 border-t border-white/[0.08] p-6">
                                  <div className="flex flex-wrap items-center justify-between gap-3 border-b border-white/[0.08] pb-3.5">
                                    <div>
                                      <div className="text-sm font-normal text-[#F3F5F7]">
                                        {session.patientName}
                                      </div>
                                      <div className="mt-0.5 text-xs text-[#646D78]">
                                        {session.roleName} · {session.patientMeta}
                                      </div>
                                    </div>
                                    <div className="flex items-center gap-4">
                                      <TimerBadge
                                        seconds={session.elapsedSeconds}
                                        showLiveDot
                                      />
                                      <Link
                                        href={`/patient?sessionId=${encodeURIComponent(session.id)}`}
                                        className={buttonVariants({
                                          variant: "primary",
                                          size: "sm",
                                        })}
                                      >
                                        Continue consultation
                                      </Link>
                                    </div>
                                  </div>

                                  <ChatTranscript
                                    messages={session.messages}
                                    size="md"
                                    className="max-h-64"
                                  />
                                </div>
                              </td>
                            </tr>
                          )}
                        </Fragment>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </section>
        </div>

        {/* Right Column: Razor-Sharp #11151A Parameter Instrument Console */}
        <aside
          aria-label="Consultation parameters"
          className="lg:sticky lg:top-24 lg:col-span-5"
        >
          <div className="rounded-none border border-white/[0.08] bg-[#11151A] p-8">
            <div className="mb-6 border-b border-white/[0.08] pb-6">
              <div className="flex items-center gap-2 font-mono text-[10px] uppercase tracking-[0.14em] text-[#9BA3AE]">
                <span className="h-[5px] w-[5px] rounded-full bg-[#C2F038]" />
                <span>{selectedRole.name}</span>
              </div>
              <h2 className="mt-2.5 text-xl font-light tracking-[-0.02em] text-[#F3F5F7]">
                Configure clinical parameters.
              </h2>
              <p className="mt-1 text-xs text-[#646D78]">
                {selectedRole.subtitle}
              </p>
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
        </aside>
        </div>
      </main>
    </DesktopFrame>
  );
}
