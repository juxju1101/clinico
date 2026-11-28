import { Suspense } from "react";
import { DesktopResultsView } from "@/components/desktop/DesktopResultsView";
import { ResponsiveView } from "@/components/layout/ResponsiveView";
import { MobileResultsView } from "@/components/results/MobileResultsView";

export default function ResultsPage() {
  return (
    <Suspense
      fallback={
        <div className="flex min-h-dvh w-full items-center justify-center bg-background text-xs text-muted">
          Loading consultation results…
        </div>
      }
    >
      <ResponsiveView
        mobile={<MobileResultsView />}
        desktop={<DesktopResultsView />}
      />
    </Suspense>
  );
}
