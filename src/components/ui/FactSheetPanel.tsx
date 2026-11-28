"use client";

import { useMemo, useState } from "react";
import { ChevronDown, ChevronRight } from "lucide-react";
import { cn } from "@/lib/utils";
import type { FactItem } from "@/types/patient";

export type AnamnesisDomainId =
  | "hpi"
  | "red_flags"
  | "pmh"
  | "meds_allergies"
  | "family"
  | "social";

export interface AnamnesisDomain {
  id: AnamnesisDomainId;
  title: string;
}

export const ANAMNESIS_DOMAINS: readonly AnamnesisDomain[] = [
  { id: "hpi", title: "History of Present Illness (HPI)" },
  { id: "red_flags", title: "Red Flags & Associated Symptoms" },
  { id: "pmh", title: "Past Medical History" },
  { id: "meds_allergies", title: "Medications & Allergies" },
  { id: "family", title: "Family History" },
  { id: "social", title: "Social History & Lifestyle" },
] as const;

const TAG_OR_CATEGORY_TO_DOMAIN: Record<string, AnamnesisDomainId> = {
  red_flag: "red_flags",
  associated_symptom: "red_flags",
  review_of_systems: "red_flags",
  pmh: "pmh",
  past_medical_history: "pmh",
  surgical_history: "pmh",
  medications: "meds_allergies",
  medication: "meds_allergies",
  allergies: "meds_allergies",
  allergy: "meds_allergies",
  family_history: "family",
  social_history: "social",
  lifestyle: "social",
  chief_complaint: "hpi",
  hpi: "hpi",
  symptom: "hpi",
  onset: "hpi",
  severity: "hpi",
  timing: "hpi",
  aggravating_factor: "hpi",
  relieving_factor: "hpi",
};

/** Maps a clinical fact into one of the six anamnesis domains without dropping unknown items. */
export function resolveFactDomain(fact: FactItem): AnamnesisDomainId {
  if (fact.category === "red_flag") return "red_flags";

  if (fact.tags && fact.tags.length > 0) {
    for (const tag of fact.tags) {
      const mapped = TAG_OR_CATEGORY_TO_DOMAIN[tag];
      if (mapped) return mapped;
    }
  }

  return TAG_OR_CATEGORY_TO_DOMAIN[fact.category] ?? "hpi";
}

export interface GroupedFactDomain {
  domain: AnamnesisDomain;
  facts: FactItem[];
}

export function groupFactsByDomain(facts: FactItem[]): GroupedFactDomain[] {
  const buckets = new Map<AnamnesisDomainId, FactItem[]>();
  for (const domain of ANAMNESIS_DOMAINS) {
    buckets.set(domain.id, []);
  }

  for (const fact of facts) {
    const domainId = resolveFactDomain(fact);
    buckets.get(domainId)!.push(fact);
  }

  return ANAMNESIS_DOMAINS.map((domain) => ({
    domain,
    facts: buckets.get(domain.id) ?? [],
  })).filter((group) => group.facts.length > 0);
}

export interface FactSheetPanelProps {
  facts: FactItem[];
  revealedFactIds: string[];
  /** When true (e.g. post-consultation /results review), missed facts are revealed. */
  revealAll?: boolean;
  /** Backwards-compatible alias for revealAll. */
  showUnrevealedDetails?: boolean;
  className?: string;
}

export function FactSheetPanel({
  facts,
  revealedFactIds,
  revealAll = false,
  showUnrevealedDetails = false,
  className,
}: FactSheetPanelProps) {
  const showAll = revealAll || showUnrevealedDetails;
  const revealedSet = useMemo(() => new Set(revealedFactIds), [revealedFactIds]);
  const groupedDomains = useMemo(() => groupFactsByDomain(facts), [facts]);
  const revealedCount = useMemo(
    () => facts.filter((f) => revealedSet.has(f.id)).length,
    [facts, revealedSet]
  );

  const [collapsedSections, setCollapsedSections] = useState<
    Record<string, boolean>
  >({});

  const toggleSection = (domainId: AnamnesisDomainId) => {
    setCollapsedSections((prev) => ({
      ...prev,
      [domainId]: !prev[domainId],
    }));
  };

  return (
    <div className={cn("flex flex-col", className)}>
      <div className="flex items-baseline justify-between border-b border-white/[0.08] pb-3">
        <div className="flex items-center gap-2">
          <span className="h-[5px] w-[5px] rounded-full bg-[#C2F038]" />
          <h3 className="font-mono text-[10px] uppercase tracking-[0.14em] text-[#9BA3AE]">
            Anamnesis Findings
          </h3>
        </div>
        <span className="font-mono text-xs tabular-nums text-[#C2F038]">
          {revealedCount}/{facts.length} discovered
        </span>
      </div>

      <div className="flex flex-col divide-y divide-white/[0.08] border-b border-white/[0.08]">
        {groupedDomains.map(({ domain, facts: domainFacts }) => {
          const isCollapsed = Boolean(collapsedSections[domain.id]);
          const domainRevealedCount = domainFacts.filter((f) =>
            revealedSet.has(f.id)
          ).length;
          const isDomainComplete = domainRevealedCount === domainFacts.length;

          return (
            <section
              key={domain.id}
              aria-label={domain.title}
              className="bg-transparent"
            >
              <button
                type="button"
                onClick={() => toggleSection(domain.id)}
                aria-expanded={!isCollapsed}
                className="flex w-full items-center justify-between gap-2 py-3 text-left transition-colors hover:text-[#F3F5F7]"
              >
                <div className="flex items-center gap-2">
                  {isCollapsed ? (
                    <ChevronRight className="h-3.5 w-3.5 shrink-0 text-[#646D78]" />
                  ) : (
                    <ChevronDown className="h-3.5 w-3.5 shrink-0 text-[#646D78]" />
                  )}
                  <span className="text-xs font-medium text-[#F3F5F7]">
                    {domain.title}
                  </span>
                </div>
                <span
                  className={cn(
                    "font-mono text-[11px] tabular-nums",
                    isDomainComplete ? "text-[#C2F038]" : "text-[#646D78]"
                  )}
                >
                  {domainRevealedCount}/{domainFacts.length}
                </span>
              </button>

              {!isCollapsed && (
                <ul className="divide-y divide-white/[0.06] border-t border-white/[0.08]">
                  {domainFacts.map((fact) => {
                    const isRevealed = revealedSet.has(fact.id);
                    const isRedFlag =
                      fact.category === "red_flag" || fact.isCritical;

                    if (!isRevealed && !showAll) {
                      return (
                        <li
                          key={fact.id}
                          data-fact-state="locked"
                          className="flex items-start gap-3 py-2.5 pl-5 pr-2 text-xs text-[#646D78]"
                        >
                          <span className="mt-1.5 h-[4px] w-[4px] shrink-0 rounded-full bg-white/[0.14]" />
                          <div className="flex flex-1 flex-col gap-1.5">
                            <div className="flex flex-wrap items-center justify-between gap-2">
                              <span className="font-mono text-[11px] text-[#646D78]">
                                Undiscovered history item — explore via anamnesis
                              </span>
                              {isRedFlag && (
                                <span className="font-mono text-[10px] uppercase tracking-wider text-rose-400">
                                  Red Flag
                                </span>
                              )}
                            </div>
                            <div
                              aria-hidden="true"
                              className="flex items-center gap-2"
                            >
                              <span className="h-[2px] w-2/3 bg-white/[0.08]" />
                              <span className="h-[2px] w-1/4 bg-white/[0.05]" />
                            </div>
                          </div>
                        </li>
                      );
                    }

                    if (!isRevealed && showAll) {
                      return (
                        <li
                          key={fact.id}
                          data-fact-state="missed"
                          className="flex items-start gap-3 border-l-2 border-l-amber-400/70 bg-[#11151A] py-2.5 pl-4 pr-3 text-xs text-[#F3F5F7]"
                        >
                          <span className="mt-1.5 h-[5px] w-[5px] shrink-0 rounded-full bg-amber-400" />
                          <div className="flex flex-1 flex-col gap-0.5">
                            <div className="flex flex-wrap items-center gap-2.5">
                              <span className="font-medium text-[#F3F5F7]">
                                {fact.label}
                              </span>
                              <span className="font-mono text-[10px] uppercase tracking-wider text-amber-300">
                                Missed
                              </span>
                              {isRedFlag && (
                                <span className="font-mono text-[10px] uppercase tracking-wider text-rose-400">
                                  Red Flag
                                </span>
                              )}
                            </div>
                            <p className="text-[#9BA3AE]">
                              &ldquo;{fact.detail}&rdquo;
                            </p>
                          </div>
                        </li>
                      );
                    }

                    return (
                      <li
                        key={fact.id}
                        data-fact-state="revealed"
                        className="flex items-start gap-3 border-l-2 border-l-[#C2F038] bg-[#11151A] py-2.5 pl-4 pr-3 text-xs text-[#F3F5F7]"
                      >
                        <span className="mt-1.5 h-[5px] w-[5px] shrink-0 rounded-full bg-[#C2F038]" />
                        <div className="flex flex-1 flex-col gap-0.5">
                          <div className="flex flex-wrap items-center gap-2.5">
                            <span className="font-medium text-[#F3F5F7]">
                              {fact.label}
                            </span>
                            {isRedFlag && (
                              <span className="font-mono text-[10px] uppercase tracking-wider text-rose-400">
                                Red Flag
                              </span>
                            )}
                          </div>
                          <p className="text-[#9BA3AE]">
                            &ldquo;{fact.detail}&rdquo;
                          </p>
                        </div>
                      </li>
                    );
                  })}
                </ul>
              )}
            </section>
          );
        })}
      </div>
    </div>
  );
}
