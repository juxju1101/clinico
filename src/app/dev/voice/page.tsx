import { SEED_CASES } from "@/db/seed";
import { VoiceSandboxClient } from "./VoiceSandboxClient";

export default function DevVoiceSandboxPage() {
  return <VoiceSandboxClient cases={SEED_CASES} />;
}
