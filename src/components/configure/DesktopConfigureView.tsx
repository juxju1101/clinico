"use client";

import { BRUNETTE_CHILD_MIN_AGE } from "@/modules/avatar/brunetteVariants";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ChevronRight } from "lucide-react";
import {
  PRACTITIONER_ROLES,
  type PractitionerRole,
} from "@/lib/clinical-presets";
import {
  buildSurpriseMeOptions,
  fetchProductionCases,
  filterPrebuiltCasesForRole,
  loadProductionCaseClient,
  type ProductionCaseEntry,
} from "@/lib/patient-engine-client";
import {
  generateProductionCaseStream,
  type GenerationStreamProgress,
} from "@/lib/patient-engine-stream";
import {
  CaseCustomizerPanel,
  INITIAL_CUSTOMIZER_STATE,
  type CaseCustomizerState,
} from "@/components/dashboard/CaseCustomizerPanel";
import { SharePatientModal } from "@/components/share/SharePatientModal";
import { DesktopFrame, DesktopHeader } from "@/components/ui";
import { useSharePatient } from "@/hooks/useSharePatient";
import { buildStartSharedConsultationHref } from "@/lib/shared-patients";
import { cn } from "@/lib/utils";

export function DesktopConfigureView() {
  const router = useRouter();
  const [selectedRole, setSelectedRole] = useState<PractitionerRole>(
    () => PRACTITIONER_ROLES[0]
  );
  const [customizer, setCustomizer] = useState<CaseCustomizerState>(
    INITIAL_CUSTOMIZER_STATE
  );
  const [catalog, setCatalog] = useState<ProductionCaseEntry[]>(
    []
  );
  const availableCases = filterPrebuiltCasesForRole(catalog, selectedRole.id);
  const [isLaunching, setIsLaunching] = useState(false);
  const [launchKind, setLaunchKind] = useState<
    "start" | "surprise" | "share" | null
  >(null);
  const [generationProgress, setGenerationProgress] =
    useState<GenerationStreamProgress | null>(null);
  const [launchError, setLaunchError] = useState<string | null>(null);
  const launchRequestRef = useRef<AbortController | null>(null);
  const {
    isModalOpen: isShareModalOpen,
    shareResult,
    shareError,
    sharePatient,
    closeModal: closeShareModal,
  } = useSharePatient();

  useEffect(() => () => launchRequestRef.current?.abort(), []);

  useEffect(() => {
    void fetchProductionCases().then((cases) => {
      setCatalog(cases);
    });
  }, []);

  async function handleStartConsultation() {
    if (launchRequestRef.current) return;
    const launchRequest = new AbortController();
    launchRequestRef.current = launchRequest;
    setLaunchError(null);
    setIsLaunching(true);
    setLaunchKind("start");
    setGenerationProgress(
      customizer.mode === "prebuilt"
        ? null
        : {
            step: 1,
            totalSteps: 4,
            label: "Validating clinical parameters",
            elapsedMs: 0,
          }
    );
    try {
      const validAge =
        typeof customizer.age === "number" &&
        Number.isInteger(customizer.age) &&
        customizer.age >= BRUNETTE_CHILD_MIN_AGE &&
        customizer.age <= 90
          ? customizer.age
          : null;

      const selectedCase = availableCases.find((entry) => entry.key === customizer.selectedCaseKey);
      const resolvedCaseKey = selectedCase?.key ?? availableCases[0]?.key;
      const loaded =
        customizer.mode === "prebuilt"
          ? (resolvedCaseKey
              ? await loadProductionCaseClient(
                  resolvedCaseKey,
                  selectedCase ? customizer.selectedPersonalityId || undefined : undefined
                )
              : null)
          : await generateProductionCaseStream(selectedRole.id, {
              difficulty: customizer.difficulty,
              age: validAge,
              sex: customizer.sex,
              signal: launchRequest.signal,
              onProgress: setGenerationProgress,
            });

      if (launchRequest.signal.aborted) return;
      if (!loaded) {
        setLaunchError(availableCases.length > 0
          ? "Could not prepare the requested patient. Retry, lower the difficulty, or choose a prebuilt case."
          : "Could not prepare the requested patient. Retry or lower the difficulty.");
        return;
      }
      const params = new URLSearchParams({
        role: selectedRole.id,
        difficulty: String(loaded.difficulty),
        caseKey: loaded.key,
        personalityId: loaded.personalityId,
      });
      router.push(`/patient?${params.toString()}`);
    } catch {
      setLaunchError("Unable to launch consultation. Please try again.");
    } finally {
      launchRequestRef.current = null;
      if (!launchRequest.signal.aborted) {
        setIsLaunching(false);
        setLaunchKind(null);
        setGenerationProgress(null);
      }
    }
  }

  async function handleSurpriseMe() {
    if (launchRequestRef.current) return;
    const launchRequest = new AbortController();
    launchRequestRef.current = launchRequest;
    setLaunchError(null);
    setIsLaunching(true);
    setLaunchKind("surprise");
    setGenerationProgress({
      step: 1,
      totalSteps: 4,
      label: "Validating clinical parameters",
      elapsedMs: 0,
    });
    try {
      const surprise = buildSurpriseMeOptions(selectedRole.id);
      const loaded = await generateProductionCaseStream(selectedRole.id, {
        ...surprise,
        signal: launchRequest.signal,
        onProgress: setGenerationProgress,
      });
      if (launchRequest.signal.aborted) return;
      if (!loaded) {
        setLaunchError(availableCases.length > 0
          ? "Could not prepare the requested patient. Retry, lower the difficulty, or choose a prebuilt case."
          : "Could not prepare the requested patient. Retry or lower the difficulty.");
        return;
      }
      const params = new URLSearchParams({
        role: selectedRole.id,
        difficulty: String(loaded.difficulty),
        caseKey: loaded.key,
        personalityId: loaded.personalityId,
      });
      router.push(`/patient?${params.toString()}`);
    } catch {
      setLaunchError("Unable to launch Surprise Me consultation. Please try again.");
    } finally {
      launchRequestRef.current = null;
      if (!launchRequest.signal.aborted) {
        setIsLaunching(false);
        setLaunchKind(null);
        setGenerationProgress(null);
      }
    }
  }

  async function handleSharePatient() {
    if (launchRequestRef.current) return;
    const launchRequest = new AbortController();
    launchRequestRef.current = launchRequest;
    setLaunchError(null);
    setIsLaunching(true);
    setLaunchKind("share");
    setGenerationProgress(
      customizer.mode === "prebuilt"
        ? null
        : {
            step: 1,
            totalSteps: 4,
            label: "Validating clinical parameters",
            elapsedMs: 0,
          }
    );
    try {
      const validAge =
        typeof customizer.age === "number" &&
        Number.isInteger(customizer.age) &&
        customizer.age >= BRUNETTE_CHILD_MIN_AGE &&
        customizer.age <= 90
          ? customizer.age
          : null;

      const selectedCase = availableCases.find(
        (entry) => entry.key === customizer.selectedCaseKey
      );
      const resolvedCaseKey = selectedCase?.key ?? availableCases[0]?.key;
      const loaded =
        customizer.mode === "prebuilt"
          ? resolvedCaseKey
            ? await loadProductionCaseClient(
                resolvedCaseKey,
                selectedCase
                  ? customizer.selectedPersonalityId || undefined
                  : undefined
              )
            : null
          : await generateProductionCaseStream(selectedRole.id, {
              difficulty: customizer.difficulty,
              age: validAge,
              sex: customizer.sex,
              signal: launchRequest.signal,
              onProgress: setGenerationProgress,
            });

      if (launchRequest.signal.aborted) return;
      if (!loaded) {
        setLaunchError(
          availableCases.length > 0
            ? "Could not prepare the requested patient. Retry, lower the difficulty, or choose a prebuilt case."
            : "Could not prepare the requested patient. Retry or lower the difficulty."
        );
        return;
      }

      await sharePatient({
        loadedCase: loaded,
        roleId: selectedRole.id,
        caseKey: loaded.key,
        caseId: loaded.caseId,
        personalityId: loaded.personalityId,
      });
    } catch {
      setLaunchError("Unable to create shareable patient. Please try again.");
    } finally {
      launchRequestRef.current = null;
      if (!launchRequest.signal.aborted) {
        setIsLaunching(false);
        setLaunchKind(null);
        setGenerationProgress(null);
      }
    }
  }

  return (
    <DesktopFrame label="Configure clinical consultation" lockedViewport>
      <DesktopHeader
        brand="Clinico"
        subtitle="Configure Consultation"
        backLabel="Overview"
        backHref="/"
        right={
          <Link
            href="/configure"
            aria-current="page"
            className="inline-flex h-8 items-center gap-1.5 rounded-full border border-[var(--accent-primary)] bg-[var(--accent-primary-soft)] px-3.5 text-[13px] font-medium text-[var(--accent-primary)]"
          >
            Consult
          </Link>
        }
      />

      <main className="flex min-h-0 w-full flex-1 flex-col overflow-hidden overflow-x-hidden px-6 py-8 sm:px-8 lg:px-12 lg:py-10">
        <div className="grid h-full min-h-0 w-full flex-1 grid-cols-1 gap-12 lg:grid-cols-12 lg:items-start lg:gap-14">
          {/* Left Column: 01 / Specialties Spec-Row List */}
          <div className="flex max-h-full min-h-0 flex-col overflow-y-auto overflow-x-hidden lg:col-span-7">
            <section aria-label="Specialty selection">
              <div className="flex items-baseline justify-between border-b border-[var(--border-hairline)] pb-3">
                <span className="font-mono text-xs uppercase tracking-[0.12em] text-[var(--text-muted)]">
                  01 / Specialties
                </span>
                <span className="font-mono text-xs tabular-nums text-[var(--text-muted)]">
                  {String(PRACTITIONER_ROLES.length).padStart(2, "0")}
                </span>
              </div>

              <ul className="divide-y divide-[var(--border-hairline)] border-b border-[var(--border-hairline)]">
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
                            ? "bg-[var(--bg-surface-elevated)] text-[var(--text-primary)]"
                            : "bg-transparent text-[var(--text-secondary)] hover:bg-[var(--bg-surface-hover)] hover:text-[var(--text-primary)]"
                        )}
                      >
                        <div className="flex min-w-0 items-center gap-3.5">
                          <role.icon
                            aria-hidden="true"
                            className={cn(
                              "size-5 shrink-0 transition-colors",
                              isSelected
                                ? "text-[var(--accent-primary)]"
                                : "text-[var(--text-muted)] group-hover:text-[var(--accent-primary)]"
                            )}
                          />
                          <div className="min-w-0">
                            <div className="text-[15px] font-medium text-[var(--text-primary)]">
                              {role.name}
                            </div>
                            <p className="mt-0.5 truncate text-[13px] leading-relaxed text-[var(--text-muted)]">
                              {role.subtitle}
                            </p>
                          </div>
                        </div>

                        <div className="flex shrink-0 items-center gap-3">
                          <span
                            className={cn(
                              "font-mono text-xs uppercase tracking-[0.1em]",
                              isSelected
                                ? "text-[var(--accent-primary)]"
                                : "text-[var(--text-muted)]"
                            )}
                          >
                            {isSelected ? "Active" : "Select"}
                          </span>
                          <ChevronRight
                            className={cn(
                              "h-4 w-4 transition-transform group-hover:translate-x-0.5",
                              isSelected
                                ? "text-[var(--accent-primary)]"
                                : "text-[var(--text-muted)]"
                            )}
                          />
                        </div>
                      </button>
                    </li>
                  );
                })}
              </ul>
            </section>
          </div>

          {/* Right Column: Parameter Instrument Console */}
          <aside
            aria-label="Consultation parameters"
            className="max-h-full min-h-0 overflow-y-auto overflow-x-hidden lg:col-span-5"
          >
            <div className="rounded-none border border-[var(--border-hairline)] bg-[var(--bg-surface-elevated)] p-8">
              <div className="mb-6 border-b border-[var(--border-hairline)] pb-6">
                <div className="flex items-center gap-2 font-mono text-xs uppercase tracking-[0.12em] text-[var(--text-secondary)]">
                  <span className="h-[5px] w-[5px] rounded-full bg-[var(--accent-primary)]" />
                  <span>{selectedRole.name}</span>
                </div>
                <h1 className="mt-2.5 text-xl font-semibold leading-[1.05] tracking-[-0.03em] text-[var(--text-primary)]">
                  Configure clinical parameters.
                </h1>
                <p className="mt-1.5 text-[13px] leading-relaxed text-[var(--text-muted)]">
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
                generationProgress={generationProgress}
                error={launchError}
                onStartConsultation={() => void handleStartConsultation()}
                onSurpriseMe={() => void handleSurpriseMe()}
                onSharePatient={() => void handleSharePatient()}
              />
            </div>
          </aside>
        </div>
      </main>

      <SharePatientModal
        open={isShareModalOpen}
        onClose={closeShareModal}
        shareResult={shareResult}
        error={shareError}
        startHref={
          shareResult
            ? buildStartSharedConsultationHref(shareResult.preview)
            : null
        }
      />
    </DesktopFrame>
  );
}
