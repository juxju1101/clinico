# Avelios Virtual Patient — Documentation Index

Fast lookup for pitch prep, architecture diagrams, frontend/patient-engine integration contracts, and voice/avatar operations.

## Pitch & Architecture (Start Here)
- [PITCH_TECH_BRIEF.md](./PITCH_TECH_BRIEF.md) — 1-page architecture summary, latency budget (<700ms target), & live demo checklist
- Architecture Overview: [Dark SVG](./assets/architecture-overview.svg) · [Light SVG](./assets/architecture-overview-light.svg)
- Realtime Audio Pipeline: [Dark SVG](./assets/realtime-audio-pipeline.svg) · [Light SVG](./assets/realtime-audio-pipeline-light.svg)

## Integration Contracts (Frontend & Patient Engine Teams)
- [INTEGRATION_CONTRACT.md](./INTEGRATION_CONTRACT.md) — `ClinicalPatientPayload` (with `speakerMeta`), `useClinicalSession`, `ClinicalAvatarStage`, `ClinicalSessionShell`, & `POST /api/voice/coach-hint`
- [AVATAR_INTEGRATION.md](./AVATAR_INTEGRATION.md) — SSR-safe `AvatarStage`, `useAvatarController`, 60fps `audioBandsRef` lip-sync, idle profiles, & `/dev/avatar-qa`

## Voice Pipeline Operations & Reliability
- [PROVIDER_FAILOVER.md](./PROVIDER_FAILOVER.md) — Gemini Live ↔ OpenAI Realtime parity & automatic `FailoverVoiceController` verification (`scripts/test-provider-failover.ts`)
- [NOISE_TUNING.md](./NOISE_TUNING.md) — 3s hackathon venue noise calibration, `AcousticEchoGuard`, & `/dev/voice/audio-calibrator`
- [VOICE_BENCHMARK.md](./VOICE_BENCHMARK.md) — `VoiceTelemetryCollector` schema, stress runner (`scripts/voice-pipeline-stress.ts`), & `/dev/voice/telemetry`

## Patient Engine Docs (on `origin/patient-engine`)
> Once `origin/patient-engine` is merged, these documents live alongside this index in `docs/`:
- `docs/session-payload.md` — `toSessionPayload()`, emotion mapping, & `speakerMeta` caregiver contract
- `docs/voice-avatar.md` — Voice catalog pairing (`Kore↔alloy`, etc.) & avatar asset matrix
- `docs/patient-case-schema.md` — `PatientCaseV1` JSON schema & validation rules
- `docs/patient-generation.md` — Dynamic case generation pipeline & CLI
- `docs/llm-architecture.md` — DeepSeek / Gemini text LLM provider layer

## Audit & Integration History
- [MERGE_AUDIT_AND_PLAN.md](./MERGE_AUDIT_AND_PLAN.md) — Pre-merge branch audit, conflict matrix, and `feat/voice-avatar-v2` integration plan
