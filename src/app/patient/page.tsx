import { Suspense } from "react";
import { PatientSessionBoundary } from "@/components/patient/PatientSessionBoundary";

export default function PatientPage() {
  return (
    <Suspense
      fallback={
        <div className="flex min-h-dvh w-full items-center justify-center bg-background text-xs text-muted">
          Loading patient consultation…
        </div>
      }
    >
      <PatientSessionBoundary />
    </Suspense>
  );
}
