import { Suspense, type ReactNode } from "react";
import { connection } from "next/server";

/**
 * Dev tools (voice sandbox, telemetry, avatar QA, session harness) are live
 * consoles that read the clock and browser state while rendering. Cache
 * Components forbids that in a prerendered shell, which failed the production
 * build, so every /dev page renders at request time instead.
 */
async function RequestTime({ children }: { children: ReactNode }) {
  await connection();
  return children;
}

export default function DevLayout({ children }: { children: ReactNode }) {
  return (
    <Suspense fallback={null}>
      <RequestTime>{children}</RequestTime>
    </Suspense>
  );
}
