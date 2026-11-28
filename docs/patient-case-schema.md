# Patient case schema v1.0.0

Written for: teammates building the patient agent, case creator, disclosure tracker and feedback engine.

The schema is a **data contract**. It is not a catalogue of patients. Every case, whether predefined, teacher-created or student-generated, uses the same format and goes through the same validator. Nothing in production code depends on a particular patient, disease, symptom, personality or fact ID.

**Status:** schema and validation only. The generation engine, patient agent, UI, voice and feedback engine are not built yet.

---

## 1. Dynamic by design

These rules are the contract between this module and everyone who consumes it.

1. **The schema describes shapes, not patients.** Any valid document is a valid case, whatever its content.
2. **Example files are not part of the contract.** Fixtures in `tests/fixtures/` exist only for tests and documentation. Production code must not read them.
3. **Never branch on content.** Do not write logic that depends on a patient name, a diagnosis, a symptom, a fact ID, or a personality `type` value. Drive behaviour from the structured fields: `behaviour`, `disclosure`, `groundTruth`, `awareness`, `reviewStatus`.
4. **Personality types are free-form tags.** Teachers and generators can invent any tag (e.g. `sarcastic`, `overly_polite`). The list in `WELL_KNOWN_PERSONALITY_TYPES` is advisory and nothing validates against it.
5. **Medical facts are immutable during an interview.** Load cases with `loadPatientCase`, which returns a deep-frozen copy (section 9).
6. **Closed vocabularies are structural.** Fact categories, departments, emotions, learning areas, disclosure strategies and review statuses are fixed. Only personality types and reaction triggers are open.

These are enforced by `tests/patient-case/no-hardcoding.test.ts` and `tests/patient-case/generated.test.ts`.

---

## 2. Files

| Path | What it is |
| --- | --- |
| `schemas/patient-case/patient-case.v1.schema.json` | The JSON Schema (draft 2020-12). Portable, usable from any language. |
| `src/modules/patient-case/validate.ts` | `validatePatientCase()`: JSON Schema check plus cross-field rules. |
| `src/modules/patient-case/load.ts` | `loadPatientCase()`, `computeMedicalDigest()`: server-side, immutability helpers. |
| `src/modules/patient-case/types.ts` | TypeScript types and enum constants, mirroring the schema by hand. |
| `scripts/validate-patient-case.ts` | CLI for case authors. Accepts files and directories. |
| `tests/fixtures/patient-case/valid/*.json` | Illustrative valid cases. Test fixtures and documentation examples only. |
| `tests/fixtures/patient-case/invalid/*.json` | Cases that must be rejected, each with the expected path. |
| `tests/helpers/case-factory.ts` | Neutral synthetic case builder for structural tests. |
| `tests/patient-case/*.test.ts` | Test suites (section 12). |

The only dependency added for this work is `ajv` (v8), the standard JSON Schema validator.

---

## 3. Creation modes

All three modes produce the same document shape. Only `metadata.creationSource` differs.

| `creationSource` | Who makes it | Typical content |
| --- | --- | --- |
| `predefined` | Avelios team, validated by mentors | Full medical content and a `medicalReview` |
| `teacher` | Teacher | Teacher chooses scenario, personality and objectives |
| `student` | Generated from student preferences | Department, personality and difficulty chosen by the student. Medical details stay hidden. |

`department` is `ER`, `GP` or `specialist`. If it is `specialist`, `metadata.specialty` is required.

For student-generated cases, `metadata.generation` records the request: the preferences, the generator name, the time and an optional seed. It is data only. The generator writes it and the validator checks its shape.

---

## 4. Document layout and audiences

| Section | Audience | Purpose |
| --- | --- | --- |
| `metadata` | Everyone | ID, version, source, department, revision, review status, generation provenance |
| `profile` | Student sees `name`, `age`, `sex`, `occupation`. Agent sees `personalBackground`. | Who the patient is |
| `difficulty` | Runtime | 1 (cooperative) to 10 (highly guarded) |
| `studentBrief` | Student | Setting, referral reason, visible vitals. **No hidden facts.** |
| `learningObjectives` | Student | Skills the student is expected to show |
| `medical` | **Hidden.** Agent, disclosure tracker and feedback only. | Ground truth, facts, clinical assessment |
| `personalities` | Agent | How the patient behaves and sounds |
| `defaultPersonalityId` | Runtime | Personality used when none is chosen |
| `extensions` | Consumers ignore unknown keys | Team-specific data |

`medical` is the only section with clinical truth. Do not send it to the student before the feedback is produced.

### 4.1 `metadata`

- `id`: lowercase slug, unique across the case library.
- `revision`: starts at 1 and increments on any change to medical content.
- `createdAt`: ISO 8601 with timezone.
- `createdBy`: opaque role or ID. Do not put personal names or emails here.
- `medicalReview`: section 8.
- `generation`: optional provenance (section 3).

### 4.2 `profile`

`name`, `age` (0-120), `sex` (`$defs/sex`: `female`, `male`, `intersex`, `unspecified`), `occupation`, `personalBackground`, `preferredLanguage` (BCP 47, e.g. `en`). Generated cases never use `unspecified` (section 16).

`personalBackground` is agent-facing. The student learns it by asking.

### 4.3 `studentBrief`

Student-facing context before the interview: `setting`, `referralReason`, and optional `vitals` (`bp`, `hr`, `rr`, `tempC`, `spo2`), each range-checked.

### 4.4 `learningObjectives`

Each objective has an `area` (`information_gathering`, `communication` or `clinical_reasoning`), a snake_case `skill` tag and a `description`. Feedback scores against these.

---

## 5. Medical ground truth (`medical`)

`medical` holds `facts` (section 6) and `clinicalAssessment` (section 7).

### 5.1 Medical background is stored as fact categories

The spec lists background items: symptoms, onset, severity, history, medication, allergies, family history and lifestyle. They are not a separate structure. Each is a fact with a category, so each truth is stored once.

| Background item | Fact category |
| --- | --- |
| Presenting complaint | `chief_complaint` |
| Symptoms | `symptom`, `associated_symptom` |
| Symptom onset | `onset`, `timing` |
| Severity | `severity` (`value` and `unit` hold the scale score) |
| Aggravating / relieving factors | `aggravating_factor`, `relieving_factor` |
| Medical history | `past_medical_history`, `surgical_history` |
| Medication | `medication` |
| Allergies | `allergy` |
| Family history | `family_history` |
| Lifestyle | `lifestyle`, `social_history` |
| Review of systems | `review_of_systems` |

The schema requires at least one `chief_complaint` fact.

---

## 6. Medical facts

Each fact is one atomic piece of medical truth:

| Field | Meaning |
| --- | --- |
| `id` | Unique slug within the case. Other sections refer to it by this ID. |
| `category` | See 5.1. |
| `topics` | Tags for matching student questions and grouping feedback. At least one. |
| `groundTruth` | `finding` (`present` or `absent`), clinician-facing `description`, optional `value` and `unit`. |
| `awareness` | `knows` or `unknown_to_patient`. See 6.1. |
| `layPhrasing` | Lay words. `answer` when the patient knows it. `unknownAnswer` when they don't. |
| `disclosure` | When the patient reveals it. See 6.3. |
| `reviewStatus` | `illustrative`, `pending_review` or `approved`. |

### 6.1 Unknown vs. negative

| Case | `groundTruth.finding` | `awareness` | Patient says |
| --- | --- | --- | --- |
| Explicitly negative: no fever | `absent` | `knows` | "No fever." |
| Positive finding the patient cannot report | `present` | `unknown_to_patient` | "I don't remember that." |
| Positive finding the patient knows | `present` | `knows` | The disclosed answer. |

Rules:

- **Absent facts must still be listed.** If a denial is not a fact, the patient might invent one.
- **"I don't know" is not a denial.** Never answer "no" to an unknown fact or "I don't know" to an absent one.
- **If no fact covers a topic**, the patient has no information about it. The runtime should answer as unknown or not relevant, and must not improvise medical content. This is a runtime rule the schema cannot enforce.

### 6.2 Immutability

Facts are immutable within a session. Only `disclosure` rules and the session's revealed state change during an interview. Personality overrides change when a fact is revealed, never what is true. Changing medical content means a new `revision`. Use `loadPatientCase` and store the `medicalDigest` (section 9).

### 6.3 Disclosure

`disclosure.strategy` says how a fact is revealed:

| Strategy | Revealed when |
| --- | --- |
| `volunteer` | The patient says it unprompted when relevant. |
| `when_asked` | A student question matches one of `topics`. |
| `when_pressed` | The student has followed up on `topics` at least `minProbes` times. |
| `explicit_only` | The student names one of `topics` directly. A vague question does not unlock it. |

Optional gates on any strategy:

- `afterFactIds`: facts that must be revealed first. They must exist and must not form a cycle.
- `minTrust` (0-100): rapport level the runtime must reach.
- `requiresEmpathy`: the student must have shown empathy first.
- `note`: authoring note for the patient agent. Not shown to the student.

`topics` is required for every strategy except `volunteer`. `minProbes` is required for `when_pressed` and forbidden otherwise.

---

## 7. Clinical assessment (hidden)

`medical.clinicalAssessment` is for the feedback engine. It is never shown to the student during the session.

- `expectedDiagnosis`: the working diagnosis.
- `differentialDiagnoses`: at least one.
- `correctNextStep`: `description` and `urgency` (`immediate`, `urgent`, `routine`).
- `essentialFactIds`: fact IDs the student must uncover. Must exist; no duplicates.
- `redFlags`: `{ factId, rationale }`. The fact IDs must exist.
- `clinicalPearls`: optional teaching notes.
- `reviewStatus`: section 8.

---

## 8. Personalities and medical review

### 8.1 Personalities

A personality changes how the patient behaves and sounds, not what is true. A case can have several personalities for the same scenario. They reference facts by ID and never copy them.

Each personality has:

- `type`: a **free-form tag**, e.g. `anxious`, `sarcastic`, `overly_polite`, `matter-of-fact`. `WELL_KNOWN_PERSONALITY_TYPES` in `types.ts` lists suggestions. The schema accepts any tag matching `^[a-z][a-z0-9_-]{1,39}$`. Do not branch on the value (section 1).
- `label`, `openingLine`: the patient's first words.
- `behaviour`:
  - `speakingStyle`: `verbosity` (`terse`, `moderate`, `verbose`), `register` (`plain`, `colloquial`, `formal`), optional `description`.
  - `emotionalBaseline`: one of the emotion states shared with the event bus.
  - `disclosureWillingness`: `guarded`, `neutral` or `forthcoming`. The general default.
  - `typicalReactions`: at least one `{ trigger, emotion, description }`. `trigger` is a free-form tag. `WELL_KNOWN_REACTION_TRIGGERS` lists suggestions.
- `disclosureOverrides`: per-fact replacement disclosure rules for this personality (6.3).
- `voice`: provider-neutral. `profile` has `timbre`, `speakingRate` (0.5-1.5), `locale` and `ageImpression` (`child`, `adolescent`, `young_adult`, `adult`, `middle_aged`, `older_adult`). `emotionalExpression` has `intensity` (0-1) and optional `audibleCues`. The schema has no provider voice IDs. Map these to a voice in the voice module.

### 8.2 Medical review

Every medical block has a `reviewStatus`:

| Status | Meaning |
| --- | --- |
| `illustrative` | Example or draft content. Not medically validated. **Do not use with students as real content.** |
| `pending_review` | Awaiting Avelios mentor review. |
| `approved` | Mentor-approved. |

`metadata.medicalReview.status` is the case-level status. **The case can be `approved` only if every fact and the clinical assessment are `approved`.** The validator enforces this.

Mentor workflow:

1. Review each fact's `groundTruth`, `layPhrasing` and `disclosure`, and the `clinicalAssessment`.
2. Set `reviewStatus` to `approved` on each reviewed block.
3. Set `metadata.medicalReview` to `approved`, with `reviewedBy` (a role or opaque ID) and `reviewedAt`.
4. Any content edit means a new `revision`, and the changed blocks need review again.

Every fixture under `tests/fixtures/patient-case/valid/` is `illustrative`. Their medical content needs mentor validation before any use.

---

## 9. Consuming the schema

### 9.1 Validate a case in code

```ts
import { validatePatientCase } from "@/modules/patient-case";

const result = validatePatientCase(rawJson);
if (!result.ok) {
  for (const issue of result.issues) console.error(issue.path, issue.message);
} else {
  const patientCase = result.patientCase; // typed as PatientCaseV1
}
```

`validatePatientCase` takes `unknown`. Use it on every value that crosses a boundary: API input, file load, LLM output.

### 9.2 Load a case for a session (server-side)

```ts
import { loadPatientCase } from "@/modules/patient-case/load";

const loaded = loadPatientCase(rawJson);
if (loaded.ok) {
  // loaded.patientCase is deep-frozen: any write to it throws or is refused.
  // Store loaded.medicalDigest with the session. Compare it again before scoring.
}
```

`load.ts` uses `node:crypto`. Import it from the server only, not from `index.ts` and not from client bundles.

### 9.3 Validate from the command line

```bash
npm run validate:case -- tests/fixtures/patient-case/valid/          # a whole directory
npm run validate:case -- path/to/case.json [more.json ...]           # one or more files
```

A directory validates every `*.json` file directly inside it. The command prints a final `N valid, M invalid` line and exits with code 1 on any failure.

### 9.4 Other languages

Use `schemas/patient-case/patient-case.v1.schema.json` with any draft 2020-12 validator. The cross-field rules in section 10 are only enforced by the TypeScript validator. A non-TypeScript consumer must reimplement them or call the TypeScript validator.

### 9.5 Types

`src/modules/patient-case/types.ts` exports `PatientCaseV1`, `DeepReadonly`, enum constants, and the `WELL_KNOWN_*` suggestion lists. Types are written by hand. The test suite checks that the enum constants match the schema, so changing one without the other fails. The other type fields are not checked this way. When you change the schema's structure, update `types.ts` too.

### 9.6 Building the student view

Do not send the whole document to the student. Send only:

- `metadata` (without `medicalReview` and `generation`, if you prefer),
- `profile` without `personalBackground`,
- `difficulty`, if you show it,
- `studentBrief`,
- `learningObjectives`.

Leave out `medical`, `personalities`, and `profile.personalBackground`. Write a projection function and test it. There is no built-in projection yet.

### 9.7 Extending the schema

In order of preference:

1. **Free-form tags** for personality types and reaction triggers, which need no change at all.
2. **`extensions`** at the top level for team-specific data. Consumers must ignore unknown keys there.
3. **Schema change** for anything else. Bump `schemaVersion` and add a migration note.

The schema is closed (`additionalProperties: false`) everywhere except `extensions`. A typo is an error, not silent data.

---

## 10. What the validator checks

JSON Schema covers structure, enums, ranges, required and conditional fields, free-form tag shapes and the shape of `generation`.

The TypeScript validator adds:

- Fact, personality and learning objective IDs are unique within their lists.
- `defaultPersonalityId` exists.
- `essentialFactIds` and `redFlags[].factId` refer to existing facts.
- `afterFactIds` refer to existing facts, do not reference the fact itself, and form no cycle, checked per personality.
- Overrides refer to existing facts, with at most one per fact per personality.
- `approved` review status requires every medical block to be approved.

Not checked, and left to authors and mentors:

- Medical correctness.
- Whether student-facing text leaks hidden facts.
- Whether a fact's description is consistent with its `layPhrasing`.
- Whether the case is pedagogically sensible.

---

## 11. Migration notes: existing code

This schema is the target format. The existing code uses other shapes, and this work did not migrate them. Nothing in the existing modules was changed.

| Existing | Difference | Migration note |
| --- | --- | --- |
| `src/types/patient.ts` (`PatientCaseSchema`, Zod) | Flat `persona` and `facts` with `disclosure.condition`, `department` as a free string | Map `facts` to `medical.facts`, `persona` to `personalities[]`, `condition` to `strategy`. |
| `src/types/patient.ts` `FactCategorySchema` | Has `red_flag` and `hpi`, which v1 does not have | Map `red_flag` to a symptom fact plus a `clinicalAssessment.redFlags` entry. `hpi` maps to `onset`, `timing` or `associated_symptom`. |
| `src/db/schema.ts` `MedicalTruth` and `CasePersona` | Departments are `ER`, `GP`, `CARDIOLOGY`. v1 uses `ER`, `GP`, `specialist` plus `specialty`. | Map `CARDIOLOGY` to `specialist` with `specialty: "cardiology"`. |
| `src/db/schema.ts` `MedicalTruthFact.disclosureTrigger` | Free text, not structured | Convert to a `disclosure` rule. The free text becomes `note`. |
| `src/db/seed.ts` | **Hardcoded catalogue**: six named patients (Frank Miller, Elena Rostova, Marcus Vance, Chloe Bennett, Arthur Pendelton, Nadia Okafor) in the legacy shape. Nothing imports it. | Not removed in this change. The running app reads cases from the database, so removing the file would empty the case library. Decide whether to delete it or move it into `tests/fixtures/` once generation exists. |
| `src/db/seed.ts` `voice: "ash"` | Provider-specific voice name | Replace with `voice.profile` and map to a voice in the voice module. |
| `src/modules/patient-engine/fact-tracker.ts` | Matches on `requiredKeywords` | Match on `topics` instead. |

The seed is the only place with hardcoded patients. The no-hardcoding guard scans the contract surface (`src/modules/patient-case`, `scripts/` and the schema). It does not scan the legacy seed.

---

## 12. Tests

| Command | What it checks |
| --- | --- |
| `npm test` | Everything below |
| `tests/patient-case/schema.test.ts` | Each rule, using the neutral synthetic case from `tests/helpers/case-factory.ts`, plus the drift guard for enum constants |
| `tests/patient-case/fixtures.test.ts` | Every file in `tests/fixtures/patient-case/` is discovered and checked. Adding a file adds a test. |
| `tests/patient-case/generated.test.ts` | 100 random valid cases, and 100 corrupted cases rejected at the expected path, from a fixed seed |
| `tests/patient-case/immutability.test.ts` | Deep freeze, caller input untouched, and digest behaviour |
| `tests/patient-case/no-hardcoding.test.ts` | Fixture names and IDs do not leak into the contract, and no source file reads the fixtures |

---

## 13. Checklist for a new case

1. Write the JSON, or generate it. Give it a unique `metadata.id` and `revision: 1`.
2. Add a `chief_complaint` fact. List every fact the patient must be able to answer, including explicit absences.
3. Mark each fact the patient cannot answer with `awareness: unknown_to_patient` and an `unknownAnswer`.
4. Add the clinical assessment, and make sure `essentialFactIds` and `redFlags` point at real facts.
5. Add at least one personality. Use `disclosureOverrides` to vary disclosure. Do not copy facts.
6. Run `npm run validate:case -- <file>` and `npm test`.
7. Keep `reviewStatus` at `illustrative` or `pending_review` until a mentor has approved it.

To add it to the test suite, copy it into `tests/fixtures/patient-case/valid/`. No code change is needed.

---

## 14. Known limitations

- Immutability at runtime is enforced by `loadPatientCase`. Code that handles the case without going through it has no protection.
- The TypeScript types are hand-written. Only the enum constants are checked against the schema.
- The validator imports the JSON with an import attribute (`with { type: "json" }`). Tests and the CLI run under `tsx`. The Next.js bundle has not been built with it yet, so check during the first `next build`.
- The schema does not use the `format` keyword. Timestamps and language tags use `pattern`, so any JSON Schema library validates them the same way.
- `tsc` reports one existing error, `Cannot find name 'LayoutProps'` in `src/app/layout.tsx`. It predates this work and was left alone.

---

## 15. B2 additions (caregiver interviews and generation provenance)

Version stays `1.0.0`. All additions are optional, so existing cases remain valid.

- **`interviewee`** (top level): who answers the student's questions when that is not the patient. Has its own `behaviour`.
- **`fact.intervieweeKnowledge`**: `direct`, `observed` or `unknown`. Required for every fact when the interviewee is not the patient.
- **`metadata.generation.requested`**: now records the full request (mode, age group, exact age, behaviours, condition, symptoms, history, objectives, interviewee relationship, instructions).

The validator adds `checkIntervieweeRules` in `validate.ts`. Full details, the difficulty measure and the CLI are in `docs/patient-generation.md`.

## 16. Speaker demographics and voice (voice/avatar compatibility)

Version stays `1.0.0`; see the migration note below.

- **`$defs/sex`** is shared by `profile.sex` and `interviewee.sex`.
- **`interviewee.sex`** and **`interviewee.voice`** are new. `voice` reuses the personality voice structure (`$ref: #/$defs/personality/properties/voice`); there is no second voice schema.
- **For any relationship other than `self`, `interviewee.age`, `.sex` and `.voice` are required** (schema `if`/`then`).
- **`metadata.generation.requested.sex`** records a requested patient sex.
- New cross-field rules (`checkSpeakerRules` in `validate.ts`):
  - the heard voice's `ageImpression` must fit the speaker's age (`VOICE_AGE_RANGES`, wide and overlapping): every personality voice against `profile.age` in a self-interview, `interviewee.voice` against `interviewee.age` otherwise. Personality voices in a caregiver interview are not checked, because the patient is not heard;
  - a generated case (`metadata.generation` present) may not use `unspecified` for the patient's or the interviewee's sex.
- Types: `Sex`, `REQUESTABLE_SEXES`, `VoiceProfile`, `VoiceAgeImpression` (now including `child` and `adolescent`, which the schema already allowed).

**Migration for saved cases.** These changes only add requirements, so a case saved before them can now fail validation:

| Saved case | Fails at | Fix |
| --- | --- | --- |
| Caregiver interview (non-self interviewee) without `age`, `sex` or `voice` | `/interviewee` | add the missing fields (or regenerate) |
| Generated case with `profile.sex` or `interviewee.sex` = `unspecified` | `/profile/sex`, `/interviewee/sex` | set the sex (or regenerate) |
| A heard voice whose `ageImpression` contradicts the speaker's age | `.../voice/profile/ageImpression` | choose a fitting impression |

Nothing is migrated automatically, because filling a caregiver's demographics or voice would be inventing them. `npm run validate:case -- .vip-debug/cases` lists every saved case that needs attention. Self-interview cases with a stated sex and fitting voices are unaffected. All fixtures were updated and validate.
