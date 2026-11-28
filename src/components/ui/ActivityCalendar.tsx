"use client";

import { useMemo, useState } from "react";
import { CalendarDays, ChevronLeft, ChevronRight } from "lucide-react";
import { cn } from "@/lib/utils";
import type { StoredChatSession } from "@/lib/chat-sessions";
import { resolveSessionMetrics } from "@/lib/profile-stats";
import { Panel } from "./Panel";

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
    // Monday-first index (0 = Mon ... 6 = Sun)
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
    <Panel className={cn("space-y-4", compact ? "p-4" : "p-6", className)}>
      {/* Header + Month Navigation */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border pb-3">
        <div className="flex items-center gap-2">
          <CalendarDays
            className={cn("text-primary", compact ? "h-4 w-4" : "h-4.5 w-4.5")}
          />
          <div>
            <h2
              className={cn(
                "font-semibold text-foreground",
                compact ? "text-xs" : "text-base"
              )}
            >
              Learning Calendar
            </h2>
          </div>
        </div>

        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => setMonthOffset((o) => o - 1)}
            aria-label="Previous month"
            className="inline-flex h-7 w-7 items-center justify-center rounded-lg border border-border bg-surface text-muted transition-colors hover:border-primary hover:text-foreground"
          >
            <ChevronLeft className="h-3.5 w-3.5" />
          </button>
          <span className="min-w-[116px] text-center font-mono text-xs font-medium text-foreground">
            {MONTH_NAMES[viewMonth]} {viewYear}
          </span>
          <button
            type="button"
            onClick={() => setMonthOffset((o) => o + 1)}
            aria-label="Next month"
            className="inline-flex h-7 w-7 items-center justify-center rounded-lg border border-border bg-surface text-muted transition-colors hover:border-primary hover:text-foreground"
          >
            <ChevronRight className="h-3.5 w-3.5" />
          </button>
        </div>
      </div>

      {/* Legend */}
      <div className="flex items-center gap-4 text-[11px] text-muted">
        <span className="inline-flex items-center gap-1.5">
          <span className="h-2 w-2 rounded-full bg-secondary" />
          Started
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="h-2 w-2 rounded-full bg-primary" />
          Completed
        </span>
      </div>

      {/* Weekday Grid */}
      <div className="grid grid-cols-7 gap-1.5">
        {WEEKDAY_HEADERS.map((wd) => (
          <div
            key={wd}
            className="pb-1 text-center font-mono text-[10px] uppercase tracking-wider text-muted"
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
                "flex flex-col items-center justify-center gap-1 rounded-xl border transition-colors",
                compact ? "h-9 text-[11px]" : "h-11 text-xs",
                isSelected
                  ? "border-primary bg-primary/10 font-semibold text-foreground shadow-subtle"
                  : isToday
                    ? "border-secondary/60 bg-surface-elevated font-medium text-foreground"
                    : "border-border bg-surface text-muted hover:border-border-strong hover:text-foreground"
              )}
            >
              <span className="font-mono tabular-nums">{day}</span>
              <span className="flex h-1.5 items-center gap-1">
                {hasStarted && (
                  <span className="h-1.5 w-1.5 rounded-full bg-secondary" />
                )}
                {hasCompleted && (
                  <span className="h-1.5 w-1.5 rounded-full bg-primary" />
                )}
              </span>
            </button>
          );
        })}
      </div>

      {/* Selected Day Log */}
      <div className="space-y-2 border-t border-border pt-3">
        <div className="flex items-center justify-between gap-2">
          <span className="font-mono text-[11px] font-medium text-foreground">
            {activeIsoDate}
          </span>
          <span className="font-mono text-[10px] text-muted">
            {selectedEvents.length} activity{" "}
            {selectedEvents.length === 1 ? "entry" : "entries"}
            {selectedEvents.length > 5 ? " · Scroll" : ""}
          </span>
        </div>

        {selectedEvents.length === 0 ? (
          <p className="text-xs text-muted">
            No consultations started or completed on this day.
          </p>
        ) : (
          <ul
            aria-label={`Activity entries for ${activeIsoDate}`}
            className="max-h-[206px] space-y-1.5 overflow-y-auto pr-1"
          >
            {selectedEvents.map((evt, idx) => {
              const metrics =
                evt.kind === "completed"
                  ? resolveSessionMetrics(evt.session)
                  : null;
              return (
                <li
                  key={`${evt.session.id}-${evt.kind}-${idx}`}
                  className="flex items-center justify-between gap-2 rounded-lg border border-border bg-surface-muted/40 px-3 py-2 text-xs"
                >
                  <div className="min-w-0 truncate">
                    <span className="font-medium text-foreground">
                      {evt.session.patientName}
                    </span>
                    <span className="text-muted">
                      {" "}
                      · {evt.session.roleName}
                    </span>
                  </div>

                  <span
                    className={cn(
                      "shrink-0 rounded-full border px-2 py-0.5 font-mono text-[10px] font-medium",
                      evt.kind === "completed"
                        ? "border-primary/40 bg-primary/10 text-foreground dark:text-primary"
                        : "border-secondary/40 bg-secondary/10 text-secondary"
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
    </Panel>
  );
}
