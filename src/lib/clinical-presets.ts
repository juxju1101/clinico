import type { ComponentType } from "react";
import {
  Activity,
  Baby,
  Brain,
  HeartPulse,
  ShieldAlert,
  Stethoscope,
} from "lucide-react";
import type { EmotionState } from "@/types/patient";

export interface PractitionerRole {
  id: string;
  name: string;
  subtitle: string;
  icon: ComponentType<{ className?: string }>;
}

export interface PatientProfile {
  roleId: string;
  roleName: string;
  patientName: string;
  patientMeta: string;
  summary: string;
  openingLine: string;
  initialEmotion: EmotionState;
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
    icon: Activity,
  },
  {
    id: "emergency-physician",
    name: "Emergency Physician",
    subtitle: "Acute triage & red-flag screening",
    icon: ShieldAlert,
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
