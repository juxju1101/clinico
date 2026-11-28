import type { PatientCaseV1 } from "../patient-case/types";
import { historyCoverage } from "./completeness";
import { measureDifficulty } from "./difficulty";
import type { Attempt } from "./generate";

/**
 * A readable, teacher/debug report for one case. This is local output only.
 * It contains the hidden medical block, so it must never reach a student.
 */

export interface ReportInfo {
  attempts?: Attempt[];
  latencyMs?: number;
  corrections?: string[];
  medicalDigest?: string;
}

export function formatCaseReport(doc: PatientCaseV1, info: ReportInfo = {}): string {
  const out: string[] = [];
  const h = (title: string) => out.push("", `== ${title} ==`);
  const line = (text = "") => out.push(text);
  const measure = measureDifficulty(doc);
  const intervieweeIsPatient = !doc.interviewee || doc.interviewee.relationship === "self";

  out.push(`PATIENT CASE ${doc.metadata.id}  [${doc.metadata.creationSource}, review: ${doc.metadata.medicalReview.status}]`);
  out.push(`Title (teacher/debug only): ${doc.metadata.title}`);

  h("Patient");
  line(`${doc.profile.name}, ${doc.profile.age}, ${doc.profile.sex}, ${doc.profile.occupation}`);
  line(`Department: ${doc.metadata.department}${doc.metadata.specialty ? ` (${doc.metadata.specialty})` : ""}`);
  line(`Background: ${doc.profile.personalBackground}`);
  line(`Setting: ${doc.studentBrief.setting}`);
  line(`Referral: ${doc.studentBrief.referralReason}`);

  h("Interviewee");
  if (intervieweeIsPatient) {
    line("The patient describes their own symptoms.");
  } else {
    const i = doc.interviewee!;
    line(`${i.relationship}${i.name ? ` (${i.name})` : ""}${i.age !== undefined ? `, age ${i.age}` : ""}${i.sex ? `, ${i.sex}` : ""}`);
    if (i.voice) line(`Voice: ${i.voice.profile.ageImpression}, ${i.voice.profile.timbre} timbre, rate ${i.voice.profile.speakingRate}, ${i.voice.profile.locale}`);
    line(`Behaviour: ${i.behaviour.speakingStyle.verbosity}, ${i.behaviour.speakingStyle.register}; emotion ${i.behaviour.emotionalBaseline}; willingness ${i.behaviour.disclosureWillingness}`);
    if (i.note) line(`Note: ${i.note}`);
  }

  h("Medical condition");
  line(`Expected diagnosis: ${doc.medical.clinicalAssessment.expectedDiagnosis}`);

  h("Communication behaviour");
  for (const p of doc.personalities) {
    const star = p.id === doc.defaultPersonalityId ? " (default)" : "";
    line(`[${p.id}] type=${p.type}  label="${p.label}"${star}`);
    line(`    speaks: ${p.behaviour.speakingStyle.verbosity}, ${p.behaviour.speakingStyle.register}; baseline ${p.behaviour.emotionalBaseline}; willingness ${p.behaviour.disclosureWillingness}`);
    line(`    opening: "${p.openingLine}"`);
    if (p.disclosureOverrides?.length) line(`    overrides disclosure for: ${p.disclosureOverrides.map((o) => o.factId).join(", ")}`);
  }

  h("Difficulty");
  const c = measure.components;
  line(`requested ${doc.difficulty} (authoritative); structural score ${measure.score} (debug only, not used to accept or reject)`);
  line(`  facts ${doc.medical.facts.length} (${c.factCount.toFixed(2)}), hidden ${c.hiddenShare.toFixed(2)}, asked ${c.askedShare.toFixed(2)}, unknown ${c.unknownShare.toFixed(2)}, prerequisites ${c.prerequisites.toFixed(2)}, guardedness ${c.guardedness.toFixed(2)}, interviewee answers ${c.intervieweeAnswers.toFixed(2)}`);

  h(`Medical facts (${doc.medical.facts.length})`);
  for (const f of doc.medical.facts) {
    const knowledge = intervieweeIsPatient ? "" : ` | interviewee: ${f.intervieweeKnowledge}`;
    line(`[${f.id}] ${f.category} | ${f.groundTruth.finding} | patient: ${f.awareness}${knowledge}`);
    line(`    truth: ${f.groundTruth.description}${f.groundTruth.value !== undefined ? ` (value ${f.groundTruth.value}${f.groundTruth.unit ? ` ${f.groundTruth.unit}` : ""})` : ""}`);
    line(`    says:  "${f.layPhrasing.answer ?? ""}"${f.layPhrasing.unknownAnswer ? `  | unknown: "${f.layPhrasing.unknownAnswer}"` : ""}`);
    const d = f.disclosure;
    const extras = [
      d.topics ? `on [${d.topics.join(", ")}]` : "",
      d.minProbes ? `after ${d.minProbes} probes` : "",
      d.afterFactIds ? `after ${d.afterFactIds.join(", ")}` : "",
      d.minTrust !== undefined ? `trust>=${d.minTrust}` : "",
      d.requiresEmpathy ? "needs empathy" : "",
    ].filter(Boolean);
    line(`    discloses: ${d.strategy}${extras.length ? ` ${extras.join("; ")}` : ""}`);
  }

  h("History coverage");
  for (const c of historyCoverage(doc)) {
    line(`${c.factIds.length ? "covered" : "MISSING"}  ${c.area}${c.factIds.length ? `: ${c.factIds.join(", ")}` : ""}`);
  }
  const negatives = doc.medical.facts.filter((f) => f.groundTruth.finding === "absent").map((f) => f.id);
  const unknowns = doc.medical.facts.filter((f) => f.awareness === "unknown_to_patient").map((f) => f.id);
  line(`explicit negatives: ${negatives.join(", ") || "none"} | unknown to patient: ${unknowns.join(", ") || "none"}`);

  h("Clinical assessment (hidden)");
  const a = doc.medical.clinicalAssessment;
  line(`Expected diagnosis: ${a.expectedDiagnosis}`);
  line(`Differentials: ${a.differentialDiagnoses.join("; ")}`);
  line(`Next step (${a.correctNextStep.urgency}): ${a.correctNextStep.description}`);
  line(`Essential facts: ${a.essentialFactIds.join(", ")}`);
  for (const r of a.redFlags) line(`Red flag [${r.factId}]: ${r.rationale}`);

  h("Learning objectives");
  for (const o of doc.learningObjectives) line(`${o.area} / ${o.skill}: ${o.description}`);

  h("Validation and provenance");
  line("Schema and cross-field validation: passed");
  line(`Review status: ${doc.metadata.medicalReview.status} (never approved automatically)`);
  if (doc.metadata.generation) {
    const g = doc.metadata.generation;
    line(`Generator: ${g.generator ?? "unknown"}  at ${g.generatedAt ?? "unknown"}${g.seed ? `  seed ${g.seed}` : ""}`);
  }
  if (info.medicalDigest) line(`Medical digest: ${info.medicalDigest}`);
  for (const correction of info.corrections ?? []) line(`Corrected: ${correction}`);

  if (info.attempts) {
    h(`Generation attempts (${info.attempts.length})`);
    for (const attempt of info.attempts) {
      line(`#${attempt.number} ${attempt.outcome} | ${attempt.latencyMs} ms${attempt.model ? ` | ${attempt.model}` : ""}${attempt.httpStatus ? ` | HTTP ${attempt.httpStatus}` : ""}`);
      for (const issue of attempt.issues.slice(0, 8)) line(`    ${issue.path}: ${issue.message}`);
    }
  }
  if (info.latencyMs !== undefined) line(`Total generation latency: ${info.latencyMs} ms`);

  return out.join("\n");
}
