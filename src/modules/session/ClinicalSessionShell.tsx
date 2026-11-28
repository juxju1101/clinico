"use client";

import React from "react";
import type { ClinicalSessionSlots, UseClinicalSessionReturn } from "./types";

export interface ClinicalSessionShellProps extends ClinicalSessionSlots {
  session: UseClinicalSessionReturn;
  className?: string;
}

/**
 * Replaceable slot-based layout shell for clinical voice + avatar sessions.
 * Any external UI (Avelios KIS, custom dashboard, or dev harness) can supply
 * renderHeader / renderSidebar / renderStage / renderTranscript / renderFooter.
 */
export function ClinicalSessionShell({
  session,
  renderHeader,
  renderSidebar,
  renderStage,
  renderTranscript,
  renderFooter,
  className = "",
}: ClinicalSessionShellProps) {
  return (
    <div className={`flex h-full min-h-screen flex-col ${className}`}>
      {renderHeader ? (
        <header className="shrink-0">{renderHeader(session)}</header>
      ) : null}

      <main className="grid min-h-0 flex-1 grid-cols-1 lg:grid-cols-[340px_minmax(0,1fr)_380px]">
        {renderSidebar ? (
          <aside className="min-h-0 overflow-y-auto">{renderSidebar(session)}</aside>
        ) : null}

        <section className="relative min-h-[420px] min-w-0">
          {renderStage ? renderStage(session) : null}
        </section>

        {renderTranscript ? (
          <aside className="min-h-0 overflow-hidden">
            {renderTranscript(session)}
          </aside>
        ) : null}
      </main>

      {renderFooter ? (
        <footer className="shrink-0">{renderFooter(session)}</footer>
      ) : null}
    </div>
  );
}
