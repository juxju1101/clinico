import { SEED_CASES } from "@/db/seed";
import { VoiceDevInspector } from "@/components/patient/VoiceDevInspector";
import { VoiceSandboxClient } from "./VoiceSandboxClient";

export default function DevVoiceSandboxPage() {
  return (
    <>
      <VoiceSandboxClient cases={SEED_CASES} />
      <VoiceDevInspector forceVisible className="fixed bottom-3 left-3 z-50" />
    </>
  );
}
