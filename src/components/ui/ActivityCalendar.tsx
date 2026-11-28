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
    <Panel
      variant="elevated"
      className={cn("space-y-4", compact ? "p-4" : "p-6", className)}
    >
      {/* Header + Month Navigation */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-white/[0.08] pb-3">
        <div className="flex items-center gap-2">
          <CalendarDays className="h-4 w-4 text-[#9BA3AE]" />
          <div>
            <h2
              className={cn(
                "font-medium text-[#F3F5F7]",
                compact ? "text-xs" : "text-sm"
              )}
            >
              Learning Calendar
            </h2>
            <p className="text-[11px] text-[#646D78]">
              Started &amp; completed consultations by date
            </p>
          </div>
        </div>

        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => setMonthOffset((o) => o - 1)}
            aria-label="Previous month"
            className="inline-flex h-7 w-7 items-center justify-center rounded-full border border-white/[0.12] bg-[#0B0E11] text-[#9BA3AE] transition-colors hover:border-white/[0.28] hover:text-[#F3F5F7]"
          >
            <ChevronLeft className="h-3.5 w-3.5" />
          </button>
          <span className="min-w-[116px] text-center font-mono text-xs font-medium text-[#F3F5F7]">
            {MONTH_NAMES[viewMonth]} {viewYear}
          </span>
          <button
            type="button"
            onClick={() => setMonthOffset((o) => o + 1)}
            aria-label="Next month"
            className="inline-flex h-7 w-7 items-center justify-center rounded-full border border-white/[0.12] bg-[#0B0E11] text-[#9BA3AE] transition-colors hover:border-white/[0.28] hover:text-[#F3F5F7]"
          >
            <ChevronRight className="h-3.5 w-3.5" />
          </button>
        </div>
      </div>

      {/* Legend */}
      <div className="flex items-center gap-4 text-[11px] text-[#646D78]">
        <span className="inline-flex items-center gap-1.5">
          <span className="h-[5px] w-[5px] rounded-full bg-[#9BA3AE]" />
          Started
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="h-[5px] w-[5px] rounded-full bg-[#C2F038]" />
          Completed
        </span>
      </div>

      {/* Weekday Grid */}
      <div className="grid grid-cols-7 gap-1">
        {WEEKDAY_HEADERS.map((wd) => (
          <div
            key={wd}
            className="pb-1 text-center font-mono text-[10px] uppercase tracking-wider text-[#646D78]"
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
                "flex flex-col items-center justify-center gap-1 rounded-[2px] border transition-colors",
                compact ? "h-9 text-[11px]" : "h-10 text-xs",
                isSelected
                  ? "border-[#C2F038] bg-[#0B0E11] font-medium text-[#F3F5F7]"
                  : isToday
                    ? "border-white/[0.24] bg-[#0B0E11] text-[#F3F5F7]"
                    : "border-white/[0.08] bg-[#0B0E11] text-[#646D78] hover:border-white/[0.18] hover:text-[#9BA3AE]"
              )}
            >
              <span className="font-mono tabular-nums">{day}</span>
              <span className="flex h-1.5 items-center gap-1">
                {hasStarted && (
                  <span className="h-[5px] w-[5px] rounded-full bg-[#9BA3AE]" />
                )}
                {hasCompleted && (
                  <span className="h-[5px] w-[5px] rounded-full bg-[#C2F038]" />
                )}
              </span>
            </button>
          );
        })}
      </div>

      {/* Selected Day Log */}
      <div className="space-y-2 border-t border-white/[0.08] pt-3">
        <div className="flex items-center justify-between">
          <span className="font-mono text-[11px] font-medium tabular-nums text-[#F3F5F7]">
            {activeIsoDate}
          </span>
          <span className="font-mono text-[10px] tabular-nums text-[#646D78]">
            {selectedEvents.length} activity{" "}
            {selectedEvents.length === 1 ? "entry" : "entries"}
          </span>
        </div>

        {selectedEvents.length === 0 ? (
          <p className="text-xs text-[#646D78]">
            No consultations started or completed on this day.
          </p>
        ) : (
          <ul className="divide-y divide-white/[0.08] border border-white/[0.08] bg-[#0B0E11]">
            {selectedEvents.map((evt, idx) => {
              const metrics =
                evt.kind === "completed"
                  ? resolveSessionMetrics(evt.session)
                  : null;
              return (
                <li
                  key={`${evt.session.id}-${evt.kind}-${idx}`}
                  className="flex items-center justify-between gap-2 px-3 py-2 text-xs"
                >
                  <div className="min-w-0">
                    <span className="font-medium text-[#F3F5F7]">
                      {evt.session.patientName}
                    </span>
                    <span className="text-[#646D78]">
                      {" "}
                      · {evt.session.roleName}
                    </span>
                  </div>

                  <span
                    className={cn(
                      "shrink-0 font-mono text-[10px] tabular-nums",
                      evt.kind === "completed"
                        ? "text-[#C2F038]"
                        : "text-[#9BA3AE]"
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
