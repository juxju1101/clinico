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
import { MobileFrame, MobileFrameHeader } from "@/components/ui";
import { useSharePatient } from "@/hooks/useSharePatient";
import { buildStartSharedConsultationHref } from "@/lib/shared-patients";

type ConfigureStep = "specialties" | "parameters";

export function MobileConfigureView() {
  const router = useRouter();
  const [step, setStep] = useState<ConfigureStep>("specialties");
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

  function handleSelectRole(role: PractitionerRole) {
    setSelectedRole(role);
    setStep("parameters");
  }

  return (
    <MobileFrame
      label="Configure clinical consultation"
      className="h-dvh max-h-dvh overflow-x-hidden"
    >
      {step === "specialties" ? (
        <MobileFrameHeader
          backLabel="Overview"
          backHref="/"
          right={
            <Link
              href="/configure"
              aria-current="page"
              className="font-mono text-xs text-[var(--accent-primary)]"
            >
              Consult · 01/02
            </Link>
          }
        />
      ) : (
        <MobileFrameHeader
          backLabel="Specialties"
          onBack={() => setStep("specialties")}
          right={
            <span className="font-mono text-xs tabular-nums text-[var(--text-muted)]">
              02 / 02
            </span>
          }
        />
      )}

      {step === "specialties" ? (
        <div className="min-h-0 flex-1 overflow-y-auto overflow-x-hidden px-5 py-6">
          <div className="flex items-baseline justify-between border-b border-[var(--border-hairline)] pb-2.5">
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
                    onClick={() => handleSelectRole(role)}
                    className="group flex w-full items-center justify-between gap-3 py-3.5 text-left transition-colors hover:bg-[var(--bg-surface-hover)]"
                  >
                    <div className="flex min-w-0 items-center gap-3">
                      <role.icon
                        aria-hidden="true"
                        className={
                          isSelected
                            ? "size-5 shrink-0 text-[var(--accent-primary)]"
                            : "size-5 shrink-0 text-[var(--text-muted)] group-hover:text-[var(--accent-primary)]"
                        }
                      />
                      <div className="min-w-0">
                        <div className="text-sm font-normal text-[var(--text-primary)]">
                          {role.name}
                        </div>
                        <p className="mt-0.5 truncate text-xs leading-relaxed text-[var(--text-muted)]">
                          {role.subtitle}
                        </p>
                      </div>
                    </div>
                    <ChevronRight className="h-4 w-4 shrink-0 text-[var(--text-muted)] transition-transform group-hover:translate-x-0.5 group-hover:text-[var(--accent-primary)]" />
                  </button>
                </li>
              );
            })}
          </ul>
        </div>
      ) : (
        <div className="min-h-0 flex-1 overflow-y-auto overflow-x-hidden bg-[var(--bg-surface-elevated)] px-5 py-6">
          <div className="mb-5 border-b border-[var(--border-hairline)] pb-5">
            <div className="flex items-center gap-2 font-mono text-xs uppercase tracking-[0.12em] text-[var(--text-secondary)]">
              <span className="h-[5px] w-[5px] rounded-full bg-[var(--accent-primary)]" />
              <span>{selectedRole.name}</span>
            </div>
            <h1 className="mt-2 text-lg font-medium leading-[1.05] tracking-[-0.035em] text-[var(--text-primary)]">
              Configure clinical parameters.
            </h1>
            <p className="mt-1 text-[13px] leading-relaxed text-[var(--text-muted)]">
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
            generationProgress={generationProgress}
            error={launchError}
            onStartConsultation={() => void handleStartConsultation()}
            onSurpriseMe={() => void handleSurpriseMe()}
            onSharePatient={() => void handleSharePatient()}
          />
        </div>
      )}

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
    </MobileFrame>
  );
}
