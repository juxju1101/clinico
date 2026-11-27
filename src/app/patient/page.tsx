import { Suspense } from "react";
import { PatientSessionView } from "@/components/patient/PatientSessionView";

export default function PatientPage() {
  return (
    <Suspense
      fallback={
        <div className="flex min-h-dvh w-full items-center justify-center bg-background text-xs text-muted">
          Loading patient consultation…
        </div>
      }
    >
      <PatientSessionView />
    </Suspense>
  );
}
