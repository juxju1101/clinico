import type { ValidationIssue } from "../patient-case/validate";

/**
 * Retry feedback. A rejected attempt is sent back with three things: the exact
 * failing paths, the value currently at each path, and the model's own previous
 * answer. The instruction is to change only the listed locations, so a fix to
 * one field does not break fields that were already valid.
 */

export type RetryKind = "json" | "validation" | "preference" | "truncated" | "completeness";

export interface RetryContext {
  kind: RetryKind;
  issues: ValidationIssue[];
  /** The model's previous reply, verbatim. Absent when it was not returned. */
  previousJson?: string;
  /** The same reply, parsed. Used to show the current value at each path. */
  previousDoc?: unknown;
}

/** Reads the value at a JSON pointer ("/a/0/b"). Returns undefined when absent. */
export function valueAt(doc: unknown, pointer: string): unknown {
  if (pointer === "" || pointer === "/") return doc;
  let node: unknown = doc;
  for (const raw of pointer.slice(1).split("/")) {
    const key = raw.replace(/~1/g, "/").replace(/~0/g, "~");
    if (node === null || typeof node !== "object" || !(key in (node as object))) return undefined;
    node = (node as Record<string, unknown>)[key];
  }
  return node;
}

export function describeValue(value: unknown): string {
  if (value === undefined) return "(missing)";
  const text = JSON.stringify(value) ?? String(value);
  return text.length > 200 ? `${text.slice(0, 197)}...` : text;
}

export function formatRetryFeedback(ctx: RetryContext): string {
  const lines: string[] = [];

  if (ctx.kind === "truncated") {
    lines.push(
      "Your previous answer was cut off at the output limit before the JSON was complete, so it could not be read. Return the complete JSON object. Keep every text field short, and do not repeat content."
    );
    return lines.join("\n");
  }

  if (ctx.kind === "json") {
    lines.push("Your previous answer was not a single JSON object that matches the schema.");
    for (const issue of ctx.issues) lines.push(`- ${issue.path}: ${issue.message}`);
    lines.push("Return only the complete JSON object. No prose, no markdown fences.");
    if (ctx.previousJson !== undefined) {
      lines.push("", "Your previous answer, for reference:", "<previous_answer>", ctx.previousJson, "</previous_answer>");
    }
    return lines.join("\n");
  }

  lines.push("Your previous attempt was rejected. Each problem is listed with the value that is there now:");
  for (const issue of ctx.issues) {
    const current =
      ctx.previousDoc !== undefined && issue.path !== "/"
        ? ` Current value: ${describeValue(valueAt(ctx.previousDoc, issue.path))}.`
        : "";
    lines.push(`- ${issue.path}: ${issue.message}.${current}`);
  }

  const missingKnowledge = ctx.issues
    .map((i) => /^\/medical\/facts\/(\d+)\/intervieweeKnowledge$/.exec(i.path)?.[1])
    .filter((n): n is string => n !== undefined);
  if (missingKnowledge.length > 0) {
    lines.push(
      `Add intervieweeKnowledge ("direct", "observed" or "unknown") to every fact listed (facts ${missingKnowledge.join(", ")}). A fact marked "unknown" also needs layPhrasing.unknownAnswer. Do not change the facts themselves.`
    );
  }

  if (ctx.kind === "completeness") {
    lines.push(
      "Add the missing facts listed above, consistent with the rest of the case. Keep every existing fact, id and value exactly as it was. Return the complete JSON object."
    );
  } else {
    lines.push(
      "Fix ONLY the locations listed above. Every other field must stay exactly as it was in your previous answer: keep every id, every value that was already valid, and the same number of facts. Do not reword or restructure parts that were valid. Return the complete corrected JSON object."
    );
  }

  if (ctx.previousJson !== undefined) {
    lines.push("", "Your previous answer, for reference:", "<previous_answer>", ctx.previousJson, "</previous_answer>");
  }
  return lines.join("\n");
}
