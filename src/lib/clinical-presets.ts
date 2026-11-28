import type { ComponentType } from "react";
import {
  Baby,
  Brain,
  Dumbbell,
  HeartPulse,
  Stethoscope,
  TriangleAlert,
} from "lucide-react";
import type { EmotionState } from "@/types/patient";

export interface PractitionerRole {
  id: string;
  name: string;
  subtitle: string;
  icon: ComponentType<{ className?: string }>;
}

export interface PatientVitalsChart {
  bp: string;
  hr: string;
  rr: string;
  temp: string;
  spo2: string;
}

export interface PatientChart {
  recordId: string;
  ageSex: string;
  setting: string;
  chiefComplaint: string;
  vitals: PatientVitalsChart;
  allergies: string;
  priorHistory: string[];
  medicationsOnFile: string[];
  triageNote: string;
}

export interface PatientProfile {
  roleId: string;
  roleName: string;
  patientName: string;
  patientMeta: string;
  summary: string;
  openingLine: string;
  initialEmotion: EmotionState;
  chart: PatientChart;
}

export const PRACTITIONER_ROLES: PractitionerRole[] = [
  {
    id: "family-doctor",
    name: "Family Doctor",
    subtitle: "Primary care & general anamnesis",
    icon: Stethoscope,
  },
  {
    id: "physiotherapist",
    name: "Physiotherapist",
    subtitle: "Mobility, pain & rehabilitation",
    icon: Dumbbell,
  },
  {
    id: "emergency-physician",
    name: "Emergency Physician",
    subtitle: "Acute triage & red-flag screening",
    icon: TriangleAlert,
  },
  {
    id: "cardiologist",
    name: "Cardiologist",
    subtitle: "Cardiovascular & rhythm assessment",
    icon: HeartPulse,
  },
  {
    id: "pediatrician",
    name: "Pediatrician",
    subtitle: "Child & adolescent consultations",
    icon: Baby,
  },
  {
    id: "psychiatrist",
    name: "Psychiatrist",
    subtitle: "Mental health & empathetic intake",
    icon: Brain,
  },
];

export const DIFFICULTY_TIERS = [
  {
    id: "easy",
    label: "Cooperative",
    level: 3,
  },
  {
    id: "medium",
    label: "Guarded",
    level: 6,
  },
  {
    id: "hard",
    label: "Challenging",
    level: 9,
  },
] as const;

export const ROLE_PATIENTS: Record<string, PatientProfile> = {
  "family-doctor": {
    roleId: "family-doctor",
    roleName: "Family Doctor",
    patientName: "Marcus Vance",
    patientMeta: "49y · Long-haul truck driver",
    summary:
      "Chronic fatigue, waking up 4 times nightly to urinate, excessive thirst with sweet iced tea, intermittent blurry vision, and tingling toes.",
    openingLine:
      "Morning, doc. My wife practically hid my truck keys so I'd come in. I'm just dead tired lately and up all night using the bathroom.",
    initialEmotion: "neutral",
    chart: {
      recordId: "AV-GP-4902",
      ageSex: "49 yrs · Male",
      setting: "General Practice Clinic — Routine Consultation",
      chiefComplaint: "Persistent exhaustion and frequent nocturnal urination",
      vitals: {
        bp: "138/86 mmHg",
        hr: "82 bpm",
        rr: "16 /min",
        temp: "36.7 °C",
        spo2: "98 %",
      },
      allergies: "No known drug allergies (NKDA)",
      priorHistory: [
        "Borderline elevated BMI noted at occupational physical (2023)",
        "No prior hospitalizations documented",
      ],
      medicationsOnFile: ["None currently documented"],
      triageNote:
        "Patient arrived accompanied by spouse request; appears fatigued but alert and oriented.",
    },
  },
  physiotherapist: {
    roleId: "physiotherapist",
    roleName: "Physiotherapist",
    patientName: "Lukas Weber",
    patientMeta: "34y · Software engineer",
    summary:
      "3-week history of lower back stiffness after long desk sessions with occasional sharp pulling down the right posterior thigh.",
    openingLine:
      "Hi there. My lower back has felt locked up for the past three weeks, and standing up from my desk chair sends a pull down my right leg.",
    initialEmotion: "in_pain",
    chart: {
      recordId: "AV-PT-3418",
      ageSex: "34 yrs · Male",
      setting: "Outpatient Physiotherapy — Musculoskeletal Intake",
      chiefComplaint: "3-week lumbar stiffness with occasional right leg radiation",
      vitals: {
        bp: "122/78 mmHg",
        hr: "74 bpm",
        rr: "15 /min",
        temp: "36.6 °C",
        spo2: "99 %",
      },
      allergies: "No known drug allergies (NKDA)",
      priorHistory: [
        "Mild lumbar strain (2021), resolved conservatively",
        "Sedentary desk-based occupation (>9 hrs/day)",
      ],
      medicationsOnFile: ["Ibuprofen 400 mg PRN (self-reported at check-in)"],
      triageNote:
        "Walked in independently with slightly guarded lumbar posture; prefers standing over sitting in waiting area.",
    },
  },
  "emergency-physician": {
    roleId: "emergency-physician",
    roleName: "Emergency Physician",
    patientName: "Frank Miller",
    patientMeta: "58y · Retired mechanic",
    summary:
      "Heavy central chest pressure now occurring at rest, mild nausea, cold sweat, 35-year smoking history, stopped blood pressure medication.",
    openingLine:
      "Look, doc, my wife dragged me in here over nothing. It's just a little tightness in my chest—probably that greasy breakfast sandwich.",
    initialEmotion: "defensive",
    chart: {
      recordId: "AV-ER-5811",
      ageSex: "58 yrs · Male",
      setting: "Emergency Department — Urgent Triage Bay",
      chiefComplaint: "Central chest tightness since morning",
      vitals: {
        bp: "164/96 mmHg",
        hr: "94 bpm",
        rr: "20 /min",
        temp: "36.8 °C",
        spo2: "96 %",
      },
      allergies: "Penicillin (rash)",
      priorHistory: [
        "Primary hypertension (diagnosed 2020)",
        "Hyperlipidemia (last lab panel >2 yrs ago)",
      ],
      medicationsOnFile: [
        "Lisinopril 10 mg PO daily (prescription inactive / refill overdue)",
        "Atorvastatin 20 mg PO daily (unclear adherence)",
      ],
      triageNote:
        "Brought in by spouse; mildly diaphoretic at triage desk while minimizing discomfort.",
    },
  },
  cardiologist: {
    roleId: "cardiologist",
    roleName: "Cardiologist",
    patientName: "Arthur Pendelton",
    patientMeta: "71y · Retired professor",
    summary:
      "Two weeks of episodic irregular chest fluttering, shortness of breath on stairs, brief near-fainting spell, heavy weekend wine intake.",
    openingLine:
      "Good afternoon. I've been experiencing a curious fluttering in my chest for two weeks—I suspect barometric shifts affecting my vagal tone.",
    initialEmotion: "cooperative",
    chart: {
      recordId: "AV-CA-7104",
      ageSex: "71 yrs · Male",
      setting: "Cardiology Outpatient Clinic",
      chiefComplaint: "Intermittent chest fluttering over 2 weeks",
      vitals: {
        bp: "144/88 mmHg",
        hr: "118 bpm (irregular)",
        rr: "18 /min",
        temp: "36.6 °C",
        spo2: "97 %",
      },
      allergies: "Sulfa drugs",
      priorHistory: [
        "Mild hypertension, diet-controlled",
        "Benign prostatic hyperplasia",
      ],
      medicationsOnFile: ["Tamsulosin 0.4 mg PO nightly"],
      triageNote:
        "Pulse irregular on triage pulse oximetry; patient articulate and calm.",
    },
  },
  pediatrician: {
    roleId: "pediatrician",
    roleName: "Pediatrician",
    patientName: "Sarah & Mia",
    patientMeta: "7y · Accompanied by mother",
    summary:
      "Two days of right ear tugging, mild fever (38.4°C), poor appetite, and waking up crying last night.",
    openingLine:
      "Hi doctor, Mia started pulling at her right ear yesterday evening and barely touched her breakfast this morning.",
    initialEmotion: "anxious",
    chart: {
      recordId: "AV-PD-0723",
      ageSex: "7 yrs · Female (with mother, Sarah)",
      setting: "Pediatric Outpatient Clinic — Acute Visit",
      chiefComplaint: "Right ear discomfort and fever x 2 days",
      vitals: {
        bp: "98/64 mmHg",
        hr: "106 bpm",
        rr: "22 /min",
        temp: "38.4 °C",
        spo2: "99 %",
      },
      allergies: "No known drug allergies (NKDA)",
      priorHistory: [
        "Immunizations up to date",
        "Mild viral upper respiratory infection 1 week ago",
      ],
      medicationsOnFile: [
        "Pediatric acetaminophen suspension (1 dose last night)",
      ],
      triageNote:
        "Child clinging quietly to mother; flushed cheeks, cooperative for vitals.",
    },
  },
  psychiatrist: {
    roleId: "psychiatrist",
    roleName: "Psychiatrist",
    patientName: "Clara Hoffmann",
    patientMeta: "29y · Architect",
    summary:
      "Four months of persistent insomnia, racing thoughts at night, difficulty concentrating at work, and feeling emotionally drained.",
    openingLine:
      "Thanks for making time. I haven't slept more than three or four hours a night for months—my head just won't switch off.",
    initialEmotion: "anxious",
    chart: {
      recordId: "AV-PS-2915",
      ageSex: "29 yrs · Female",
      setting: "Outpatient Psychiatry — Initial Intake",
      chiefComplaint: "Chronic sleep onset/maintenance insomnia & daytime exhaustion",
      vitals: {
        bp: "116/74 mmHg",
        hr: "84 bpm",
        rr: "16 /min",
        temp: "36.7 °C",
        spo2: "99 %",
      },
      allergies: "No known drug allergies (NKDA)",
      priorHistory: [
        "No prior psychiatric inpatient history",
        "Recent normal CBC & thyroid panel via GP (last month)",
      ],
      medicationsOnFile: ["Over-the-counter melatonin 3 mg PRN"],
      triageNote:
        "Self-referred after GP ruled out thyroid dysfunction; appears tired with mild psychomotor restlessness.",
    },
  },
};

export function getDifficultySummary(level: number): string {
  if (level <= 3) {
    return "Patient is cooperative and shares key details when asked directly.";
  }
  if (level <= 7) {
    return "Patient is somewhat guarded and may omit sensitive context unless prompted.";
  }
  return "Patient deflects or catastrophizes; requires empathy and structured redirection.";
}
