import { DashboardWindow } from "@/components/dashboard/DashboardWindow";
import { DesktopDashboard } from "@/components/desktop/DesktopDashboard";
import { ResponsiveView } from "@/components/layout/ResponsiveView";

export default function Home() {
  return (
    <ResponsiveView
      mobile={<DashboardWindow />}
      desktop={<DesktopDashboard />}
    />
  );
}
