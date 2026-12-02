export {
  AGE_GROUP_RANGES,
  ageGroupOf,
  toRequestRecord,
  requestFromRecord,
  validateGenerationRequest,
  type GenerationRequest,
} from "./request";
export {
  buildCompactGenerationPrompt,
  buildGenerationPrompt,
  GENERATION_PROMPT_VERSION,
  type GenerationPrompt,
} from "./prompt";
export { difficultyGuideline, measureDifficulty, type DifficultyMeasure } from "./difficulty";
export { checkPreferences, coverage, keyWords } from "./preferences";
export { checkHistoryCompleteness, historyCoverage, HISTORY_AREAS, type AreaCoverage, type HistoryArea } from "./completeness";
export { stampProvenance } from "./provenance";
export { toStudentView, type StudentView } from "./projection";
export { formatCaseReport, type ReportInfo } from "./summary";
export { patientCaseResponseSchema } from "./response-schema";
export { repairModelOutput, MIN_PROBES_DEFAULT, type Repair, type RepairResult } from "./normalize";
export {
  generatePatientCase,
  DEFAULT_GENERATOR_LABEL,
  GENERATION_TOTAL_STEPS,
  type Attempt,
  type AttemptOutcome,
  type GenerationOptions,
  type GenerationProgressEvent,
  type GenerationResult,
} from "./generate";
