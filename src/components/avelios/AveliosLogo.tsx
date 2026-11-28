import React from "react";

export function AveliosLogo({ className = "" }: { className?: string }) {
  return (
    <div className={`inline-flex items-center gap-2.5 select-none ${className}`}>
      <span className="h-[5px] w-[5px] rounded-full bg-[#C2F038]" />
      <span className="text-[13px] font-semibold uppercase tracking-[0.16em] leading-none text-[#F3F5F7]">
        AVELIOS
      </span>
    </div>
  );
}
