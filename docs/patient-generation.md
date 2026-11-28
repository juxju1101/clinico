# Patient case generation (B2)

Written for: teammates who will run the generator, review its output, and build the patient agent (B3) on top of it.

B2 turns a student's or teacher's request into a complete patient case in the B1 schema. It validates the request, builds the prompt, calls the model, validates and checks the result against the request, retries with feedback when needed, and returns a frozen case plus the student-facing view.

The model is **Google Gemini**, through the shared client in `src/modules/llm/`. See `docs/llm-architecture.md` for why and for the rules every B task follows.

**Status:** implemented and covered by automated tests with a mocked model. **Not yet tested against the live API.** Run the manual checks in section 8 before relying on it.

---

## 1. Modes and inputs

Student and teacher modes use the same engine and produce the same schema. The difference is which inputs are allowed.

| Input | Student | Teacher | Notes |
| --- | --- | --- | --- |
| `department` | optional | optional | ER, GP or specialist |
| `difficulty` | optional | optional | integer 1-10 |
| `age` | optional | optional | exact age 0-120. The only age input: the age group is derived from it and recorded for reference. |
| `sex` | optional | optional | `female`, `male` or `intersex`. Left out: the generator chooses a medically appropriate one. |
| `behaviours` | optional | optional | any words, 2-40 characters, up to 5. Not a fixed list. |
| `condition` | no | optional | must be the expected diagnosis |
| `symptoms`, `history` | no | optional | each must be represented by a fact |
| `learningObjectives` | no | optional | each must be covered by a case objective |
| `intervieweeRelationship` | no | optional | self, parent, caregiver, guardian, spouse_partner, sibling, other |
| `additionalInstructions` | no | optional | free text, up to 1000 characters. Given to the model; not checked automatically. |

**Every preference is optional in both modes.** Anything left out is chosen by the generator; anything given is binding. An empty request (`{}`) is valid, and `mode` defaults to `student`. Student mode still rejects teacher-only fields before any API call. The generated case stays strict: whatever the generator chooses must pass the full B1 validator.

An infant cannot be their own interviewee. The request validator refuses that combination.

## 2. What is checked, and in what order

Each attempt goes through these gates. A failure sends the exact problems back to the model.

1. **Request** (`request.ts`): types, ranges, mode rules, age-group consistency. Failures make no API call.
2. **JSON** (`generate.ts`): the reply must parse as a JSON object.
3. **Provenance** (`provenance.ts`): the generator sets the id, timestamps, revision, `generation.requested`, `creationSource`, and difficulty. It resets the review status to `illustrative` whatever the model wrote. Generated content is never approved automatically.
4. **Schema and cross-field rules** (`load.ts`, `validate.ts`): the full B1 validator, including the caregiver rules in section 4.
5. **Explicit preferences** (`preferences.ts`): department, exact age or age group, requested behaviour words on the default personality, condition, symptoms, history, learning objectives, interviewee relationship. Optional values that were not requested are not checked.
6. **History completeness** (`completeness.ts`): every history area covered (section 15).

Difficulty is **not** a gate. The structural score is calculated for debugging only (section 5).

Text matches are lenient: at least 60% of the key words must appear, because the model paraphrases. Behaviour matching is lexical, so "anxious" must appear in the default personality's type or label.

## 3. Bounded retries

- **Validation retries:** up to `maxAttempts` (default 3). Each retry repeats the earlier problems in the prompt, under "Your previous attempt was rejected".
- **Transient API retries:** up to `maxTransportRetries` (default 2) per attempt, with backoff (500 ms, then 1000 ms). Timeouts, 408, 409, 429 and 5xx are transient.
- **Fatal API errors** stop at once: bad key (401), bad request (400), and a refusal.

Every attempt is recorded with its outcome, latency, raw response and issues.

## 4. Caregiver interviews and the schema change

The B1 schema gained three optional additions. Version stays `1.0.0`. Existing cases have no interviewee, so they still mean "the patient describes their own symptoms", and all B1 fixtures still validate.

| Addition | Purpose |
| --- | --- |
| `interviewee` (top level, optional) | Who answers: `relationship`, optional `name` and `age`, and their own `behaviour` (same shape as a personality's). |
| `fact.intervieweeKnowledge` (optional) | Per fact: `direct` (they experienced it), `observed` (they saw it), `unknown` (they cannot report it). Required for every fact when the interviewee is not the patient. |
| `metadata.generation.requested` (extended) | Records the full request: mode, age group, exact age, behaviours, condition, symptoms, history, objectives, interviewee relationship, instructions. |

New cross-field rules (`validate.ts`, `checkIntervieweeRules`):

- A patient under 2 cannot be their own interviewee. This is about being able to give a history at all. Communication ability is never inferred from age.
- When the interviewee is the patient, their age must match `profile.age`.
- A parent must be at least 15 years older than the patient, when both ages are given.
- Every fact needs `intervieweeKnowledge` when the interviewee is someone else.
- A fact the interviewee cannot report needs `layPhrasing.unknownAnswer`.

A caregiver "may observe symptoms but cannot automatically know everything the patient experiences". That is why each fact declares what the caregiver can know.

## 5. Difficulty

The **requested difficulty (1–10) is authoritative.** It is a required input, it is written into the case and the student view, and it is never replaced by a calculated value. The prompt describes each level qualitatively (see below).

A structural score from 1 to 10 is still calculated, **for debugging only** (Fix 2.2). It never accepts, rejects or retries a case. It appears in the report and the CLI's offline check next to the requested difficulty. It reads the case's structure and nothing else:

| Component (weight) | What it measures |
| --- | --- |
| `factCount` (0.20) | number of facts, from 2 (score 0) to 8 (score 1) |
| `hiddenShare` (0.15) | share of facts that are not volunteered |
| `askedShare` (0.15) | share that needs a specific question (`when_pressed`, `explicit_only`) |
| `unknownShare` (0.15) | share the patient or interviewee cannot report |
| `prerequisites` (0.10) | number of `afterFactIds` links, up to 3 |
| `guardedness` (0.15) | average willingness across personalities (guarded 1, neutral 0.5, forthcoming 0) |
| `intervieweeAnswers` (0.10) | 1 if someone other than the patient answers |

Age and personality type are not inputs. Tests check that changing them leaves the score unchanged.

The prompt gives only qualitative guidance: 1–3 typical symptoms, clear descriptions and straightforward communication; 4–6 some ambiguity, additional history and follow-up questions; 7–10 complex or atypical presentations, communication challenges and incomplete or indirect answers. It has no fact-count or percentage targets, and it states that difficulty never makes a history less complete.

**Why it is no longer a gate.** A live run at difficulty 9 rejected an otherwise valid case because its structural score was 6.2. The score rewards more facts and more hidden facts, which conflicts with the qualitative guidelines and with complete histories at every level. `difficulty_mismatch` and the difficulty retry were removed. `tests/patient-generation/regression-live.test.ts` proves that a valid, complete case requested at 9 with a score of 6.2 is accepted on the first attempt, with its difficulty kept at 9.

## 6. Provenance and review

- `metadata.creationSource` is `student` or `teacher`, from the mode.
- `metadata.generation` records the request, the generator label (`gemini:<model>`), and the time. A seed is recorded only if one is supplied.
- `medicalReview.status` and every block's `reviewStatus` are `illustrative`. A model that claims approval is corrected, and the correction is reported.
- Only a mentor can move content on to `pending_review` or `approved`, through the B1 workflow.

## 7. Student view and hidden content

`toStudentView()` (`projection.ts`) is the only view a student may see. It contains: case id, department, requested difficulty, patient name, age, sex, occupation, preferred language, setting, referral reason, visible vitals, the interviewee's relationship (and name and age, if given), and learning objectives.

It excludes: the case title (it can name the diagnosis), the medical block, personality type, label and opening line, the patient's personal background, and the interviewee's behaviour. Tests check that none of the hidden text appears in the serialised view.

Teacher and debug output (`formatCaseReport`, the saved files in `.vip-debug/`) contains the hidden medical block. Keep it local.

## 8. Using the generator

### 8.1 Automated tests (no API calls, no credits)

```bash
npm test
```

### 8.2 Interactive CLI

```bash
npm run generate:case
```

The CLI reads `GEMINI_API_KEY`, and optionally `GEMINI_MODEL` (default `gemini-3.5-flash`) and `GEMINI_TIMEOUT_MS`, from `.env`. It prints only whether the key is set, never its value. Preview and saved-case checks work without a key.

Main menu:

1. **New patient request.** Choose mode, department, difficulty, and optionally an age group and behaviours. In teacher mode you can also enter an exact age, condition, symptoms, history, objectives, interviewee and instructions. Enter skips anything optional.
   - `p` previews the exact prompts. **No API call.** Also saved to `.vip-debug/prompts/`.
   - `g` generates. Calls the model. Prints every attempt, the issues it hit, and the final report.
   - After a successful run: `s` saves locally, `j` prints the full JSON, `t` prints the student view, `r` prints the raw model replies, `p` prints the prompts sent.
2. **Saved cases.** Lists files in `.vip-debug/cases/`. Shows the report, the student view, the JSON, or re-checks the case offline: schema, preferences and difficulty against the request it was generated from. No API call.
3. **Validate a case file.** Any JSON file, validated with the B1 validator and then checked offline the same way.

Saved files:

- `.vip-debug/cases/<id>.json`: the complete case, including hidden medical content.
- `.vip-debug/runs/<id>.run.json`: the request, attempts, prompts, raw replies, digest and latency.
- `.vip-debug/prompts/preview-*.txt`: prompt previews.

`.vip-debug/` is in `.gitignore`, and it also contains its own `.gitignore` that ignores everything.

### 8.3 Acceptance checks you can run yourself

1. `npm run generate:case`, then `1`, then `student`, `ER`, `5`, Enter, Enter, `p`. Expect the prompt preview, the words "Department (required): ER", and no API call.
2. Same request with `g`. Expect `RESULT: VALID` (or a clear failure with the reason and attempts), a report, and a student view with no diagnosis or fact text.
3. Teacher mode: `2` for a 9-year-old asthma case with a parent interviewee. Expect an interviewee section naming the parent, and facts with `interviewee:` knowledge.
4. Difficulty: generate the same department at difficulty 2 and at difficulty 9. The two reports should differ clearly in fact count, hidden share, and guardedness.
5. Infant: `ageGroup` infant and interviewee `parent`. The patient age should be 0 or 1, and the report should name the parent.
6. Saved cases: `2`, pick the case, `c`. Expect "VALID" and "consistent with the saved request".

## 9. Limitations and open decisions

- **Not tested against the live model.** Automated tests use a mocked model and a fake `fetch`. The structured-output schema is the B1 schema, sent with `strict: false`. Check on the first live run that the model accepts it.
- **Model quality and cost.** The default is `gemini-3.5-flash`, a balance of quality and cost that supports JSON output. For harder cases, set `GEMINI_MODEL` to a stronger model and compare the reports.
- **Text checks are lexical.** Behaviour, condition, symptom and objective matching uses words, not meaning. A correct but differently worded case can fail, and a wrong case that uses the right words can pass. Mentors judge medical content.
- **Difficulty is structural.** The score measures how a case is built, not how hard it is to talk to in practice. B3 may need its own measures.
- **Additional instructions are not checked.** They reach the model only.
- **Legacy seed.** `src/db/seed.ts` still holds the six hardcoded patients. The generator does not depend on it, and the hardcoding test checks that. Whether to remove it is still open.
- **No conversation.** B2 generates the case only. The patient agent that plays it is B3.
- **Prompt separation.** The generation prompt lives in `prompt.ts`. The B3 patient-agent prompt should live elsewhere.

## 10. Files

| Path | Role |
| --- | --- |
| `src/modules/patient-generation/request.ts` | Request validation, age groups, provenance record |
| `src/modules/patient-generation/prompt.ts` | Generation prompt (system and user) |
| `src/modules/llm/` | Shared Gemini client, retry policy, schema conversion, config (used by all B tasks) |
| `src/modules/patient-generation/response-schema.ts` | The B2 response schema (B1 schema minus meta keys) |
| `src/modules/patient-generation/generate.ts` | Bounded generation loop (validation retries; transport retries via the shared policy) |
| `src/modules/patient-generation/provenance.ts` | Generator-owned fields and review reset |
| `src/modules/patient-generation/preferences.ts` | Explicit-preference checks |
| `src/modules/patient-generation/difficulty.ts` | Structural difficulty measure and check |
| `src/modules/patient-generation/projection.ts` | Student-facing view |
| `src/modules/patient-generation/summary.ts` | Teacher/debug report |
| `scripts/patient-generator.ts` | Interactive CLI (`npm run generate:case`) |
| `schemas/patient-case/patient-case.v1.schema.json` | B1 schema, with the additive B2 fields |
| `src/modules/patient-case/validate.ts` | `checkIntervieweeRules` added |
| `tests/patient-generation/*.test.ts`, `tests/llm/*.test.ts` | Automated tests (mocked model and fetch) |
| `tests/helpers/mock-llm.ts`, `tests/helpers/fixtures.ts` | Test helpers |
| `tests/fixtures/patient-case/valid/infant-caregiver-interview.json` | Caregiver fixture |
| `tests/fixtures/patient-case/invalid/infant-without-caregiver.json` | Invalid counterpart |

---

## 11. Schema compliance: lost constraints, format rules and retries

**The problem.** Gemini's `responseSchema` accepts only a subset of JSON Schema. The converter in `src/modules/llm/schema.ts` drops what the subset cannot express, and it now reports each drop (`convertWithReport`). The live run at difficulty 9 failed because the model broke three of the dropped rules: a personality type with spaces, a blood pressure with units, and a `when_pressed` rule with no `minProbes`.

**What is dropped (from the report on the B1 schema):** six regex `pattern`s (ids, topic tags, personality and trigger tags, language tags, timestamps, blood pressure), the `if`/`then` and `allOf` blocks (the `minProbes`, `topics` and awareness rules, plus the specialist rule), the chief-complaint `contains`, `additionalProperties` and `uniqueItems`. Some caregiver rules are only in the TypeScript validator and never reach the schema.

**What the prompt does now.** The system prompt has a numbered FORMAT RULES section (`format-rules.ts`). Each rule states the constraint in words, with valid and invalid examples. The regexes are read from the B1 schema, so they cannot drift. Tests enforce three things: every regex in the B1 schema has a rule, every dropped keyword the converter reports has a rule, and every example matches its pattern.

**What a retry sends now.** A rejected attempt is sent back with:

1. each failing path, with the message and the value currently there,
2. an instruction to change only the listed locations, keeping every other field, id and valid value exactly as it was,
3. the model's previous answer, verbatim, in `<previous_answer>` tags.

(There used to be a separate difficulty retry. It was removed in Fix 2.2, because difficulty is no longer a rejection reason.)

**Cost.** Sending the previous answer roughly doubles the input for each retry. The retry limit is unchanged, so the total is bounded at three attempts.

**Not changed.** The B1 validator, the difficulty score, and the retry limit are unchanged, and no features were added.

**Inspecting it.** The preview shows the FORMAT RULES section and the number of constraint groups the converter cannot carry. After a failed run, `r` shows each raw reply, and `p` shows the prompt sent for every attempt, including the retries.

---

## 12. Fixes after the first live failures (difficulty 9)

The live run failed in three attempts: missing `minProbes` (attempt 1), a difficulty mismatch (attempt 2), and output that was cut off mid-JSON (attempt 3).

### 12.1 Disclosure rules and the converted schema size

An earlier fix rewrote conditionals such as "when_pressed requires minProbes" into `anyOf` branches, so that Gemini would enforce them. Gemini rejected the result with HTTP 400 ("too many states for serving"). Each branch copied the whole object, the branches nested, and every description was copied with them.

That rewrite has been **reverted**. Conditionals are again dropped and reported, and the FORMAT RULES state them in words. `minProbes` is now covered by the deterministic repair in 12.2 (default 1, reported).

The converter also **strips `description` text** from the schema sent to Gemini (`keepDescriptions: false` by default). Descriptions carry no constraint, and the prompt explains the fields. Field names called `description`, such as `groundTruth.description`, are kept.

| Converted schema sent to Gemini | Characters | `anyOf` blocks |
| --- | --- | --- |
| With the `anyOf` rewrite (rejected live) | 38,242 | 15 |
| Before the rewrite, with descriptions (accepted live at difficulty 3) | 19,574 | 1 |
| **Now** | **10,343** | **1** |

The one remaining `anyOf` is the string, number or boolean union for `groundTruth.value`. `tests/llm/schema-budget.test.ts` fails if the converted schema exceeds 15,000 characters or 2 `anyOf` blocks, or if it carries description text. Mocked tests cannot detect this kind of failure in any other way.

The B1 schema file is unchanged. Only the converted copy sent to Gemini is simplified.

### 12.2 Deterministic repairs before validation

`normalize.ts` repairs formatting errors that have exactly one safe, mechanical fix, before the B1 validator runs. The validator itself is unchanged and strict. Every repair is recorded on the attempt and shown by the CLI.

| Repair | Rule |
| --- | --- |
| `when_pressed` with no `minProbes` | set to **1**, the documented default (`MIN_PROBES_DEFAULT`) |
| `minProbes` on `volunteer`, `when_asked` or `explicit_only` | removed |
| `minProbes` given as a numeric string | converted to a number |
| `null` values | removed (the schema allows no nulls) |
| tags (topics, skills, personality types, triggers) | lowercased, spaces to underscores, disallowed characters removed, only if the result is a valid tag |
| blood pressure with units or spaces | reduced to `systolic/diastolic` |

**Never changed:** ids, descriptions, findings, awareness, lay phrasing, the list of facts, or the clinical assessment. A field with no safe mechanical fix is left alone. For example, `when_pressed` with no `topics` is not filled in. The validator rejects it and the model is asked to fix it. Nothing is guessed.

### 12.3 Cut-off output

**Finding.** The client asked for 16,384 output tokens. `models.get` reports an output limit of 65,536 for `gemini-3.5-flash`, and the model thinks before answering. Thinking tokens count against the output limit, so a long case could run out of budget mid-JSON. The client did not record the finish reason, so this could not be confirmed for the failed attempt.

**Fix.**

- The client requests the model's full output limit (`GEMINI_MAX_OUTPUT_TOKENS` = 65,536).
- The client returns `finishReason` and token usage, including `thinkingTokens`. Every attempt records them, and the CLI prints them.
- A `MAX_TOKENS` answer becomes outcome `truncated`. It is never parsed, repaired or guessed at, even when it happens to parse. The retry asks for a complete, shorter answer and does not send the partial text back.

### 12.4 Unchanged

The B1 validator, the medical history requirements and the retry limit of three attempts were unchanged by this fix. (The difficulty mismatch seen in attempt 2 led to Fix 2.2, which removed structural difficulty as a rejection reason; see section 5.)

---

## 13. Latency: thinking level and live progress

- **Thinking level.** The client sends `thinkingConfig.thinkingLevel`, read from `GEMINI_THINKING_LEVEL` (default `low`; allowed `minimal`, `low`, `medium`, `high`). Thinking tokens count against the output limit, so a lower level is faster and leaves more room for the JSON. `maxOutputTokens` stays at 65,536.
- **Check against the API.** A one-line ping returned `STOP` at both levels. `low` used 0 thinking tokens and `medium` used 212. The ping still took 33 to 54 seconds, so part of the latency is queueing on Google's side, not thinking.
- **Live progress.** `generatePatientCase` accepts `onAttempt`, which is called the moment each attempt finishes. The CLI uses it to print each attempt immediately, with input, thinking and output tokens, the latency and the finish reason. A totals line follows at the end.
- **Unchanged.** The model, the schema, validation, difficulty scoring, the retry policy and the architecture are unchanged.

---

## 14. Context caching: investigation (no explicit cache implemented)

**Prompt structure.** The system prompt (rules and FORMAT RULES, about 1,980 tokens) is byte-identical for every request. Every request-specific value, and all retry feedback, goes in the user message (about 170 tokens). Tests enforce this.

**Measured on the live API** with three calls whose output was capped at 16 tokens, so they cost almost nothing:

| Call | Input tokens | Cached tokens | Time |
| --- | --- | --- | --- |
| 1: GP, difficulty 9 | 2,149 | 0 | 17.3 s |
| 2: same request again | 2,149 | 0 | 10.3 s |
| 3: ER, difficulty 2 | 2,141 | 604 | 10.4 s |

- The response schema is **not** counted as input, so the cacheable prefix is the system prompt alone, about 2,000 tokens.
- The documented minimum for implicit and explicit caching on the newer Flash models is 4,096 tokens. Ours is about half of that.
- Implicit caching (automatic and free) hit only partially and inconsistently: 604 tokens on one call and none on an identical repeat.
- There was no measurable latency gain: 10.4 s with a partial hit against 10.3 s without. With output capped at 16 tokens, almost all of the time is spent waiting on the server, not processing input.

**Explicit caching.** The model supports `createCachedContent`. It is not worth implementing now:

- The prefix is below the minimum, so it would have to be padded with filler to qualify.
- Explicit caching bills storage per token per hour on top of discounted reads.
- Input is about 2,000 tokens per call, while latency is dominated by output generation and queueing.

No explicit cache was created.

**Reporting.** The client returns `cachedTokens` from `cachedContentTokenCount`. The CLI prints `cached N (hit)` or `cached 0` for each attempt, and a cached total at the end.

**When to revisit.** If a later B task sends a large, identical prefix of more than 4,096 tokens on many requests (for example a long transcript or a guideline document), measure again with this probe pattern before considering explicit caching.

---

## 15. Medical history completeness (Fix 3)

Every generated case must address each history area with at least one fact in `medical.facts`:

| Area | Fact categories that cover it |
| --- | --- |
| Chief complaint | `chief_complaint` |
| Symptom history | `onset`, `timing`, `severity`, `aggravating_factor`, `relieving_factor` |
| Associated symptoms or relevant negatives | `associated_symptom`, `symptom`, `review_of_systems` |
| Past medical or surgical history | `past_medical_history`, `surgical_history` |
| Current medication | `medication` |
| Allergies | `allergy` |
| Family history | `family_history` |
| Social history or lifestyle | `social_history`, `lifestyle` |

There must also be at least one relevant negative (`finding: "absent"`).

- **Explicit negative or unknown.** An area with nothing relevant is still covered: by an explicit negative ("no regular medication", `finding: "absent"`), or by `awareness: "unknown_to_patient"` when the speaker genuinely cannot know (for example an adopted patient's family history). The two are not interchangeable.
- **Facts, not background.** The prompt says medical details belong in facts, not in `personalBackground`, and that essential facts, red flags and learning objectives rest on the facts.
- **How it is enforced.** `completeness.ts` is a deterministic check on fact categories. There is no extra LLM call, no fixed number of facts, and no medical content in the code. A gap is reported as outcome `incomplete_history` and sent back with the missing areas named, as part of the normal bounded retry. The retry asks the model to add the missing facts and keep every existing fact, id and value. The B1 validator, the repair step, the difficulty changes and the retry limit are unchanged.
- **Inspecting it.** The report has a "History coverage" section that lists the facts covering each area, the explicit negatives and the unknowns. The CLI's offline check (`2` for saved cases then `c`, or `3` for any file) runs the completeness check on any case.

---

## 16. Provider: DeepSeek by default

B2 uses `createLlmFromEnv`, so the provider follows `LLM_PROVIDER` (default `deepseek`, model `deepseek-flash`, thinking `none`). Gemini still works with `LLM_PROVIDER=gemini`. DeepSeek has JSON mode but no schema enforcement, so the compact schema is appended to the system message. Everything after the model call is unchanged: repairs, the B1 validator, history completeness, preference checks and the retry limit. See `docs/llm-architecture.md`.

---

## 17. Surprise me

Surprise me is **generation with an empty preferences object**. It is not a separate pipeline: `generatePatientCase({}, { llm })`. The generator chooses department, difficulty, age, condition and personality in its single call. The requested-values record contains only `{ mode: "student" }`, so nothing the generator chose is presented as a user preference.

Anything the user does choose is binding as usual. For example, `{ department: "ER" }` fixes the department and leaves the rest to the generator.

When difficulty is not requested, the model's chosen level is kept (the B1 validator still requires 1–10). When it is requested, the requested value always wins.

**Variety.** With nothing requested, the model alone decides, so successive Surprise Me cases may favour common departments or mid-range difficulties. If more spread is needed later, add it as a frontend choice of preferences, not as a second pipeline.

CLI: `npm run generate:case`, then `5`.

## 18. Patient sex and caregiver demographics (voice/avatar compatibility)

Prompt version `b2-prompt-9`. No extra LLM calls; retries and targeted patches work as before.

- **Patient sex** is an optional preference in both modes (`female`, `male`, `intersex`). Given: binding, checked by `checkPreferences` (`/profile/sex`) and recorded in `metadata.generation.requested.sex`. Not given (including Surprise Me): the model chooses a medically appropriate sex.
- **Generated cases always state age and sex.** Age and sex were already required by the schema. A generated case (one with `metadata.generation`) may not use `unspecified` for the patient or the interviewee; the validator rejects it, and the model gets a normal validation retry.
- **Caregivers** (any non-self interviewee) need their own `age`, `sex` and `voice` (the same provider-neutral voice structure as a personality). Enforced by the B1 schema; the generation prompt and format rules say so.
- **Voice fits the speaker.** The heard voice's `ageImpression` must fit the speaker's age: every personality voice in a self-interview, the interviewee's voice in a caregiver interview. The ranges are wide on purpose (`VOICE_AGE_RANGES` in `validate.ts`); a mismatch is a normal validation retry with the path named.
- **Consistency of facts with age and sex** (e.g. no menstrual history for a male) is asked for in the prompt. It is not checked by code, because that would need clinical judgement.
- The CLI asks "Patient sex" after the age; the saved-cases list shows age, sex and the interviewee.
- The system prompt budget test was raised from 700 to 775 estimated tokens for these lines.
