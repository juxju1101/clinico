import { withTransientRetry, realSleep, type ChatClient, type ChatMessage, type LlmUsage } from "../llm";
import type { DeepReadonly, PatientCaseV1 } from "../patient-case/types";
import { buildConversationPrompt, CONVERSATION_PROMPT_VERSION } from "./conversation-prompt";

/**
 * B3.2: a lightweight text interview with the simulated patient, for manual
 * testing. Not the production conversation architecture: no disclosure
 * tracking, evaluation, voice or session integration.
 *
 * The full history (system prompt + every turn) is sent on every request.
 * Latency and token usage are kept on each patient turn, separately from the
 * text, so the conversation stays clean.
 */

export interface InterviewTurn {
  speaker: "student" | "patient";
  text: string;
  at: string;
  /** Patient turns only. */
  latencyMs?: number;
  usage?: LlmUsage;
  model?: string;
  finishReason?: string;
}

export interface InterviewOptions {
  chat: ChatClient;
  personalityId?: string;
  /** Retries of a transient API failure per turn. Default 2. */
  maxRetries?: number;
  now?: () => Date;
  sleep?: (ms: number) => Promise<void>;
}

export interface InterviewTranscript {
  caseId: string;
  personalityId: string;
  promptVersion: string;
  startedAt: string;
  savedAt: string;
  systemPrompt: string;
  turns: InterviewTurn[];
  totals: { patientTurns: number; latencyMs: number; promptTokens: number; cachedTokens: number; outputTokens: number; thinkingTokens: number };
}

export class InterviewSession {
  readonly systemPrompt: string;
  readonly caseId: string;
  readonly personalityId: string;
  private turns: InterviewTurn[] = [];
  private startedAt: string;
  private readonly chat: ChatClient;
  private readonly maxRetries: number;
  private readonly now: () => Date;
  private readonly sleep: (ms: number) => Promise<void>;

  constructor(doc: PatientCaseV1 | DeepReadonly<PatientCaseV1>, options: InterviewOptions) {
    this.personalityId = options.personalityId ?? doc.defaultPersonalityId;
    this.systemPrompt = buildConversationPrompt(doc, { personalityId: this.personalityId });
    this.caseId = doc.metadata.id;
    this.chat = options.chat;
    this.maxRetries = options.maxRetries ?? 2;
    this.now = options.now ?? (() => new Date());
    this.sleep = options.sleep ?? realSleep;
    this.startedAt = this.now().toISOString();
  }

  /** A copy of the conversation so far. */
  history(): InterviewTurn[] {
    return this.turns.map((t) => ({ ...t }));
  }

  /** Exactly what is sent to the model: system prompt, then every turn in order. */
  messages(): ChatMessage[] {
    return [
      { role: "system", content: this.systemPrompt },
      ...this.turns.map((t): ChatMessage => ({ role: t.speaker === "student" ? "user" : "assistant", content: t.text })),
    ];
  }

  /**
   * Adds the student's question, asks the model, and returns the patient's turn.
   * If the call fails, the question is removed again, so the history never
   * ends with an unanswered question; the error is re-thrown.
   */
  async ask(question: string): Promise<InterviewTurn> {
    const text = question.trim();
    if (!text) throw new Error("question is empty");
    this.turns.push({ speaker: "student", text, at: this.now().toISOString() });

    const started = performance.now();
    try {
      const response = await withTransientRetry(() => this.chat.chat(this.messages()), {
        maxRetries: this.maxRetries,
        sleep: this.sleep,
      });
      const turn: InterviewTurn = {
        speaker: "patient",
        text: response.content.trim(),
        at: this.now().toISOString(),
        latencyMs: Math.round(performance.now() - started),
        usage: response.usage,
        model: response.model,
        finishReason: response.finishReason,
      };
      this.turns.push(turn);
      return turn;
    } catch (error) {
      this.turns.pop();
      throw error;
    }
  }

  /** Starts over with the same patient and personality. */
  restart(): void {
    this.turns = [];
    this.startedAt = this.now().toISOString();
  }

  transcript(): InterviewTranscript {
    const patient = this.turns.filter((t) => t.speaker === "patient");
    const sum = (pick: (t: InterviewTurn) => number | undefined) => patient.reduce((n, t) => n + (pick(t) ?? 0), 0);
    return {
      caseId: this.caseId,
      personalityId: this.personalityId,
      promptVersion: CONVERSATION_PROMPT_VERSION,
      startedAt: this.startedAt,
      savedAt: this.now().toISOString(),
      systemPrompt: this.systemPrompt,
      turns: this.history(),
      totals: {
        patientTurns: patient.length,
        latencyMs: sum((t) => t.latencyMs),
        promptTokens: sum((t) => t.usage?.promptTokens),
        cachedTokens: sum((t) => t.usage?.cachedTokens),
        outputTokens: sum((t) => t.usage?.outputTokens),
        thinkingTokens: sum((t) => t.usage?.thinkingTokens),
      },
    };
  }
}

/** A plain-text rendering of a transcript, for saving next to the JSON. */
export function formatTranscript(t: InterviewTranscript): string {
  const lines = [`Interview: case ${t.caseId}, personality ${t.personalityId}, prompt ${t.promptVersion}`, `Started ${t.startedAt}, saved ${t.savedAt}`, ""];
  for (const turn of t.turns) lines.push(`${turn.speaker === "student" ? "STUDENT" : "PATIENT"}: ${turn.text}`);
  lines.push(
    "",
    `${t.totals.patientTurns} patient turns, ${(t.totals.latencyMs / 1000).toFixed(1)} s total, tokens in ${t.totals.promptTokens} (cached ${t.totals.cachedTokens}), thinking ${t.totals.thinkingTokens}, out ${t.totals.outputTokens}`
  );
  return lines.join("\n");
}
