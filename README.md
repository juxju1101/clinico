<p align="center">
  <img src="assets/banner-dark.png" alt="Clinico" width="100%" />
</p>

**Clinico** is a real-time clinical training environment where a voice-driven patient is generated, animated, and interviewed live. Every answer feeds a fog-of-war telemetry layer that scores the anamnesis across six clinical domains and simulates the diagnostic reasoning in real time.

## Quickstart

```bash
npm install
cp .env.example .env   # add your provider keys
npm run dev
```

Open [http://localhost:3000](http://localhost:3000).

## Stack

- **Next.js 16** + React 19, Tailwind CSS 4
- **Gemini Live** real-time voice, DeepSeek for patient generation
- **Three.js** 3D avatar stage, Neon Postgres via Drizzle
