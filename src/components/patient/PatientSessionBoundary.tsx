"use client";

import { useRouter, useSearchParams } from "next/navigation";
import { DesktopPatientSessionView } from "@/components/desktop/DesktopPatientSessionView";
import { ResponsiveView } from "@/components/layout/ResponsiveView";
import { PatientSessionView } from "@/components/patient/PatientSessionView";

export function PatientSessionBoundary() {
  const { bfcacheId } = useRouter();
  const searchParams = useSearchParams();
  const instanceKey = `${bfcacheId}:${searchParams.toString()}`;

  return (
    <ResponsiveView
      key={instanceKey}
      mobile={<PatientSessionView />}
      desktop={<DesktopPatientSessionView />}
    />
  );
}
