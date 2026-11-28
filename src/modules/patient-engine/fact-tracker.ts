import { isSubstantiveClinicianInquiry } from "@/lib/fact-discovery";
import type { VipEventBus } from "@/types/events";
import type { FactItem, PatientCase } from "@/types/patient";

export interface FactTrackerOptions {
  sessionId: string;
  patientCase: PatientCase;
  eventBus: VipEventBus;
}

/**
 * Tracks which clinical facts have been disclosed during the interview
 * and emits FACT_REVEALED / HINT_TRIGGERED events asynchronously.
 */
export class AsyncFactTracker {
  private readonly sessionId: string;
  private readonly patientCase: PatientCase;
  private readonly eventBus: VipEventBus;
  private readonly revealedFactIds = new Set<string>();

  constructor(options: FactTrackerOptions) {
    this.sessionId = options.sessionId;
    this.patientCase = options.patientCase;
    this.eventBus = options.eventBus;
  }

  getRevealedFactIds(): string[] {
    return Array.from(this.revealedFactIds);
  }

  async evaluateTurn(
    utteranceText: string,
    turnNumber: number,
    clinicianInquiryText?: string
  ): Promise<FactItem[]> {
    if (turnNumber <= 0) return [];
    if (
      clinicianInquiryText !== undefined &&
      !isSubstantiveClinicianInquiry(clinicianInquiryText)
    ) {
      return [];
    }

    const newlyRevealed: FactItem[] = [];

    for (const fact of this.patientCase.facts) {
      if (this.revealedFactIds.has(fact.id)) continue;

      const keywords = fact.disclosure.requiredKeywords ?? [];
      if (keywords.length === 0) continue;

      const matched = keywords.some((kw) => {
        const trimmed = kw.trim();
        if (!trimmed) return false;
        const escaped = trimmed.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
        return new RegExp(`\\b${escaped}`, "i").test(utteranceText);
      });

      if (matched) {
        this.revealedFactIds.add(fact.id);
        newlyRevealed.push(fact);

        this.eventBus.emit({
          type: "FACT_REVEALED",
          sessionId: this.sessionId,
          timestamp: Date.now(),
          payload: {
            factId: fact.id,
            category: fact.category,
            label: fact.label,
            detail: fact.detail,
            isCritical: fact.isCritical,
            revealedAtTurn: turnNumber,
          },
        });
      }
    }

    return newlyRevealed;
  }
}
