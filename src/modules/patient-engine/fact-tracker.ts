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
    turnNumber: number
  ): Promise<FactItem[]> {
    const normalized = utteranceText.toLowerCase();
    const newlyRevealed: FactItem[] = [];

    for (const fact of this.patientCase.facts) {
      if (this.revealedFactIds.has(fact.id)) continue;

      const keywords = fact.disclosure.requiredKeywords ?? [];
      const matched =
        fact.disclosure.condition === "always" ||
        keywords.some((kw) => normalized.includes(kw.toLowerCase()));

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
