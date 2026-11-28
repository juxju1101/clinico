import {
  AGE_GROUPS,
  DEPARTMENTS,
  INTERVIEWEE_RELATIONSHIPS,
  REQUESTABLE_SEXES,
  type AgeGroup,
  type RequestableSex,
  type GenerationRequestRecord,
  type IntervieweeRelationship,
} from "../patient-case/types";
import type { ValidationIssue } from "../patient-case/validate";
import { personalityForDifficulty } from "./difficulty";

/**
 * What a student or teacher asks for. Every preference is optional, in both
 * modes: anything left out is chosen by the generator, and anything given is
 * binding. An empty request ({}) is valid; that is "Surprise me".
 * mode defaults to "student".
 */
export interface GenerationRequest {
  mode: "student" | "teacher";
  department?: (typeof DEPARTMENTS)[number];
  /** Optional medical specialty (e.g. "Cardiology", "Pediatrics"). */
  specialty?: string;
  /** 1 to 10. */
  difficulty?: number;
  /**
   * Exact patient age, 0-120, in either mode. The only age input: the age group
   * is derived from it (ageGroupOf) and is never a separate preference.
   */
  age?: number;
  /** Patient sex, in either mode. Unspecified: the generator chooses a medically appropriate one. */
  sex?: RequestableSex;
  /** Optional explicit personality identifier; when omitted, mapped from difficulty. */
  personalityId?: string;
  behaviours?: string[];
  /** Optional clinical focus / chief complaint hint (in either mode). */
  promptHint?: string;
  /** Teacher only. */
  condition?: string;
  /** Teacher only. */
  symptoms?: string[];
  /** Teacher only. */
  history?: string[];
  /** Teacher only. */
  learningObjectives?: string[];
  /** Teacher only. */
  intervieweeRelationship?: IntervieweeRelationship;
  /** Teacher only. */
  additionalInstructions?: string;
}

/** Inclusive age range for each group. */
export const AGE_GROUP_RANGES: Record<AgeGroup, [number, number]> = {
  infant: [0, 1],
  child: [2, 11],
  adolescent: [12, 17],
  adult: [18, 64],
  older_adult: [65, 120],
};

const TEACHER_ONLY_FIELDS = [
  "condition",
  "symptoms",
  "history",
  "learningObjectives",
  "intervieweeRelationship",
  "additionalInstructions",
] as const;

const MAX_BEHAVIOURS = 5;
const MAX_LIST = 8;
const MAX_OBJECTIVES = 6;

export function ageGroupOf(age: number): AgeGroup {
  for (const group of AGE_GROUPS) {
    const [low, high] = AGE_GROUP_RANGES[group];
    if (age >= low && age <= high) return group;
  }
  throw new RangeError(`age ${age} is outside 0-120`);
}

export type RequestResult =
  | { ok: true; request: GenerationRequest }
  | { ok: false; issues: ValidationIssue[] };

/**
 * Validates and normalises raw input. Runs before any API call, so bad input
 * costs nothing. Strings are trimmed, empty optional values are dropped, and
 * teacher-only fields are rejected in student mode.
 */
export function validateGenerationRequest(input: unknown): RequestResult {
  const issues: ValidationIssue[] = [];
  if (typeof input !== "object" || input === null || Array.isArray(input)) {
    return { ok: false, issues: [{ path: "/", message: "request must be an object" }] };
  }
  const raw = input as Record<string, unknown>;

  const mode = raw.mode ?? "student";
  if (mode !== "student" && mode !== "teacher") {
    issues.push({ path: "/mode", message: "must be \"student\" or \"teacher\"" });
  }
  if (raw.department !== undefined && !DEPARTMENTS.includes(raw.department as (typeof DEPARTMENTS)[number])) {
    issues.push({ path: "/department", message: `must be one of ${DEPARTMENTS.join(", ")}` });
  }
  if (raw.difficulty !== undefined && (!Number.isInteger(raw.difficulty) || (raw.difficulty as number) < 1 || (raw.difficulty as number) > 10)) {
    issues.push({ path: "/difficulty", message: "must be an integer from 1 to 10" });
  }
  if (raw.ageGroup !== undefined) {
    issues.push({ path: "/ageGroup", message: "not an input: give an age instead (the age group is derived from it)" });
  }
  if (raw.age !== undefined && (!Number.isInteger(raw.age) || (raw.age as number) < 0 || (raw.age as number) > 120)) {
    issues.push({ path: "/age", message: "must be an integer from 0 to 120" });
  }
  if (raw.sex !== undefined && !REQUESTABLE_SEXES.includes(raw.sex as RequestableSex)) {
    issues.push({ path: "/sex", message: `must be one of ${REQUESTABLE_SEXES.join(", ")}` });
  }
  if (raw.intervieweeRelationship !== undefined && !INTERVIEWEE_RELATIONSHIPS.includes(raw.intervieweeRelationship as IntervieweeRelationship)) {
    issues.push({ path: "/intervieweeRelationship", message: `must be one of ${INTERVIEWEE_RELATIONSHIPS.join(", ")}` });
  }

  if (mode === "student") {
    for (const field of TEACHER_ONLY_FIELDS) {
      if (isPresent(raw[field])) {
        issues.push({ path: `/${field}`, message: "only available in teacher mode" });
      }
    }
  }

  if (Number.isInteger(raw.age) && (raw.age as number) < 2 && raw.intervieweeRelationship === "self") {
    issues.push({
      path: "/intervieweeRelationship",
      message: "an infant cannot be their own interviewee",
    });
  }

  const behaviours = stringList(raw.behaviours, "behaviours", MAX_BEHAVIOURS, 2, 40, issues);
  const symptoms = stringList(raw.symptoms, "symptoms", MAX_LIST, 1, 120, issues);
  const history = stringList(raw.history, "history", MAX_LIST, 1, 120, issues);
  const objectives = stringList(raw.learningObjectives, "learningObjectives", MAX_OBJECTIVES, 1, 240, issues);
  const specialty = optionalText(raw.specialty, "specialty", 80, issues);
  const personalityId = optionalText(raw.personalityId, "personalityId", 60, issues);
  const promptHint = optionalText(raw.promptHint ?? raw.chiefComplaint, "promptHint", 200, issues);
  const condition = optionalText(raw.condition, "condition", 120, issues);
  const instructions = optionalText(raw.additionalInstructions, "additionalInstructions", 1000, issues);

  if (issues.length > 0) return { ok: false, issues };

  const request: GenerationRequest = { mode: mode as "student" | "teacher" };
  if (raw.department !== undefined) request.department = raw.department as (typeof DEPARTMENTS)[number];
  if (specialty) request.specialty = specialty;
  if (raw.difficulty !== undefined) request.difficulty = raw.difficulty as number;
  if (raw.age !== undefined) request.age = raw.age as number;
  if (raw.sex !== undefined) request.sex = raw.sex as RequestableSex;
  if (personalityId) request.personalityId = personalityId;
  if (behaviours.length > 0) request.behaviours = behaviours;
  if (promptHint) request.promptHint = promptHint;
  if (condition) request.condition = condition;
  if (symptoms.length > 0) request.symptoms = symptoms;
  if (history.length > 0) request.history = history;
  if (objectives.length > 0) request.learningObjectives = objectives;
  if (raw.intervieweeRelationship !== undefined) {
    request.intervieweeRelationship = raw.intervieweeRelationship as IntervieweeRelationship;
  }
  if (instructions) request.additionalInstructions = instructions;
  return { ok: true, request };
}

/**
 * Resolves the effective personalityId for a generation request, falling back
 * to a difficulty-appropriate personality when personalityId is omitted.
 */
export function resolveRequestPersonalityId(
  request: Pick<GenerationRequest, "difficulty" | "personalityId">
): string {
  return request.personalityId ?? personalityForDifficulty(request.difficulty);
}

/** The provenance record written into metadata.generation.requested. */
export function toRequestRecord(request: GenerationRequest): GenerationRequestRecord {
  const record: GenerationRequestRecord = { mode: request.mode };
  if (request.department !== undefined) record.department = request.department;
  if (request.difficulty !== undefined) record.difficulty = request.difficulty;
  if (request.age !== undefined) {
    record.age = request.age;
    record.ageGroup = ageGroupOf(request.age); // derived, recorded for reference only
  }
  if (request.sex !== undefined) record.sex = request.sex;
  if (request.behaviours) record.behaviours = request.behaviours;
  if (request.condition) record.condition = request.condition;
  if (request.symptoms) record.symptoms = request.symptoms;
  if (request.history) record.history = request.history;
  if (request.learningObjectives) record.learningObjectives = request.learningObjectives;
  if (request.intervieweeRelationship) record.intervieweeRelationship = request.intervieweeRelationship;
  if (request.additionalInstructions) record.additionalInstructions = request.additionalInstructions;
  return record;
}

function isPresent(value: unknown): boolean {
  if (value === undefined || value === null) return false;
  if (typeof value === "string") return value.trim().length > 0;
  if (Array.isArray(value)) return value.length > 0;
  return true;
}

function stringList(
  value: unknown,
  path: string,
  max: number,
  minLength: number,
  maxLength: number,
  issues: ValidationIssue[]
): string[] {
  if (value === undefined) return [];
  if (!Array.isArray(value) || value.some((v) => typeof v !== "string")) {
    issues.push({ path: `/${path}`, message: "must be a list of strings" });
    return [];
  }
  const cleaned = [...new Set(value.map((v) => (v as string).trim()).filter((v) => v.length > 0))];
  if (cleaned.length > max) {
    issues.push({ path: `/${path}`, message: `at most ${max} entries` });
  }
  for (const entry of cleaned) {
    if (entry.length < minLength || entry.length > maxLength) {
      issues.push({ path: `/${path}`, message: `each entry must be ${minLength}-${maxLength} characters (got "${entry}")` });
    }
  }
  return cleaned;
}

function optionalText(value: unknown, path: string, max: number, issues: ValidationIssue[]): string | undefined {
  if (value === undefined) return undefined;
  if (typeof value !== "string") {
    issues.push({ path: `/${path}`, message: "must be a string" });
    return undefined;
  }
  const trimmed = value.trim();
  if (trimmed.length > max) {
    issues.push({ path: `/${path}`, message: `at most ${max} characters` });
  }
  return trimmed.length > 0 ? trimmed : undefined;
}

/**
 * Turns a stored provenance record back into a request. The derived ageGroup
 * is dropped: it is not an input.
 */
export function requestFromRecord(record: GenerationRequestRecord | Record<string, unknown>): Record<string, unknown> {
  const copy: Record<string, unknown> = { ...(record as Record<string, unknown>) };
  delete copy.ageGroup;
  return copy;
}
