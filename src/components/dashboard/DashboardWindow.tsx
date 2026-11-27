"use client";

import { useState } from "react";
import Link from "next/link";
import { ChevronRight } from "lucide-react";
import { cn } from "@/lib/utils";
import {
  DIFFICULTY_TIERS,
  PRACTITIONER_ROLES,
  getDifficultySummary,
  type PractitionerRole,
} from "@/lib/clinical-presets";
import {
  DepartmentCard,
  DifficultySlider,
  MobileFrame,
  MobileFrameHeader,
  Panel,
  buttonVariants,
} from "@/components/ui";

export function DashboardWindow() {
  const [selectedRole, setSelectedRole] = useState<PractitionerRole | null>(
    null
  );
  const [difficulty, setDifficulty] = useState<number>(5);

  const SelectedIcon = selectedRole?.icon;

  return (
    <MobileFrame label="Practitioner selection dashboard">
      <MobileFrameHeader
        brand="Avelios"
        backLabel="Back"
        onBack={selectedRole ? () => setSelectedRole(null) : undefined}
        right={
          <span className="font-mono text-[11px] text-muted">
            {selectedRole ? "Step 2 / 2" : "Step 1 / 2"}
          </span>
        }
      />

      {/* Step 1: Practitioner Role Selection */}
      {!selectedRole && (
        <div className="flex flex-1 flex-col overflow-hidden px-5 py-5">
          <div className="mb-5">
            <h1 className="text-xl font-semibold tracking-tight text-foreground">
              Select Role
            </h1>
            <p className="mt-1 text-xs leading-relaxed text-muted">
              Choose the medical specialty you want to practice today.
            </p>
          </div>

          <ul className="flex-1 space-y-2.5 overflow-y-auto pr-0.5">
            {PRACTITIONER_ROLES.map((role) => {
              const Icon = role.icon;
              return (
                <li key={role.id}>
                  <DepartmentCard
                    name={role.name}
                    description={role.subtitle}
                    icon={<Icon className="h-4 w-4" />}
                    trailing={
                      <ChevronRight className="h-4 w-4 text-muted transition-transform group-hover:translate-x-0.5 group-hover:text-primary" />
                    }
                    onSelect={() => setSelectedRole(role)}
                  />
                </li>
              );
            })}
          </ul>
        </div>
      )}

      {/* Step 2: Difficulty Selection */}
      {selectedRole && (
        <div className="flex flex-1 flex-col justify-between px-5 py-5">
          <div className="space-y-5">
            <Panel className="flex items-center gap-3.5 p-4">
              {SelectedIcon && (
                <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-lg border border-primary/40 bg-primary/10 text-primary dark:bg-background/70">
                  <SelectedIcon className="h-5 w-5" />
                </div>
              )}
              <div className="min-w-0">
                <span className="font-mono text-[10px] uppercase tracking-wider text-secondary">
                  Selected Role
                </span>
                <h1 className="truncate text-base font-semibold text-foreground">
                  {selectedRole.name}
                </h1>
                <p className="truncate text-xs text-muted">
                  {selectedRole.subtitle}
                </p>
              </div>
            </Panel>

            <div className="space-y-3">
              <span className="text-sm font-medium text-foreground">
                Difficulty Level
              </span>

              <div className="grid grid-cols-3 gap-2">
                {DIFFICULTY_TIERS.map((tier) => {
                  const isActive =
                    (tier.id === "easy" && difficulty <= 3) ||
                    (tier.id === "medium" &&
                      difficulty >= 4 &&
                      difficulty <= 7) ||
                    (tier.id === "hard" && difficulty >= 8);
                  return (
                    <button
                      key={tier.id}
                      type="button"
                      onClick={() => setDifficulty(tier.level)}
                      className={cn(
                        "rounded-xl border px-2.5 py-2.5 text-center transition-colors",
                        isActive
                          ? "border-primary bg-surface-elevated text-foreground shadow-subtle"
                          : "border-border bg-surface text-muted hover:border-border-strong hover:text-foreground"
                      )}
                    >
                      <div className="text-xs font-medium">{tier.label}</div>
                      <div className="mt-0.5 font-mono text-[11px] text-secondary">
                        Lv. {tier.level}
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>

            <DifficultySlider
              label="Fine-tune intensity"
              value={difficulty}
              onChange={setDifficulty}
              helperText={getDifficultySummary(difficulty)}
            />
          </div>

          <div className="pt-4">
            <Link
              href={`/patient?role=${encodeURIComponent(selectedRole.id)}&difficulty=${difficulty}`}
              className={buttonVariants({
                variant: "primary",
                size: "lg",
                className: "w-full",
              })}
            >
              Start Consultation
            </Link>
          </div>
        </div>
      )}
    </MobileFrame>
  );
}
