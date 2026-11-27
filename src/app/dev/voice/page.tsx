import { SEED_CASES } from "@/db/seed";
import { VoiceSandboxClient } from "./VoiceSandboxClient";

export const dynamic = "force-dynamic";

export default function DevVoiceSandboxPage() {
  return <VoiceSandboxClient cases={SEED_CASES} />;
}
