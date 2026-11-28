import type { PatientCaseV1 } from "../patient-case/types";

/**
 * Everything a student may see before the interview: identity, setting,
 * referral, visible vitals, who is answering, and the learning objectives.
 *
 * Not included, on purpose: the case title (it can name the diagnosis),
 * the medical block, personality type, label and behaviour, the opening line,
 * the patient's personal background, and the interviewee's behaviour.
 */
export interface StudentView {
  caseId: string;
  department: PatientCaseV1["metadata"]["department"];
  difficulty: number;
  patient: {
    name: string;
    age: number;
    sex: PatientCaseV1["profile"]["sex"];
    occupation: string;
    preferredLanguage: string;
  };
  setting: string;
  referralReason: string;
  vitals?: PatientCaseV1["studentBrief"]["vitals"];
  interviewee?: {
    relationship: NonNullable<PatientCaseV1["interviewee"]>["relationship"];
    name?: string;
    age?: number;
    sex?: PatientCaseV1["profile"]["sex"];
  };
  learningObjectives: { area: string; description: string }[];
}

export function toStudentView(doc: PatientCaseV1): StudentView {
  const view: StudentView = {
    caseId: doc.metadata.id,
    department: doc.metadata.department,
    difficulty: doc.difficulty,
    patient: {
      name: doc.profile.name,
      age: doc.profile.age,
      sex: doc.profile.sex,
      occupation: doc.profile.occupation,
      preferredLanguage: doc.profile.preferredLanguage,
    },
    setting: doc.studentBrief.setting,
    referralReason: doc.studentBrief.referralReason,
    learningObjectives: doc.learningObjectives.map((o) => ({ area: o.area, description: o.description })),
  };
  if (doc.studentBrief.vitals) view.vitals = doc.studentBrief.vitals;
  if (doc.interviewee && doc.interviewee.relationship !== "self") {
    view.interviewee = {
      relationship: doc.interviewee.relationship,
      ...(doc.interviewee.name ? { name: doc.interviewee.name } : {}),
      ...(doc.interviewee.age !== undefined ? { age: doc.interviewee.age } : {}),
      ...(doc.interviewee.sex !== undefined ? { sex: doc.interviewee.sex } : {}),
    };
  }
  return view;
}
