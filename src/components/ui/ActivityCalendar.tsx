"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { CalendarDays, ChevronLeft, ChevronRight } from "lucide-react";
import { cn } from "@/lib/utils";
import type { StoredChatSession } from "@/lib/chat-sessions";
import { resolveSessionMetrics } from "@/lib/profile-stats";
import { SlideOverDrawer } from "./SlideOverDrawer";
import { TimerBadge } from "./TimerBadge";
import { ViewfinderFrame } from "./ViewfinderFrame";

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

function shiftIsoDate(iso: string, deltaDays: number): string {
  const dt = new Date(`${iso}T00:00:00Z`);
  dt.setUTCDate(dt.getUTCDate() + deltaDays);
  return dt.toISOString().slice(0, 10);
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
  const [isDrawerOpen, setIsDrawerOpen] = useState(false);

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

  const startedCount = useMemo(
    () => selectedEvents.filter((e) => e.kind === "started").length,
    [selectedEvents]
  );
  const completedCount = useMemo(
    () => selectedEvents.filter((e) => e.kind === "completed").length,
    [selectedEvents]
  );

  function handleSelectDay(iso: string) {
    setSelectedIsoDate(iso);
    setIsDrawerOpen(true);
  }

  return (
    <>
      <ViewfinderFrame
        className={cn(
          "border border-[var(--border-hairline)] bg-[var(--bg-canvas)]",
          compact ? "space-y-3.5 p-4" : "flex flex-col gap-4 p-5",
          className
        )}
      >
        {/* Header + Month Navigation */}
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[var(--border-hairline)] pb-3">
          <div className="flex items-center gap-2.5">
            <CalendarDays className="h-4 w-4 text-[var(--accent-primary)]" />
            <div>
              <span className="block font-mono text-[10px] uppercase tracking-[0.12em] text-[var(--text-muted)]">
                Cadence Archive
              </span>
              <h2
                className={cn(
                  "font-semibold tracking-[-0.03em] text-[var(--text-primary)]",
                  compact ? "text-sm" : "text-base"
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
              className="inline-flex h-7 w-7 items-center justify-center rounded-full border border-[var(--border-input)] bg-transparent text-[var(--text-secondary)] transition-colors hover:border-[var(--border-bracket)] hover:text-[var(--text-primary)]"
            >
              <ChevronLeft className="h-3.5 w-3.5" />
            </button>
            <span className="min-w-[120px] text-center font-mono text-xs font-medium text-[var(--text-primary)]">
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

        {/* Legend + Hint */}
        <div className="flex flex-wrap items-center justify-between gap-2 font-mono text-[11px] uppercase tracking-[0.1em] text-[var(--text-muted)]">
          <div className="flex items-center gap-4">
            <span className="inline-flex items-center gap-1.5">
              <span className="h-[5px] w-[5px] rounded-full bg-[var(--accent-secondary)]" />
              Started
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="h-[5px] w-[5px] rounded-full bg-[var(--accent-primary)]" />
              Completed
            </span>
          </div>
          <span className="hidden normal-case tracking-normal sm:inline">
            Select a date to inspect logs
          </span>
        </div>

        {/* Weekday Grid */}
        <div className="grid grid-cols-7 gap-1">
          {WEEKDAY_HEADERS.map((wd) => (
            <div
              key={wd}
              className="pb-1 text-center font-mono text-[11px] uppercase tracking-wider text-[var(--text-muted)]"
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
            const isSelected = isDrawerOpen && activeIsoDate === iso;
            const isToday = referenceIsoDate === iso;

            return (
              <button
                key={iso}
                type="button"
                onClick={() => handleSelectDay(iso)}
                aria-label={`Select ${iso}`}
                className={cn(
                  "flex flex-col items-center justify-center gap-1 rounded-none border text-xs transition-colors",
                  compact ? "h-9" : "h-10",
                  isSelected
                    ? "border-[var(--accent-primary)] bg-[var(--bg-surface-elevated)] font-medium text-[var(--text-primary)]"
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
      </ViewfinderFrame>

      {/* Slide-Over Drawer: Day Activity Log */}
      <SlideOverDrawer
        open={isDrawerOpen}
        onClose={() => setIsDrawerOpen(false)}
        eyebrow="Learning Calendar"
        title={activeIsoDate}
        icon={<CalendarDays className="h-5 w-5" />}
        badge={
          <span className="rounded-full border border-[var(--border-hairline)] bg-[var(--bg-surface-elevated)] px-2.5 py-0.5 font-mono text-xs font-medium tabular-nums text-[var(--accent-primary)]">
            {selectedEvents.length}{" "}
            {selectedEvents.length === 1 ? "entry" : "entries"}
          </span>
        }
        width="md"
      >
        <div className="space-y-5">
          {/* Day Navigation + Summary */}
          <div className="flex items-center justify-between gap-2 rounded-[2px] border border-[var(--border-hairline)] bg-[var(--bg-surface-elevated)] px-3.5 py-2.5">
            <button
              type="button"
              onClick={() => setSelectedIsoDate(shiftIsoDate(activeIsoDate, -1))}
              aria-label="Previous day"
              className="inline-flex h-7 w-7 items-center justify-center rounded-full border border-[var(--border-input)] bg-transparent text-[var(--text-secondary)] transition-colors hover:border-[var(--border-bracket)] hover:text-[var(--text-primary)]"
            >
              <ChevronLeft className="h-3.5 w-3.5" />
            </button>

            <div className="flex items-center gap-3 font-mono text-[11px] tabular-nums">
              <span className="inline-flex items-center gap-1.5 text-[var(--accent-secondary)]">
                <span className="h-[5px] w-[5px] rounded-full bg-[var(--accent-secondary)]" />
                {startedCount} started
              </span>
              <span className="text-[var(--border-hairline)]">·</span>
              <span className="inline-flex items-center gap-1.5 text-[var(--accent-primary)]">
                <span className="h-[5px] w-[5px] rounded-full bg-[var(--accent-primary)]" />
                {completedCount} completed
              </span>
            </div>

            <button
              type="button"
              onClick={() => setSelectedIsoDate(shiftIsoDate(activeIsoDate, 1))}
              aria-label="Next day"
              className="inline-flex h-7 w-7 items-center justify-center rounded-full border border-[var(--border-input)] bg-transparent text-[var(--text-secondary)] transition-colors hover:border-[var(--border-bracket)] hover:text-[var(--text-primary)]"
            >
              <ChevronRight className="h-3.5 w-3.5" />
            </button>
          </div>

          {selectedEvents.length === 0 ? (
            <div className="rounded-none border border-[var(--border-hairline)] bg-[var(--bg-surface-elevated)] p-6 text-center text-xs text-[var(--text-muted)]">
              No consultations started or completed on {activeIsoDate}.
            </div>
          ) : (
            <ul
              aria-label={`Activity entries for ${activeIsoDate}`}
              className="divide-y divide-[var(--border-hairline)] border-y border-[var(--border-hairline)]"
            >
              {selectedEvents.map((evt, idx) => {
                const metrics =
                  evt.kind === "completed"
                    ? resolveSessionMetrics(evt.session)
                    : null;
                return (
                  <li
                    key={`${evt.session.id}-${evt.kind}-${idx}`}
                    className="flex flex-col gap-2 py-3.5"
                  >
                    <div className="flex items-center justify-between gap-3">
                      <div className="min-w-0 space-y-0.5">
                        <div className="truncate text-sm font-medium text-[var(--text-primary)]">
                          {evt.session.patientName}
                        </div>
                        <div className="truncate font-mono text-xs text-[var(--text-muted)]">
                          {evt.session.roleName} · Lv.{evt.session.difficulty}
                        </div>
                      </div>

                      <div className="flex shrink-0 items-center gap-2">
                        {evt.session.elapsedSeconds > 0 && (
                          <TimerBadge seconds={evt.session.elapsedSeconds} />
                        )}
                        <span
                          className={cn(
                            "rounded-full border px-2.5 py-0.5 font-mono text-[11px] font-medium tabular-nums",
                            evt.kind === "completed"
                              ? "border-[var(--accent-primary)]/45 bg-[var(--accent-primary-soft)] text-[var(--accent-primary)]"
                              : "border-[var(--border-hairline)] bg-[var(--bg-surface-elevated)] text-[var(--accent-secondary)]"
                          )}
                        >
                          {evt.kind === "completed" && metrics
                            ? `Completed · ${metrics.overallPct}%`
                            : "Started"}
                        </span>
                      </div>
                    </div>

                    {evt.kind === "completed" && (
                      <div className="flex justify-end">
                        <Link
                          href={`/results?sessionId=${encodeURIComponent(evt.session.id)}`}
                          className="font-mono text-xs text-[var(--text-secondary)] transition-colors hover:text-[var(--accent-primary)]"
                        >
                          Open full report →
                        </Link>
                      </div>
                    )}
                  </li>
                );
              })}
            </ul>
          )}
        </div>
      </SlideOverDrawer>
    </>
  );
}
