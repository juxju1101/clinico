import type { Metadata } from "next";
import { SharedPatientLanding } from "@/components/share/SharedPatientLanding";
import { isValidSharedToken } from "@/lib/shared-patients";
import { getSharedPatientPreview } from "@/lib/shared-patients-server";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Shared Patient",
};

export default async function SharedPatientPage({
  params,
}: {
  params: Promise<{ token: string }>;
}) {
  const { token } = await params;
  const preview = isValidSharedToken(token)
    ? await getSharedPatientPreview(token).catch(() => null)
    : null;

  return <SharedPatientLanding preview={preview} />;
}
