import React from "react";

export type ClinicalBadgeTone =
  | "neutral"
  | "blue"
  | "mint"
  | "warning"
  | "danger";

const TONE_STYLES: Record<ClinicalBadgeTone, React.CSSProperties> = {
  neutral: {
    backgroundColor: "var(--av-surface-subtle)",
    borderColor: "var(--av-border)",
    color: "var(--av-text-muted)",
  },
  blue: {
    backgroundColor: "var(--av-blue-soft)",
    borderColor: "var(--av-blue-border)",
    color: "var(--av-blue)",
  },
  mint: {
    backgroundColor: "var(--av-mint-soft)",
    borderColor: "var(--av-mint-border)",
    color: "var(--av-mint)",
  },
  warning: {
    backgroundColor: "var(--av-warning-soft)",
    borderColor: "var(--av-warning-border)",
    color: "var(--av-warning)",
  },
  danger: {
    backgroundColor: "var(--av-danger-soft)",
    borderColor: "var(--av-danger-border)",
    color: "var(--av-danger)",
  },
};

export function ClinicalBadge({
  children,
  tone = "neutral",
  className = "",
}: {
  children: React.ReactNode;
  tone?: ClinicalBadgeTone;
  className?: string;
}) {
  return (
    <span
      style={TONE_STYLES[tone]}
      className={`inline-flex items-center gap-1 rounded-[2px] border px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-wider leading-tight whitespace-nowrap ${className}`}
    >
      {children}
    </span>
  );
}

export function SectionMicroLabel({
  children,
  className = "",
}: {
  children: React.ReactNode;
  className?: string;
}) {
  return (
    <div
      style={{ color: "var(--av-label)" }}
      className={`text-[11px] font-semibold uppercase tracking-wider leading-none ${className}`}
    >
      {children}
    </div>
  );
}

export function ClinicalSelect({
  id,
  value,
  onChange,
  disabled,
  ariaLabel,
  className = "",
  children,
}: {
  id?: string;
  value: string;
  onChange: (value: string) => void;
  disabled?: boolean;
  ariaLabel?: string;
  className?: string;
  children: React.ReactNode;
}) {
  return (
    <select
      id={id}
      aria-label={ariaLabel}
      value={value}
      disabled={disabled}
      onChange={(e) => onChange(e.target.value)}
      style={{
        backgroundColor: "var(--av-surface-subtle)",
        borderColor: "var(--av-border)",
        color: "var(--av-text)",
      }}
      className={`h-8 rounded-[2px] border px-2.5 text-xs font-medium outline-none transition-colors focus:border-[#C2F038] disabled:opacity-50 cursor-pointer ${className}`}
    >
      {children}
    </select>
  );
}

export interface SegmentedOption<T extends string> {
  value: T;
  label: string;
}

export function SegmentedControl<T extends string>({
  options,
  value,
  onChange,
  size = "sm",
  className = "",
}: {
  options: readonly SegmentedOption<T>[];
  value: T;
  onChange: (next: T) => void;
  size?: "xs" | "sm";
  className?: string;
}) {
  return (
    <div
      style={{ backgroundColor: "var(--av-surface-subtle)" }}
      className={`inline-flex items-center rounded-[2px] border border-white/[0.08] p-0.5 ${className}`}
    >
      {options.map((opt) => {
        const active = opt.value === value;
        return (
          <button
            key={opt.value}
            type="button"
            onClick={() => onChange(opt.value)}
            style={
              active
                ? {
                    backgroundColor: "var(--av-surface)",
                    color: "var(--av-text)",
                    border: "1px solid var(--av-border)",
                  }
                : {
                    backgroundColor: "transparent",
                    color: "var(--av-text-muted)",
                    border: "1px solid transparent",
                  }
            }
            className={`rounded-[2px] font-medium transition-all cursor-pointer whitespace-nowrap ${
              size === "xs"
                ? "px-2.5 py-1 text-[11px] leading-tight"
                : "px-3 py-1 text-xs leading-tight"
            }`}
          >
            {opt.label}
          </button>
        );
      })}
    </div>
  );
}
