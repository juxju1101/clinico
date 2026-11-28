"use client";

import { useMemo, useState } from "react";
import { CalendarDays, ChevronLeft, ChevronRight } from "lucide-react";
import { cn } from "@/lib/utils";
import type { StoredChatSession } from "@/lib/chat-sessions";
import { resolveSessionMetrics } from "@/lib/profile-stats";
import { Panel } from "./Panel";
import { SlideOverDrawer } from "./SlideOverDrawer";
import { TimerBadge } from "./TimerBadge";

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
      <Panel
        className={cn(
          compact
            ? "space-y-3 p-4"
            : "flex flex-col gap-3 px-5 py-4",
          className
        )}
      >
        {/* Header + Month Navigation */}
        <div className="flex shrink-0 flex-wrap items-center justify-between gap-3 border-b border-border pb-2.5">
          <div className="flex items-center gap-2">
            <CalendarDays
              className={cn("text-primary", compact ? "h-4 w-4" : "h-4.5 w-4.5")}
            />
            <h2
              className={cn(
                "font-semibold text-foreground",
                compact ? "text-xs" : "text-base"
              )}
            >
              Learning Calendar
            </h2>
          </div>

          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => setMonthOffset((o) => o - 1)}
              aria-label="Previous month"
              className="inline-flex h-7 w-7 items-center justify-center rounded-full border border-border bg-surface text-muted transition-colors hover:border-primary hover:text-foreground"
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
              className="inline-flex h-7 w-7 items-center justify-center rounded-full border border-border bg-surface text-muted transition-colors hover:border-primary hover:text-foreground"
            >
              <ChevronRight className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>

        {/* Legend + Selected Day Quick Trigger */}
        <div className="flex shrink-0 flex-wrap items-center justify-between gap-2 text-[11px] text-muted">
          <div className="flex items-center gap-4">
            <span className="inline-flex items-center gap-1.5">
              <span className="h-2 w-2 rounded-full bg-secondary" />
              Started
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="h-2 w-2 rounded-full bg-primary" />
              Completed
            </span>
          </div>

          <button
            type="button"
            onClick={() => setIsDrawerOpen(true)}
            className="inline-flex items-center gap-1.5 rounded-full border border-border bg-surface-muted/60 px-2.5 py-0.5 font-mono text-[10px] text-foreground transition-colors hover:border-primary hover:text-primary"
          >
            <span>{activeIsoDate}</span>
            <span className="text-muted">· {selectedEvents.length}</span>
          </button>
        </div>

        {/* Weekday Headers + Responsive Day Grid */}
        <div
          className={cn(
            "flex flex-col",
            !compact && "min-h-0 flex-1"
          )}
        >
          <div
            className={cn(
              "grid shrink-0 grid-cols-7 pb-1.5",
              compact ? "gap-1.5" : "gap-1.5"
            )}
          >
            {WEEKDAY_HEADERS.map((wd) => (
              <div
                key={wd}
                className="text-center font-mono text-[10px] uppercase tracking-wider text-muted"
              >
                {wd}
              </div>
            ))}
          </div>

          <div
            className={cn(
              "grid grid-cols-7 gap-1.5",
              !compact && "min-h-0 flex-1 auto-rows-fr"
            )}
          >
            {Array.from({ length: leadingEmptyDays }).map((_, i) => (
              <div key={`empty-${i}`} aria-hidden="true" />
            ))}

            {Array.from({ length: daysInMonth }, (_, i) => i + 1).map((day) => {
              const iso = formatIso(viewYear, viewMonth, day);
              const dayEvents = eventsByDate.get(iso) ?? [];
              const hasStarted = dayEvents.some((e) => e.kind === "started");
              const hasCompleted = dayEvents.some(
                (e) => e.kind === "completed"
              );
              const isSelected = activeIsoDate === iso;
              const isToday = referenceIsoDate === iso;

              return (
                <button
                  key={iso}
                  type="button"
                  onClick={() => handleSelectDay(iso)}
                  aria-label={`Select ${iso}`}
                  className={cn(
                    "flex flex-col items-center justify-center gap-1 rounded-xl border transition-colors",
                    compact ? "h-8 text-[11px]" : "h-full min-h-[2.1rem] text-xs",
                    isSelected
                      ? "border-primary bg-surface-elevated font-semibold text-foreground shadow-subtle ring-1 ring-primary/30"
                      : isToday
                        ? "border-secondary/60 bg-surface-elevated font-medium text-foreground"
                        : "border-border bg-surface text-muted hover:border-primary/45 hover:text-foreground"
                  )}
                >
                  <span className="font-mono leading-none tabular-nums">
                    {day}
                  </span>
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
        </div>
      </Panel>

      {/* Slide-Over Drawer: Day Activity Log */}
      <SlideOverDrawer
        open={isDrawerOpen}
        onClose={() => setIsDrawerOpen(false)}
        eyebrow="Learning Calendar"
        title={activeIsoDate}
        icon={<CalendarDays className="h-5 w-5" />}
        badge={
          <span className="rounded-full border border-primary/40 bg-primary/10 px-2.5 py-0.5 font-mono text-xs font-semibold text-foreground dark:text-primary">
            {selectedEvents.length}{" "}
            {selectedEvents.length === 1 ? "entry" : "entries"}
          </span>
        }
        width="md"
      >
        <div className="space-y-5">
          {/* Day Navigation + Summary */}
          <div className="flex items-center justify-between gap-2 rounded-xl border border-border bg-surface-muted/40 px-3.5 py-2.5">
            <button
              type="button"
              onClick={() => setSelectedIsoDate(shiftIsoDate(activeIsoDate, -1))}
              aria-label="Previous day"
              className="inline-flex h-7 w-7 items-center justify-center rounded-full border border-border bg-surface text-muted transition-colors hover:border-primary hover:text-foreground"
            >
              <ChevronLeft className="h-3.5 w-3.5" />
            </button>

            <div className="flex items-center gap-3 font-mono text-[11px]">
              <span className="inline-flex items-center gap-1.5 text-secondary">
                <span className="h-2 w-2 rounded-full bg-secondary" />
                {startedCount} started
              </span>
              <span className="text-border-strong">·</span>
              <span className="inline-flex items-center gap-1.5 text-foreground dark:text-primary">
                <span className="h-2 w-2 rounded-full bg-primary" />
                {completedCount} completed
              </span>
            </div>

            <button
              type="button"
              onClick={() => setSelectedIsoDate(shiftIsoDate(activeIsoDate, 1))}
              aria-label="Next day"
              className="inline-flex h-7 w-7 items-center justify-center rounded-full border border-border bg-surface text-muted transition-colors hover:border-primary hover:text-foreground"
            >
              <ChevronRight className="h-3.5 w-3.5" />
            </button>
          </div>

          {selectedEvents.length === 0 ? (
            <Panel className="p-6 text-center text-xs text-muted">
              No consultations started or completed on {activeIsoDate}.
            </Panel>
          ) : (
            <ul
              aria-label={`Activity entries for ${activeIsoDate}`}
              className="space-y-2.5"
            >
              {selectedEvents.map((evt, idx) => {
                const metrics =
                  evt.kind === "completed"
                    ? resolveSessionMetrics(evt.session)
                    : null;
                return (
                  <li
                    key={`${evt.session.id}-${evt.kind}-${idx}`}
                    className="flex items-center justify-between gap-3 rounded-xl border border-border bg-surface p-3.5 shadow-subtle"
                  >
                    <div className="min-w-0 space-y-0.5">
                      <div className="truncate text-sm font-semibold text-foreground">
                        {evt.session.patientName}
                      </div>
                      <div className="truncate text-xs text-muted">
                        {evt.session.roleName} · Lv.{evt.session.difficulty}
                      </div>
                    </div>

                    <div className="flex shrink-0 items-center gap-2">
                      {evt.session.elapsedSeconds > 0 && (
                        <TimerBadge seconds={evt.session.elapsedSeconds} />
                      )}
                      <span
                        className={cn(
                          "rounded-full border px-2.5 py-0.5 font-mono text-[11px] font-medium",
                          evt.kind === "completed"
                            ? "border-primary/40 bg-primary/10 text-foreground dark:text-primary"
                            : "border-secondary/40 bg-secondary/10 text-secondary"
                        )}
                      >
                        {evt.kind === "completed" && metrics
                          ? `Completed · ${metrics.overallPct}%`
                          : "Started"}
                      </span>
                    </div>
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
