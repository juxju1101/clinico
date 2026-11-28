import React from "react";

export function AveliosLogo({ className = "" }: { className?: string }) {
  return (
    <div className={`inline-flex items-center gap-2 select-none ${className}`}>
      <svg
        width="22"
        height="22"
        viewBox="0 0 24 24"
        fill="none"
        aria-hidden="true"
        className="shrink-0"
      >
        <path
          d="M12 2.5L21 20.5H16.6L14.8 16.7H9.2L7.4 20.5H3L12 2.5ZM12 9.4L10.35 13.1H13.65L12 9.4Z"
          fill="var(--av-text)"
        />
        <rect x="10.25" y="14.5" width="3.5" height="2.2" fill="var(--av-mint)" />
      </svg>
      <span
        className="text-[15px] font-bold tracking-[-0.03em] leading-none"
        style={{ color: "var(--av-text)", fontFamily: "var(--font-heading)" }}
      >
        AVELIOS
      </span>
    </div>
  );
}
