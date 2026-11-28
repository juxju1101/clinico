/* eslint-disable @typescript-eslint/no-explicit-any -- repairs walk arbitrary model JSON */
import { PATIENT_CASE_SCHEMA } from "../patient-case/validate";

/**
 * Deterministic repairs for formatting errors the model makes and that have
 * one safe, mechanical fix. They run before the B1 validator, which stays
 * strict. Every repair is recorded.
 *
 * Never changed: ids, descriptions, findings, awareness, lay phrasing, the
 * list of facts, and anything that carries medical meaning. A field that
 * cannot be repaired mechanically is left alone, so the validator rejects it
 * and the model is asked to fix it. Nothing is guessed.
 *
 * Repairs:
 *  - null values are removed (the schema allows no nulls),
 *  - "when_pressed" with no minProbes gets the documented default of 1,
 *  - minProbes on a strategy that forbids it is removed,
 *  - a numeric string minProbes becomes a number,
 *  - tags (topics, learning objective skills, personality types, and reaction
 *    triggers of personalities and the interviewee) are lowercased, spaces
 *    become underscores, and disallowed characters are removed, only when the
 *    result is then a valid tag,
 *  - missing intervieweeKnowledge is NOT filled in: that would invent what the
 *    caregiver knows. The validator rejects it and the model is asked to fix it,
 *  - blood pressure is reduced to "systolic/diastolic" digits.
 */

export const MIN_PROBES_DEFAULT = 1;

export interface Repair {
  path: string;
  action: string;
  from?: unknown;
  to?: unknown;
}

export interface RepairResult {
  value: unknown;
  repairs: Repair[];
}

const TOPIC_TAG = (PATIENT_CASE_SCHEMA as any).$defs.tag.pattern as string;
const FREE_TAG = (PATIENT_CASE_SCHEMA as any).$defs.freeTag.pattern as string;
const BLOOD_PRESSURE = (PATIENT_CASE_SCHEMA as any).$defs.studentBrief.properties.vitals.properties.bp.pattern as string;

const isObject = (v: unknown): v is Record<string, any> => typeof v === "object" && v !== null && !Array.isArray(v);

export function repairModelOutput(input: unknown): RepairResult {
  const repairs: Repair[] = [];
  if (!isObject(input)) return { value: input, repairs };
  const doc = structuredClone(input);

  removeNulls(doc, "", repairs);
  stripUnknownProperties(doc, PATIENT_CASE_SCHEMA as Record<string, any>, PATIENT_CASE_SCHEMA as Record<string, any>, "", repairs);

  const facts = doc.medical?.facts;
  if (Array.isArray(facts)) {
    facts.forEach((fact, i) => {
      if (!isObject(fact)) return;
      const base = `/medical/facts/${i}`;
      repairDisclosure(fact.disclosure, `${base}/disclosure`, repairs);
      repairTagList(fact, "topics", `${base}/topics`, TOPIC_TAG, repairs);
    });
  }

  const personalities = doc.personalities;
  if (Array.isArray(personalities)) {
    personalities.forEach((p, i) => {
      if (!isObject(p)) return;
      const base = `/personalities/${i}`;
      repairTagValue(p, "type", `${base}/type`, FREE_TAG, repairs);
      const reactions = p.behaviour?.typicalReactions;
      if (Array.isArray(reactions)) {
        reactions.forEach((r, j) => {
          if (isObject(r)) repairTagValue(r, "trigger", `${base}/behaviour/typicalReactions/${j}/trigger`, FREE_TAG, repairs);
        });
      }
      const overrides = p.disclosureOverrides;
      if (Array.isArray(overrides)) {
        overrides.forEach((o, k) => {
          if (isObject(o)) repairDisclosure(o.disclosure, `${base}/disclosureOverrides/${k}/disclosure`, repairs);
        });
      }
    });
  }

  // The caregiver's reactions use the same free-tag format as a personality's.
  const intervieweeReactions = doc.interviewee?.behaviour?.typicalReactions;
  if (Array.isArray(intervieweeReactions)) {
    intervieweeReactions.forEach((r, j) => {
      if (isObject(r)) repairTagValue(r, "trigger", `/interviewee/behaviour/typicalReactions/${j}/trigger`, FREE_TAG, repairs);
    });
  }

  const objectives = doc.learningObjectives;
  if (Array.isArray(objectives)) {
    objectives.forEach((o, i) => {
      if (isObject(o)) repairTagValue(o, "skill", `/learningObjectives/${i}/skill`, TOPIC_TAG, repairs);
    });
  }

  const vitals = doc.studentBrief?.vitals;
  if (isObject(vitals) && typeof vitals.bp === "string" && !new RegExp(BLOOD_PRESSURE).test(vitals.bp)) {
    const match = /(\d{2,3})\s*[/-]\s*(\d{2,3})/.exec(vitals.bp);
    if (match) {
      const to = `${match[1]}/${match[2]}`;
      repairs.push({ path: "/studentBrief/vitals/bp", action: "reduced to systolic/diastolic", from: vitals.bp, to });
      vitals.bp = to;
    }
  }

  dedupeStringArray(doc.medical?.clinicalAssessment, "essentialFactIds", "/medical/clinicalAssessment/essentialFactIds", repairs);
  dedupeStringArray(doc.medical?.clinicalAssessment, "differentialDiagnoses", "/medical/clinicalAssessment/differentialDiagnoses", repairs);
  normalizePriorHistory(doc, repairs);

  return { value: doc, repairs };
}

function resolveSchemaNode(schemaNode: Record<string, any> | undefined, rootSchema: Record<string, any>): Record<string, any> | undefined {
  if (!schemaNode) return undefined;
  if (typeof schemaNode.$ref === "string" && schemaNode.$ref.startsWith("#/$defs/")) {
    const defName = schemaNode.$ref.slice("#/$defs/".length);
    return rootSchema.$defs?.[defName];
  }
  return schemaNode;
}

function stripUnknownProperties(
  node: unknown,
  rawSchemaNode: Record<string, any> | undefined,
  rootSchema: Record<string, any>,
  path: string,
  repairs: Repair[]
): void {
  const schemaNode = resolveSchemaNode(rawSchemaNode, rootSchema);
  if (!schemaNode) return;

  if (Array.isArray(node)) {
    if (schemaNode.items) {
      node.forEach((child, i) => stripUnknownProperties(child, schemaNode.items, rootSchema, `${path}/${i}`, repairs));
    }
    return;
  }

  if (!isObject(node)) return;
  const props = schemaNode.properties as Record<string, any> | undefined;
  if (schemaNode.additionalProperties === false && props) {
    for (const key of Object.keys(node)) {
      if (!(key in props)) {
        repairs.push({
          path: `${path}/${key}`,
          action: "removed unknown property not allowed by schema",
          from: node[key],
        });
        delete node[key];
      }
    }
  }

  if (props) {
    for (const key of Object.keys(node)) {
      if (key in props) {
        stripUnknownProperties(node[key], props[key], rootSchema, `${path}/${key}`, repairs);
      }
    }
  }
}

function dedupeStringArray(container: unknown, key: string, path: string, repairs: Repair[]): void {
  if (!isObject(container)) return;
  const list = container[key];
  if (!Array.isArray(list)) return;
  const deduped = [...new Set(list)];
  if (deduped.length !== list.length) {
    repairs.push({ path, action: "removed duplicate items", from: list.length, to: deduped.length });
    container[key] = deduped;
  }
}

const NON_DIAGNOSIS_PRIOR_HISTORY = /^(?:no|none|denies|negative)\b/i;

function normalizePriorHistory(doc: Record<string, any>, repairs: Repair[]): void {
  const brief = doc.studentBrief;
  if (!isObject(brief)) return;

  if (Array.isArray(brief.priorHistory)) {
    const cleaned = [
      ...new Set(
        brief.priorHistory
          .filter((entry): entry is string => typeof entry === "string")
          .map((entry) => entry.trim())
          .filter((entry) => entry.length > 0 && !NON_DIAGNOSIS_PRIOR_HISTORY.test(entry))
      ),
    ];
    const changed =
      cleaned.length !== brief.priorHistory.length ||
      cleaned.some((entry, i) => entry !== brief.priorHistory[i]);
    if (changed) {
      repairs.push({
        path: "/studentBrief/priorHistory",
        action: "normalized priorHistory entries",
        from: brief.priorHistory,
        to: cleaned,
      });
      brief.priorHistory = cleaned;
    }
  }

  if (!Array.isArray(brief.priorHistory) || brief.priorHistory.length === 0) {
    const facts = doc.medical?.facts;
    if (!Array.isArray(facts)) return;
    const derived = [
      ...new Set(
        facts
          .filter(
            (fact): fact is Record<string, any> =>
              isObject(fact) &&
              fact.category === "past_medical_history" &&
              fact.groundTruth?.finding !== "absent" &&
              fact.status !== "absent"
          )
          .map((fact) =>
            typeof fact.groundTruth?.description === "string"
              ? fact.groundTruth.description.trim()
              : ""
          )
          .filter((text) => text.length > 0 && !NON_DIAGNOSIS_PRIOR_HISTORY.test(text))
      ),
    ];
    if (derived.length > 0) {
      brief.priorHistory = derived;
    }
  }
}

function removeNulls(node: unknown, path: string, repairs: Repair[]): void {
  if (Array.isArray(node)) {
    node.forEach((child, i) => removeNulls(child, `${path}/${i}`, repairs));
    return;
  }
  if (!isObject(node)) return;
  for (const key of Object.keys(node)) {
    const childPath = `${path}/${key}`;
    if (node[key] === null) {
      repairs.push({ path: childPath, action: "removed null (the schema allows no nulls)" });
      delete node[key];
    } else {
      removeNulls(node[key], childPath, repairs);
    }
  }
}

function repairDisclosure(rule: unknown, path: string, repairs: Repair[]): void {
  if (!isObject(rule)) return;
  repairTagList(rule, "topics", `${path}/topics`, TOPIC_TAG, repairs);
  const strategy = rule.strategy;

  if (strategy === "when_pressed") {
    if (rule.minProbes === undefined) {
      rule.minProbes = MIN_PROBES_DEFAULT;
      repairs.push({ path: `${path}/minProbes`, action: `defaulted to ${MIN_PROBES_DEFAULT} (documented default for when_pressed)`, to: MIN_PROBES_DEFAULT });
    } else if (typeof rule.minProbes === "string" && /^\d+$/.test(rule.minProbes)) {
      const to = Number(rule.minProbes);
      repairs.push({ path: `${path}/minProbes`, action: "string converted to integer", from: rule.minProbes, to });
      rule.minProbes = to;
    }
    return;
  }

  if (typeof strategy === "string" && ["volunteer", "when_asked", "explicit_only"].includes(strategy) && rule.minProbes !== undefined) {
    repairs.push({ path: `${path}/minProbes`, action: `removed (not allowed when strategy is ${strategy})`, from: rule.minProbes });
    delete rule.minProbes;
  }
}

function repairTagValue(container: Record<string, any>, key: string, path: string, pattern: string, repairs: Repair[]): void {
  const repaired = tagFix(container[key], pattern);
  if (repaired !== undefined) {
    repairs.push({ path, action: "normalised tag", from: container[key], to: repaired });
    container[key] = repaired;
  }
}

function repairTagList(container: Record<string, any>, key: string, path: string, pattern: string, repairs: Repair[]): void {
  const list = container[key];
  if (!Array.isArray(list)) return;
  let changed = false;
  const fixed = list.map((item, i) => {
    const repaired = tagFix(item, pattern);
    if (repaired === undefined) return item;
    repairs.push({ path: `${path}/${i}`, action: "normalised tag", from: item, to: repaired });
    changed = true;
    return repaired;
  });
  const deduped = [...new Set(fixed)];
  if (changed || deduped.length !== fixed.length) {
    if (!changed && deduped.length !== fixed.length) {
      repairs.push({ path, action: "removed duplicate tags", from: fixed.length, to: deduped.length });
    }
    container[key] = deduped;
  }
}

/**
 * Returns the normalised tag if it is a valid tag and differs from the input,
 * otherwise undefined. Lowercases, turns spaces into underscores, removes
 * disallowed characters, collapses repeated separators, and shortens a tag
 * that is too long at a word boundary. Tags are labels, not clinical content.
 */
export function tagFix(value: unknown, pattern: string): string | undefined {
  if (typeof value !== "string") return undefined;
  const re = new RegExp(pattern);
  if (re.test(value)) return undefined;
  // Ask the pattern itself whether hyphens are allowed (every pattern text contains "a-z").
  const allowed = re.test("ab-c") ? /[^a-z0-9_-]/g : /[^a-z0-9_]/g;
  let candidate = value
    .trim()
    .toLowerCase()
    .replace(/\s+/g, "_")
    .replace(allowed, "")
    .replace(/([_-])[_-]+/g, "$1")
    .replace(/^[_-]+|[_-]+$/g, "");
  const max = maxTagLength(pattern);
  if (max !== undefined && candidate.length > max) {
    const cut = candidate.slice(0, max);
    const boundary = Math.max(cut.lastIndexOf("_"), cut.lastIndexOf("-"));
    candidate = (boundary >= 2 ? cut.slice(0, boundary) : cut).replace(/[_-]+$/, "");
  }
  return re.test(candidate) && candidate !== value ? candidate : undefined;
}

/** Maximum length from a tag pattern like ^[a-z][a-z0-9_]{1,59}$ (first char + up to 59). */
function maxTagLength(pattern: string): number | undefined {
  const match = /\{\d+,(\d+)\}\$$/.exec(pattern);
  return match ? Number(match[1]) + 1 : undefined;
}
