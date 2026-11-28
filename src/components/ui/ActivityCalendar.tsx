"use client";

import { useMemo, useState } from "react";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { cn } from "@/lib/utils";
import type { StoredChatSession } from "@/lib/chat-sessions";
import { resolveSessionMetrics } from "@/lib/profile-stats";

export interface ActivityCalendarProps {
  sessions: StoredChatSession[];
  referenceIsoDate: string;
  compact?: boolean;
  className?: string;
}

interface CalendarDayEvent {
  session: StoredChatSession;
  kind: "started" | "completed";
}

const WEEKDAY_HEADERS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];
const MONTH_NAMES = [
  "January",
  "February",
  "March",
  "April",
  "May",
  "June",
  "July",
  "August",
  "September",
  "October",
  "November",
  "December",
];

function formatIso(year: number, monthIndex: number, day: number): string {
  return new Date(Date.UTC(year, monthIndex, day)).toISOString().slice(0, 10);
}

export function ActivityCalendar({
  sessions,
  referenceIsoDate,
  compact = false,
  className,
}: ActivityCalendarProps) {
  const [refYear, refMonth] = useMemo(() => {
    const [y, m] = referenceIsoDate.split("-").map(Number);
    return [y, m - 1] as const;
  }, [referenceIsoDate]);

  const [monthOffset, setMonthOffset] = useState(0);
  const [selectedIsoDate, setSelectedIsoDate] = useState<string | null>(null);

  const activeIsoDate = selectedIsoDate ?? referenceIsoDate;

  const { viewYear, viewMonth, daysInMonth, leadingEmptyDays } = useMemo(() => {
    const dt = new Date(Date.UTC(refYear, refMonth + monthOffset, 1));
    const y = dt.getUTCFullYear();
    const m = dt.getUTCMonth();
    const totalDays = new Date(Date.UTC(y, m + 1, 0)).getUTCDate();
    const firstWeekday = (dt.getUTCDay() + 6) % 7;
    return {
      viewYear: y,
      viewMonth: m,
      daysInMonth: totalDays,
      leadingEmptyDays: firstWeekday,
    };
  }, [refYear, refMonth, monthOffset]);

  const eventsByDate = useMemo(() => {
    const map = new Map<string, CalendarDayEvent[]>();

    const pushEvent = (dateStr: string | undefined, evt: CalendarDayEvent) => {
      if (!dateStr) return;
      const list = map.get(dateStr) ?? [];
      list.push(evt);
      map.set(dateStr, list);
    };

    for (const session of sessions) {
      const startDate = session.startedAt ?? session.completedAt;
      if (startDate) {
        pushEvent(startDate, { session, kind: "started" });
      }
      if (session.status === "completed" && session.completedAt) {
        pushEvent(session.completedAt, { session, kind: "completed" });
      }
    }

    return map;
  }, [sessions]);

  const selectedEvents = useMemo(
    () => eventsByDate.get(activeIsoDate) ?? [],
    [eventsByDate, activeIsoDate]
  );

  return (
    <section
      aria-label="Session calendar"
      className={cn(
        "space-y-5 border-t border-[var(--border-hairline)]",
        compact ? "pt-6" : "pt-8",
        className
      )}
    >
      {/* Header + Month Navigation */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <span className="font-mono text-xs uppercase tracking-[0.12em] text-[var(--text-muted)]">
            Cadence Archive
          </span>
          <h2
            className={cn(
              "mt-0.5 font-normal text-[var(--text-primary)]",
              compact ? "text-[13px]" : "text-sm"
            )}
          >
            Session calendar
          </h2>
        </div>

        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => setMonthOffset((o) => o - 1)}
            aria-label="Previous month"
            className="inline-flex h-7 w-7 items-center justify-center rounded-full border border-[var(--border-input)] bg-transparent text-[var(--text-secondary)] transition-colors hover:border-[var(--border-bracket)] hover:text-[var(--text-primary)]"
          >
            <ChevronLeft className="h-3.5 w-3.5" />
          </button>
          <span className="min-w-[124px] text-center font-mono text-xs font-normal text-[var(--text-primary)]">
            {MONTH_NAMES[viewMonth]} {viewYear}
          </span>
          <button
            type="button"
            onClick={() => setMonthOffset((o) => o + 1)}
            aria-label="Next month"
            className="inline-flex h-7 w-7 items-center justify-center rounded-full border border-[var(--border-input)] bg-transparent text-[var(--text-secondary)] transition-colors hover:border-[var(--border-bracket)] hover:text-[var(--text-primary)]"
          >
            <ChevronRight className="h-3.5 w-3.5" />
          </button>
        </div>
      </div>

      {/* Legend */}
      <div className="flex items-center gap-4 font-mono text-xs uppercase tracking-[0.1em] text-[var(--text-muted)]">
        <span className="inline-flex items-center gap-1.5">
          <span className="h-[5px] w-[5px] rounded-full bg-[var(--accent-secondary)]" />
          Started
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="h-[5px] w-[5px] rounded-full bg-[var(--accent-primary)]" />
          Completed
        </span>
      </div>

      {/* Weekday Grid */}
      <div className="grid grid-cols-7 gap-1">
        {WEEKDAY_HEADERS.map((wd) => (
          <div
            key={wd}
            className="pb-1 text-center font-mono text-xs uppercase tracking-wider text-[var(--text-muted)]"
          >
            {wd}
          </div>
        ))}

        {Array.from({ length: leadingEmptyDays }).map((_, i) => (
          <div key={`empty-${i}`} aria-hidden="true" />
        ))}

        {Array.from({ length: daysInMonth }, (_, i) => i + 1).map((day) => {
          const iso = formatIso(viewYear, viewMonth, day);
          const dayEvents = eventsByDate.get(iso) ?? [];
          const hasStarted = dayEvents.some((e) => e.kind === "started");
          const hasCompleted = dayEvents.some((e) => e.kind === "completed");
          const isSelected = activeIsoDate === iso;
          const isToday = referenceIsoDate === iso;

          return (
            <button
              key={iso}
              type="button"
              onClick={() => setSelectedIsoDate(iso)}
              aria-label={`Select ${iso}`}
              className={cn(
                "flex flex-col items-center justify-center gap-1 rounded-none border text-xs transition-colors",
                compact ? "h-9" : "h-10",
                isSelected
                  ? "border-[var(--accent-secondary)] bg-[var(--bg-surface-elevated)] font-medium text-[var(--text-primary)]"
                  : isToday
                    ? "border-[var(--border-bracket)] bg-transparent text-[var(--text-primary)]"
                    : "border-[var(--border-hairline)] bg-transparent text-[var(--text-muted)] hover:border-[var(--border-input)] hover:text-[var(--text-secondary)]"
              )}
            >
              <span className="font-mono tabular-nums">{day}</span>
              <span className="flex h-1.5 items-center gap-1">
                {hasStarted && (
                  <span className="h-[5px] w-[5px] rounded-full bg-[var(--accent-secondary)]" />
                )}
                {hasCompleted && (
                  <span className="h-[5px] w-[5px] rounded-full bg-[var(--accent-primary)]" />
                )}
              </span>
            </button>
          );
        })}
      </div>

      {/* Selected Day Log (Frameless hairline rows) */}
      <div className="space-y-2.5 pt-1">
        <div className="flex items-center justify-between gap-2">
          <span className="font-mono text-xs tabular-nums text-[var(--text-primary)]">
            {activeIsoDate}
          </span>
          <span className="font-mono text-xs tabular-nums text-[var(--text-muted)]">
            {selectedEvents.length} {selectedEvents.length === 1 ? "entry" : "entries"}
            {selectedEvents.length > 5 ? " · Scroll" : ""}
          </span>
        </div>

        {selectedEvents.length === 0 ? (
          <p className="border-t border-[var(--border-hairline)] py-3 text-[13px] leading-relaxed text-[var(--text-muted)]">
            No consultations recorded on this date.
          </p>
        ) : (
          <ul
            aria-label={`Activity entries for ${activeIsoDate}`}
            className="max-h-[206px] divide-y divide-[var(--border-hairline)] overflow-y-auto border-y border-[var(--border-hairline)] pr-1"
          >
            {selectedEvents.map((evt, idx) => {
              const metrics =
                evt.kind === "completed"
                  ? resolveSessionMetrics(evt.session)
                  : null;
              return (
                <li
                  key={`${evt.session.id}-${evt.kind}-${idx}`}
                  className="flex items-center justify-between gap-2 py-2.5 text-[13px]"
                >
                  <div className="min-w-0 truncate">
                    <span className="font-normal text-[var(--text-primary)]">
                      {evt.session.patientName}
                    </span>
                    <span className="text-[var(--text-muted)]">
                      {" "}
                      · {evt.session.roleName}
                    </span>
                  </div>

                  <span
                    className={cn(
                      "shrink-0 font-mono text-xs tabular-nums",
                      evt.kind === "completed"
                        ? "text-[var(--accent-primary)]"
                        : "text-[var(--accent-secondary)]"
                    )}
                  >
                    {evt.kind === "completed" && metrics
                      ? `Completed · ${metrics.overallPct}%`
                      : "Started"}
                  </span>
                </li>
              );
            })}
          </ul>
        )}
      </div>
    </section>
  );
}
