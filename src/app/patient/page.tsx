import { Suspense } from "react";
import { DesktopPlaceholder } from "@/components/desktop/DesktopPlaceholder";
import { ResponsiveView } from "@/components/layout/ResponsiveView";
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
      <ResponsiveView
        mobile={<PatientSessionView />}
        desktop={
          <DesktopPlaceholder
            sectionTitle="Patient Consultation"
            mobilePreview={<PatientSessionView />}
          />
        }
      />
    </Suspense>
  );
}
