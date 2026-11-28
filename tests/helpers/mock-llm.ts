/* eslint-disable @typescript-eslint/no-explicit-any -- tests and fixtures deliberately build and mutate arbitrary JSON */
import { LlmError, type LlmClient, type LlmRequest, type LlmResponse, type LlmUsage } from "../../src/modules/llm";
import { baseCase } from "./case-factory";

/**
 * A scripted LLM. Each call consumes the next scripted entry: either the text
 * the model "returns", or an error it throws. Nothing touches the network.
 */
export type Scripted =
  | string
  | LlmError
  | ((request: LlmRequest) => string)
  | { content: string; finishReason?: string; usage?: LlmUsage };

export interface MockLlm extends LlmClient {
  calls: LlmRequest[];
}

export function mockLlm(script: Scripted[], model = "mock-model"): MockLlm {
  const calls: LlmRequest[] = [];
  let index = 0;
  return {
    calls,
    async complete(request: LlmRequest): Promise<LlmResponse> {
      calls.push(request);
      const next = script[Math.min(index, script.length - 1)];
      index++;
      if (next instanceof LlmError) throw next;
      if (typeof next === "object") return { model, ...next };
      const content = typeof next === "function" ? next(request) : next;
      return { content, model };
    },
  };
}

/** A complete valid case as a JSON string, after applying `edit`. */
export function caseJson(edit: (doc: any) => void = () => {}): string {
  const doc: any = baseCase();
  edit(doc);
  return JSON.stringify(doc);
}

/** Adds a non-patient interviewee and marks every fact as reportable by them. */
export function withInterviewee(doc: any, relationship: string, knowledge: "direct" | "observed" | "unknown" = "observed"): void {
  doc.interviewee = {
    relationship,
    name: "Synthetic Relative",
    behaviour: structuredClone(doc.personalities[0].behaviour),
  };
  for (const fact of doc.medical.facts) {
    fact.intervieweeKnowledge = fact.id === "fact-c" ? "unknown" : knowledge;
    if (fact.intervieweeKnowledge === "unknown") {
      fact.layPhrasing.unknownAnswer ??= "I don't know that.";
    }
  }
}
