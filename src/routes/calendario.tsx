import { createFileRoute } from "@tanstack/react-router";
import { useState } from "react";
import { ChevronLeft, ChevronRight, CalendarDays } from "lucide-react";

import { AppLayout, PageHeader } from "@/components/layout/AppLayout";
import { cn } from "@/lib/utils";
import { calendarEvents, exams } from "@/lib/mock-data";
import {
  calendarMonthCells,
  calendarMonthStart,
  shiftCalendarMonth,
} from "@/features/calendar/calendar-month";

export const Route = createFileRoute("/calendario")({
  head: () => ({
    meta: [
      { title: "Calendario · Academia" },
      {
        name: "description",
        content: "Visualiza tus exámenes, clases y sesiones de estudio en el calendario.",
      },
    ],
  }),
  component: Calendario,
});

const eventStyles = {
  exam: "bg-destructive",
  study: "bg-success",
  class: "bg-primary",
} as const;

const eventLabels = {
  exam: "Examen",
  study: "Estudio",
  class: "Clase",
} as const;

function Calendario() {
  const [visibleMonth, setVisibleMonth] = useState(() => {
    const now = new Date();
    return calendarMonthStart(now);
  });
  const year = visibleMonth.getFullYear();
  const month = visibleMonth.getMonth();
  const now = new Date();
  const isCurrentMonth = now.getFullYear() === year && now.getMonth() === month;
  const isDemoMonth = year === 2025 && month === 9;
  const monthLabel = new Intl.DateTimeFormat("es", { month: "long", year: "numeric" }).format(
    visibleMonth,
  );

  const cells = calendarMonthCells(year, month);

  return (
    <AppLayout>
      <PageHeader
        title="Calendario"
        subtitle="Vista de demostración; los eventos no están conectados a tus datos."
      />

      <div className="grid grid-cols-12 gap-5">
        <section className="col-span-12 lg:col-span-8">
          <div className="rounded-3xl bg-card p-5 shadow-card ring-1 ring-border sm:p-6">
            <div className="mb-5 flex items-center justify-between">
              <h3 className="text-lg font-bold capitalize tracking-tight text-foreground">
                {monthLabel}
              </h3>
              <div className="flex items-center gap-1">
                <button
                  type="button"
                  aria-label="Mes anterior"
                  onClick={() => setVisibleMonth((current) => shiftCalendarMonth(current, -1))}
                  className="grid size-9 place-items-center rounded-lg text-muted-foreground transition-colors hover:bg-muted"
                >
                  <ChevronLeft className="size-4" />
                </button>
                <button
                  type="button"
                  aria-label="Mes siguiente"
                  onClick={() => setVisibleMonth((current) => shiftCalendarMonth(current, 1))}
                  className="grid size-9 place-items-center rounded-lg text-muted-foreground transition-colors hover:bg-muted"
                >
                  <ChevronRight className="size-4" />
                </button>
              </div>
            </div>

            <div className="grid grid-cols-7 gap-1.5">
              {["L", "M", "X", "J", "V", "S", "D"].map((d) => (
                <div
                  key={d}
                  className="pb-2 text-center text-[11px] font-semibold uppercase text-muted-foreground"
                >
                  {d}
                </div>
              ))}
              {cells.map((day, i) => {
                if (day === null) return <div key={i} />;
                const events = isDemoMonth ? (calendarEvents[day] ?? []) : [];
                const isToday = isCurrentMonth && day === now.getDate();
                return (
                  <div
                    key={i}
                    className={cn(
                      "flex min-h-[68px] flex-col gap-1 rounded-xl border p-1.5 transition-colors sm:min-h-[84px]",
                      isToday
                        ? "border-primary bg-primary-soft"
                        : "border-border hover:bg-muted/50",
                    )}
                  >
                    <span
                      className={cn(
                        "text-xs font-semibold",
                        isToday ? "text-primary" : "text-foreground",
                      )}
                    >
                      {day}
                    </span>
                    <div className="flex flex-col gap-1">
                      {events.map((e, j) => (
                        <span
                          key={j}
                          className={cn(
                            "truncate rounded px-1.5 py-0.5 text-[10px] font-medium text-white",
                            eventStyles[e.type],
                          )}
                        >
                          {e.label}
                        </span>
                      ))}
                    </div>
                  </div>
                );
              })}
            </div>

            <div className="mt-5 flex flex-wrap items-center gap-4">
              {(Object.keys(eventLabels) as (keyof typeof eventLabels)[]).map((k) => (
                <span
                  key={k}
                  className="inline-flex items-center gap-1.5 text-xs text-muted-foreground"
                >
                  <span className={cn("size-2.5 rounded-full", eventStyles[k])} /> {eventLabels[k]}
                </span>
              ))}
            </div>
          </div>
        </section>

        <section className="col-span-12 lg:col-span-4">
          <div className="rounded-3xl bg-card p-6 shadow-card ring-1 ring-border">
            <h3 className="mb-4 flex items-center gap-2 text-sm font-semibold text-foreground">
              <CalendarDays className="size-4 text-primary" /> Próximos exámenes
            </h3>
            <div className="space-y-3">
              {exams.map((exam) => (
                <div key={exam.id} className="flex items-center gap-3 rounded-2xl bg-muted/40 p-3">
                  <div
                    className={cn(
                      "grid size-12 shrink-0 place-items-center rounded-xl text-center leading-none",
                      exam.urgent
                        ? "bg-destructive-soft text-destructive"
                        : "bg-secondary text-secondary-foreground",
                    )}
                  >
                    <span className="text-base font-bold">{exam.day}</span>
                    <span className="text-[10px] font-semibold uppercase">{exam.month}</span>
                  </div>
                  <div className="min-w-0">
                    <p className="truncate text-sm font-semibold text-foreground">{exam.title}</p>
                    <p className="truncate text-xs text-muted-foreground">{exam.subject}</p>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </section>
      </div>
    </AppLayout>
  );
}
