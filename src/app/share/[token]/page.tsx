import { Suspense } from "react";
import type { Metadata } from "next";
import { connection } from "next/server";
import { SharedPatientLanding } from "@/components/share/SharedPatientLanding";
import { isValidSharedToken } from "@/lib/shared-patients";
import { getSharedPatientPreview } from "@/lib/shared-patients-server";

export const instant = false;

export const metadata: Metadata = {
  title: "Shared Patient",
};

async function SharedPatientContent({
  params,
}: {
  params: Promise<{ token: string }>;
}) {
  await connection();
  const { token } = await params;
  const preview = isValidSharedToken(token)
    ? await getSharedPatientPreview(token).catch(() => null)
    : null;

  return <SharedPatientLanding preview={preview} />;
}

export default function SharedPatientPage({
  params,
}: {
  params: Promise<{ token: string }>;
}) {
  return (
    <Suspense
      fallback={
        <div className="flex min-h-dvh w-full items-center justify-center bg-[var(--bg-canvas)] font-mono text-xs text-[var(--text-muted)]">
          Loading shared patient…
        </div>
      }
    >
      <SharedPatientContent params={params} />
    </Suspense>
  );
}
