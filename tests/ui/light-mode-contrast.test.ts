import { describe, test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";

const AUDITED_FILES = [
  "src/components/desktop/DesktopResultsView.tsx",
  "src/components/results/MobileResultsView.tsx",
  "src/components/patient/ConcludeConsultationModal.tsx",
  "src/components/ui/InteractionDock.tsx",
  "src/components/ui/TimerBadge.tsx",
  "src/components/dashboard/CaseCustomizerPanel.tsx",
  "src/components/share/SharePatientModal.tsx",
  "src/components/auth/AuthModal.tsx",
] as const;

const LOW_CONTRAST_TEXT_PATTERN =
  /(?:[a-z0-9-]+:)*text-(?:rose-200|rose-400|amber-400|red-400)\b/g;

describe("Light mode contrast & CSS variable hygiene", () => {
  for (const relativePath of AUDITED_FILES) {
    test(`${relativePath} has no unscoped low-contrast light-mode text classes or undefined var(--bg-surface)`, () => {
      const source = fs.readFileSync(path.resolve(relativePath), "utf8");

      const matches = source.match(LOW_CONTRAST_TEXT_PATTERN) ?? [];
      const unscoped = matches.filter((token) => !token.startsWith("dark:"));
      assert.deepEqual(
        unscoped,
        [],
        `Found unscoped low-contrast text classes in ${relativePath}: ${unscoped.join(", ")}`
      );

      const undefinedSurfaceVars = source.match(/var\(--bg-surface\)/g) ?? [];
      assert.deepEqual(
        undefinedSurfaceVars,
        [],
        `Found undefined var(--bg-surface) in ${relativePath}`
      );
    });
  }
});
