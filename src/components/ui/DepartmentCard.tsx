"use client";

import type { ReactNode } from "react";
import { cn } from "@/lib/utils";

export interface DepartmentCardProps {
  name: string;
  description?: string;
  caseCount?: number;
  icon?: ReactNode;
  selected?: boolean;
  onSelect?: () => void;
  className?: string;
}

export function DepartmentCard({
  name,
  description,
  caseCount,
  icon,
  selected = false,
  onSelect,
  className,
}: DepartmentCardProps) {
  return (
    <button
      type="button"
      onClick={onSelect}
      className={cn(
        "flex w-full flex-col items-start gap-2 rounded-xl border p-4 text-left transition-colors",
        selected
          ? "border-sky-500 bg-sky-950/30 text-slate-100"
          : "border-slate-800 bg-slate-900/60 text-slate-300 hover:border-slate-700 hover:bg-slate-900",
        className
      )}
    >
      <div className="flex w-full items-center justify-between">
        <div className="flex items-center gap-2 font-semibold text-slate-100">
          {icon}
          <span>{name}</span>
        </div>
        {typeof caseCount === "number" && (
          <span className="rounded-full bg-slate-800 px-2.5 py-0.5 text-xs text-slate-300">
            {caseCount} {caseCount === 1 ? "case" : "cases"}
          </span>
        )}
      </div>
      {description && (
        <p className="text-xs leading-relaxed text-slate-400">{description}</p>
      )}
    </button>
  );
}
