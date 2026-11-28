import { DesktopProfileView } from "@/components/desktop/DesktopProfileView";
import { ResponsiveView } from "@/components/layout/ResponsiveView";
import { MobileProfileView } from "@/components/profile/MobileProfileView";

export default function ProfilePage() {
  return (
    <ResponsiveView
      mobile={<MobileProfileView />}
      desktop={<DesktopProfileView />}
    />
  );
}
