import { cn } from "@/lib/utils";

export interface ClinicoLogoProps {
  variant?: "full" | "mark";
  markColor?: string;
  textColor?: string;
  className?: string;
}

const MARK_PATH =
  "M 46.73 11.81 A 6 6 0 0 1 38.7 20.72 A 14.5 14.5 0 1 0 38.7 42.28 A 6 6 0 0 1 46.73 51.19 A 26.5 26.5 0 0 1 19.07 56.07 Q 13.2 59.4 9.2 60.0 Q 7.1 60.2 7.4 58.0 Q 7.9 53.2 7.56 47.08 A 26.5 26.5 0 0 1 46.73 11.81 Z";

export function ClinicoLogo({
  variant = "full",
  markColor = "var(--accent-primary)",
  textColor = "var(--text-primary)",
  className,
}: ClinicoLogoProps) {
  if (variant === "mark") {
    return (
      <svg
        xmlns="http://www.w3.org/2000/svg"
        viewBox="0 0 64 64"
        fill="none"
        role="img"
        aria-label="Clinico"
        className={cn("shrink-0", className)}
      >
        <path d={MARK_PATH} fill={markColor} />
        <circle cx="55.5" cy="18" r="5.2" fill={markColor} />
      </svg>
    );
  }

  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      viewBox="0 0 250 64"
      fill="none"
      role="img"
      aria-label="Clinico"
      className={cn("shrink-0", className)}
    >
      <g fill={markColor}>
        <path d={MARK_PATH} />
        <circle cx="55.5" cy="18" r="5.2" />
      </g>
      <text
        x="70"
        y="50"
        fill={textColor}
        fontFamily="Inter, system-ui, -apple-system, sans-serif"
        fontSize="48"
        fontWeight="700"
        letterSpacing="-0.02em"
      >
        Clinico
      </text>
    </svg>
  );
}
