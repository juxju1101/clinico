import type { Metadata } from "next";
import { DesktopProfileView } from "@/components/desktop/DesktopProfileView";
import { ResponsiveView } from "@/components/layout/ResponsiveView";
import { MobileProfileView } from "@/components/profile/MobileProfileView";

export const metadata: Metadata = { title: "Profile" };

export default function ProfilePage() {
  return (
    <ResponsiveView
      mobile={<MobileProfileView />}
      desktop={<DesktopProfileView />}
    />
  );
}
