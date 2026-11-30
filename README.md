<p align="center">
  <img src="assets/banner-dark.png" alt="Clinico" width="100%" />
</p>

Clinico is a voice-first clinical interview trainer for medical students and clinicians. You interview a live 3D patient in real time, uncover hidden history facts as you ask the right questions, submit a working diagnosis and disposition plan, and receive structured feedback on your consultation.

Built for hackaTUM 2026 at TU Munich.

## What Problem It Solves

Learning to take a patient history (anamnesis) usually depends on scheduled actor sessions or live ward encounters. Standardized patient actors are expensive to organize, hard to scale, and rarely available when a student wants to practice a specific presentation or difficult conversation. Static text quizzes do not train pacing, tone, or the ability to handle an anxious, downplaying, or angry patient.

Clinico turns clinical interviewing into an on-demand simulation:

- **Speak or type naturally:** You talk to a 3D animated patient over live audio (with push-to-talk or open mic) or switch to text chat at any point.
- **Information stays hidden until you ask:** A patient chart shows on-file EHR data (vitals, chief complaint, prior history, medications, allergies), while the rest of the clinical picture sits behind a fog-of-war layer. Facts unlock only when your questions actually surface them.
- **Controlled disclosure and emotion:** Patients do not volunteer their diagnosis. They respond in plain, lay language according to disclosure rules (`volunteer`, `when_asked`, `when_pressed`, `explicit_only`) and shift across five emotional states depending on how you conduct the interview.
- **Actionable debrief:** When you conclude the visit, you enter your working diagnosis, disposition plan, and notes. Clinico evaluates the transcript across history taking, red-flag screening, clinical reasoning, communication, and emotional intelligence, and flags premature closure when key facts were missed.

## Core Features

- **Prebuilt and generated cases:** Ships with 7 prebuilt clinical cases in `cases/prebuilt/` covering ER, GP, pediatrics/caregiver interviews, psychiatry, and conflict scenarios (such as an angry waiting-room patient or severe flank pain). You can also generate custom cases on demand from `/configure` or launch a random case with "Surprise Me" from `/`.
- **Live consultation (`/patient`):** Full-screen 3D avatar with real-time lip-sync, ambient noise calibration, acoustic echo suppression, and a turn watchdog that nudges or falls back to streaming text chat if voice stalls.
- **Socratic coach hints:** Request a hint mid-consultation (`/api/voice/coach-hint`) to get a gentle nudge toward unrevealed red-flag or critical history categories without giving away the answer.
- **Patient chart and fog-of-war findings:** On-file EHR records (including ICD-10 badges) sit beside an interrogation findings panel that tracks discovered facts as `/api/engine/extract-facts` processes each exchange.
- **Evaluation and results (`/results`):** Scores the completed interview from 0 to 100 across four core clinical domains plus emotional intelligence and wrap-up quality, then reveals missed facts alongside the full transcript.
- **Guest mode, accounts, and sharing:** Practice immediately as a guest (sessions persist in browser storage), or create a username/password account to sync sessions to PostgreSQL and review past runs in `/profile`. Any configured or completed case can be shared via `/share/[token]` so another user can run a fresh consultation on the same patient.

## Tech Stack and Approach

- **Frontend:** Next.js 16 (`16.4.6`), React 19, Tailwind CSS 4.
- **3D Avatar:** Three.js (`0.186.1`) and `@met4citizen/talkinghead` rendering GLB avatars with dynamic age/appearance variants, idle motion, mood crossfades, and 3-band spectral plus phoneme-cue lip-sync.
- **Real-Time Voice:** `@google/genai` (Gemini Live, default `gemini-3.8-live`) and `@openai/agents` (OpenAI Realtime over WebRTC, `gpt-realtime-2.1`) behind a failover controller (`FailoverVoiceController`) that preserves up to 20 turns of conversation history if a provider drops.
- **Case Generation and Evaluation:** Gemini models (`gemini-3.8-flash` and `gemini-3.5-flash-lite`), validated with AJV JSON schemas and Zod.
- **Database:** PostgreSQL (Neon serverless driver) with Drizzle ORM (`src/db/schema.ts`).

The core design principle is keeping ground truth separate from what the patient model sees. The conversation prompt builder (`src/modules/patient-agent/conversation-prompt.ts`) compiles each case into a first-person prompt using only lay phrasing, stripping out the ground-truth diagnosis, clinical assessment, and red-flag labels so the patient cannot accidentally leak them.

## Architecture

Clinico is organized into focused modules under `src/`:

- **App Router pages (`src/app/`):**
  - `/` - Dashboard and quick-launch ("Surprise Me").
  - `/configure` - Case library, role selection, and custom patient generator.
  - `/patient` - Live voice/text consultation room with 3D avatar, patient chart, and coach hints.
  - `/results` - Post-consultation scoring, wrap-up review, missed-fact reveal, and transcript.
  - `/profile` - Authenticated session history archive.
  - `/share/[token]` - Clean entry point for shared patient cases.
- **Voice engine (`src/modules/voice/`):** Manages microphone capture (16 kHz Int16 PCM), playback (24 kHz PCM), ambient noise calibration, echo guard, provider failover (`geminiAdapter.ts`, `openaiAdapter.ts`), ASR transcript filtering (`transcriptFilter.ts`), and output sanitization (`outputSanitizer.ts`).
- **Patient generation (`src/modules/patient-generation/`):** Generates structured `PatientCaseV1` JSON payloads with up to 3 attempts, repairing nulls/unknown keys, checking history completeness across 8 areas, and issuing targeted patch repairs when needed.
- **Fact discovery and evaluation (`src/lib/fact-discovery.ts`, `src/lib/session-evaluation.ts`):** Pairs clinician questions with patient replies to unlock discovered facts in real time. At wrap-up, a 3-tier evaluation cascade (`gemini-3.5-flash-lite`, `gemini-3.8-flash`, and a deterministic heuristic fallback) scores the session with anti-hallucination guards.
- **Persistence (`src/db/schema.ts`):** Six PostgreSQL tables (`cases`, `sessions`, `users`, `auth_sessions`, `consultation_sessions`, `shared_patients`) accessed through Next.js API routes under `src/app/api/`.

## How to Run It Yourself

### Prerequisites

- Node.js 20+ and npm
- A PostgreSQL database (such as Neon)
- API keys for at least one voice/LLM provider (`GEMINI_API_KEY` and/or `OPENAI_API_KEY`)

### Setup

1. Install dependencies:

```bash
npm install
```

2. Create your environment file from the template and fill in your database URL and provider keys:

```bash
cp .env.example .env
```

Key environment variables in `.env.example`:

- `DATABASE_URL` - PostgreSQL connection string.
- `VOICE_PROVIDER` - Voice backend selection (`auto`, `gemini`, or `openai`).
- `GEMINI_API_KEY` - Required for Gemini Live voice, patient case generation (`gemini-3.8-flash`), fact extraction, coach hints, and session evaluation (`gemini-3.5-flash-lite` / `gemini-3.8-flash`).
- `OPENAI_API_KEY` - Required for OpenAI Realtime voice fallback and text chat/extraction fallback.
- `GEMINI_MODEL` - Optional override for the default Gemini text model (`gemini-3.8-flash`).
- `NEXT_PUBLIC_APP_URL` - Public base URL used for share links (defaults to `http://localhost:3000`).

3. Push the Drizzle schema to your PostgreSQL database:

```bash
npm run db:push
```

4. Start the development server:

```bash
npm run dev
```

Open `http://localhost:3000` in your browser.

### Useful Scripts

- `npm run dev` - Start the local Next.js dev server.
- `npm run build` / `npm run start` - Build and run the production bundle.
- `npm run test` - Run the test suite.
- `npm run lint` - Run ESLint.
- `npm run db:generate` / `npm run db:push` - Generate Drizzle migrations or push schema changes directly.
- `npm run validate:case` / `npm run generate:case` - Validate or generate patient case JSON files from the CLI.

## Circumstances Building It

Clinico was built during hackaTUM 2026 at TU Munich under hackathon time constraints. The priority was getting an end-to-end voice consultation working reliably in the browser: real-time audio with echo protection, a 3D avatar that reacts to speech and emotion, strict separation between medical ground truth and patient prompts, and an evaluation pipeline that degrades gracefully when a model times out or returns malformed output.

## Outlook

Next steps for Clinico include:

- Expanding the prebuilt case library across more specialties, languages, and multi-visit follow-ups.
- Adding physical examination and diagnostic order simulation (labs, imaging, ECGs) that update the patient chart during the encounter.
- Supporting structured OSCE rubrics and instructor dashboards so medical faculties can assign custom cohorts and track student progress over time.
- Refining avatar expressiveness and voice latency as multimodal realtime models mature.
