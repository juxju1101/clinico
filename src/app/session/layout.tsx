import { Suspense, type ReactNode } from "react";
import { InterviewScreen } from "./InterviewScreen";

export default function SessionLayout({ children }: { children: ReactNode }) {
  return (
    <>
      <Suspense fallback={<p className="p-5 text-sm">Loading patient interview…</p>}>
        <InterviewScreen />
      </Suspense>
      {children}
    </>
  );
}
