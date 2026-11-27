import { DashboardWindow } from "@/components/dashboard/DashboardWindow";
import { DesktopPlaceholder } from "@/components/desktop/DesktopPlaceholder";
import { ResponsiveView } from "@/components/layout/ResponsiveView";

export default function Home() {
  return (
    <ResponsiveView
      mobile={<DashboardWindow />}
      desktop={
        <DesktopPlaceholder
          sectionTitle="Dashboard"
          mobilePreview={<DashboardWindow />}
        />
      }
    />
  );
}
