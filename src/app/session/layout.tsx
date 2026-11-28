import type { ReactNode } from "react";
import { InterviewScreen } from "./InterviewScreen";

export default function SessionLayout({ children }: { children: ReactNode }) {
  return (
    <>
      <InterviewScreen />
      {children}
    </>
  );
}
