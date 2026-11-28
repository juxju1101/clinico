import { DesktopConfigureView } from "@/components/configure/DesktopConfigureView";
import { MobileConfigureView } from "@/components/configure/MobileConfigureView";
import { ResponsiveView } from "@/components/layout/ResponsiveView";

export default function ConfigurePage() {
  return (
    <ResponsiveView
      mobile={<MobileConfigureView />}
      desktop={<DesktopConfigureView />}
    />
  );
}
