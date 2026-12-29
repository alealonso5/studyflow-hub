import { createFileRoute } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { CalendarDays, ChevronLeft, ChevronRight, Loader2, RefreshCw } from "lucide-react";

import { AppLayout } from "@/components/layout/AppLayout";
import { Button } from "@/components/ui/button";
import { isSupabaseConfigured } from "@/lib/supabase/client";
import { cn } from "@/lib/utils";
import { useAuth } from "@/features/auth/useAuth";
import { examsQueryOptions } from "@/features/planning/query-options";
import { getSubjects } from "@/features/subjects/subjects.api";
import {
  calendarMonthCells,
  calendarMonthStart,
  shiftCalendarMonth,
} from "@/features/calendar/calendar-month";
import {
  calendarDayAccessibleLabel,
  calendarSubjectAbbreviation,
  calendarSessionsForDate,
  formatCompactDuration,
  loadAcceptedStudySessions,
  summarizeCalendarDay,
} from "@/features/calendar/calendar-sessions";
import { calendarExamsForDate, calendarExamsFromRecords } from "@/features/calendar/calendar-exams";

export const Route = createFileRoute("/calendario")({
  head: () => ({
    meta: [
      { title: "Calendario · StudyFlow" },
      {
        name: "description",
        content: "Consulta tus sesiones de estudio y exámenes.",
      },
    ],
  }),
  component: Calendario,
});

function dateKey(year: number, month: number, day: number) {
  return `${String(year).padStart(4, "0")}-${String(month + 1).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
}

function localToday() {
  const now = new Date();
  return dateKey(now.getFullYear(), now.getMonth(), now.getDate());
}

function subjectColor(value: string) {
  return /^#[\da-f]{6}(?:[\da-f]{2})?$/i.test(value) ? value : "#94a3b8";
}

function Calendario() {
  const { user, loading: authLoading, error: authError } = useAuth();
  const [visibleMonth, setVisibleMonth] = useState(() => calendarMonthStart(new Date()));
  const [selectedDate, setSelectedDate] = useState(localToday);
  const sessions = useQuery({
    queryKey: ["calendar-study-sessions", user?.id],
    queryFn: () => loadAcceptedStudySessions(user?.id ?? ""),
    enabled: isSupabaseConfigured && !authLoading && !authError && Boolean(user),
    staleTime: 30_000,
    retry: false,
  });
  const exams = useQuery({
    ...examsQueryOptions(user?.id),
    enabled: isSupabaseConfigured && !authLoading && !authError && Boolean(user),
    staleTime: 30_000,
    retry: false,
  });
  const subjects = useQuery({
    queryKey: ["subjects", user?.id],
    queryFn: () => getSubjects(user!.id),
    enabled: isSupabaseConfigured && !authLoading && !authError && Boolean(user),
    staleTime: 30_000,
    retry: false,
  });
  const year = visibleMonth.getFullYear();
  const month = visibleMonth.getMonth();
  const cells = calendarMonthCells(year, month);
  const weekCount = cells.length / 7;
  const monthLabel = new Intl.DateTimeFormat("es", { month: "long", year: "numeric" }).format(
    visibleMonth,
  );
  const currentDate = localToday();
  const monthSessions = (sessions.data ?? []).filter((session) => {
    const date = session.date;
    return date.startsWith(
      `${String(year).padStart(4, "0")}-${String(month + 1).padStart(2, "0")}-`,
    );
  });
  const selectedSessions = calendarSessionsForDate(sessions.data ?? [], selectedDate);
  const calendarExams = calendarExamsFromRecords(
    exams.data ?? [],
    subjects.data ?? [],
    user?.id ?? "",
  );
  const monthExams = calendarExams.filter((exam) =>
    exam.date.startsWith(`${String(year).padStart(4, "0")}-${String(month + 1).padStart(2, "0")}-`),
  );
  const selectedExams = calendarExamsForDate(calendarExams, selectedDate);

  function moveMonth(amount: number) {
    const next = shiftCalendarMonth(visibleMonth, amount);
    setVisibleMonth(next);
    setSelectedDate(dateKey(next.getFullYear(), next.getMonth(), 1));
  }

  return (
    <AppLayout viewportFit>
      <div className="flex min-h-0 flex-col lg:h-full">
        <header className="mb-3 shrink-0">
          <h1 className="text-2xl font-bold text-foreground">Mi calendario</h1>
          <p className="mt-1 text-sm text-muted-foreground">
            Sesiones programadas en tus planificaciones aceptadas.
          </p>
        </header>
        <div className="grid grid-cols-12 gap-3 lg:min-h-0 lg:flex-1 lg:grid-rows-1">
          <section className="col-span-12 lg:col-span-8 lg:min-h-0">
            <div className="rounded-2xl bg-card p-3 shadow-card ring-1 ring-border sm:p-4 lg:flex lg:h-full lg:min-h-0 lg:flex-col">
              <div className="mb-2 flex shrink-0 items-center justify-between">
                <h2 className="text-lg font-bold capitalize tracking-tight text-foreground">
                  {monthLabel}
                </h2>
                <div className="flex items-center gap-1">
                  <button
                    type="button"
                    aria-label="Mes anterior"
                    onClick={() => moveMonth(-1)}
                    className="grid size-9 place-items-center rounded-lg text-muted-foreground transition-colors hover:bg-muted"
                  >
                    <ChevronLeft className="size-4" />
                  </button>
                  <button
                    type="button"
                    aria-label="Mes siguiente"
                    onClick={() => moveMonth(1)}
                    className="grid size-9 place-items-center rounded-lg text-muted-foreground transition-colors hover:bg-muted"
                  >
                    <ChevronRight className="size-4" />
                  </button>
                </div>
              </div>

              <div className="lg:flex lg:min-h-0 lg:flex-1 lg:flex-col">
                <div className="grid shrink-0 grid-cols-7 gap-1.5">
                  {["L", "M", "X", "J", "V", "S", "D"].map((weekday) => (
                    <div
                      key={weekday}
                      className="pb-2 text-center text-[11px] font-semibold uppercase text-muted-foreground"
                    >
                      {weekday}
                    </div>
                  ))}
                </div>
                <div
                  className="grid grid-cols-7 gap-1.5 lg:min-h-0 lg:flex-1"
                  style={{ gridTemplateRows: `repeat(${weekCount}, minmax(0, 1fr))` }}
                >
                  {cells.map((day, index) => {
                    if (day === null) return <div key={`blank-${index}`} />;
                    const date = dateKey(year, month, day);
                    const daySessions = calendarSessionsForDate(monthSessions, date);
                    const dayExams = calendarExamsForDate(monthExams, date);
                    const daySummary = summarizeCalendarDay(daySessions);
                    const selected = date === selectedDate;
                    const isToday = date === currentDate;
                    return (
                      <button
                        key={date}
                        type="button"
                        aria-label={calendarDayAccessibleLabel(
                          day,
                          monthLabel,
                          daySessions,
                          dayExams,
                        )}
                        aria-pressed={selected}
                        title={
                          daySessions.length || dayExams.length
                            ? calendarDayAccessibleLabel(day, monthLabel, daySessions, dayExams)
                            : undefined
                        }
                        onClick={() => setSelectedDate(date)}
                        className={cn(
                          "flex min-h-[56px] min-w-0 flex-col gap-1 overflow-hidden rounded-xl border p-1 text-left transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary lg:h-full lg:min-h-0 lg:p-1.5",
                          selected
                            ? "border-primary bg-primary-soft ring-1 ring-primary/40"
                            : isToday
                              ? "border-primary/50 bg-primary/5"
                              : "border-border hover:bg-muted/50",
                        )}
                      >
                        <span
                          className={cn(
                            "text-xs font-semibold sm:text-sm",
                            isToday ? "text-primary" : "text-foreground",
                          )}
                        >
                          {day}
                        </span>
                        {daySessions.length || dayExams.length ? (
                          <>
                            <div className="hidden min-w-0 flex-col gap-1 sm:flex">
                              {daySummary.visibleSessions.map((session) => (
                                <span
                                  key={session.id}
                                  title={session.subject}
                                  className="min-w-0 max-w-full truncate rounded-r bg-muted/50 py-0.5 pl-1 text-[10px] font-medium leading-tight text-muted-foreground"
                                  style={{
                                    borderLeft: `2px solid ${subjectColor(session.subjectColor)}`,
                                  }}
                                >
                                  {calendarSubjectAbbreviation(session.subject)}
                                </span>
                              ))}
                              {daySummary.moreCount ? (
                                <span className="text-[10px] font-medium leading-tight text-muted-foreground">
                                  +{daySummary.moreCount}
                                </span>
                              ) : null}
                            </div>
                            {dayExams.length ? (
                              <span className="hidden w-fit max-w-full truncate rounded bg-amber-500/10 px-1 text-[9px] font-semibold leading-4 text-amber-700 sm:block dark:text-amber-300">
                                {dayExams.length === 1 ? "Examen" : `${dayExams.length} exámenes`}
                              </span>
                            ) : null}
                            <div
                              aria-hidden="true"
                              className="mt-0.5 flex min-w-0 items-center gap-1 sm:hidden"
                            >
                              {daySummary.visibleSessions.map((session) => (
                                <span
                                  key={session.id}
                                  className="size-1.5 shrink-0 rounded-full"
                                  style={{ backgroundColor: subjectColor(session.subjectColor) }}
                                />
                              ))}
                              {dayExams.length ? (
                                <span className="size-1.5 shrink-0 rounded-sm bg-amber-500" />
                              ) : null}
                            </div>
                            {daySessions.length ? (
                              <span className="mt-auto hidden text-[10px] font-semibold tabular-nums text-foreground sm:block">
                                {formatCompactDuration(daySummary.totalMinutes)}
                              </span>
                            ) : null}
                          </>
                        ) : null}
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>
          </section>

          <aside className="col-span-12 lg:col-span-4 lg:min-h-0">
            <div className="rounded-2xl bg-card p-4 shadow-card ring-1 ring-border sm:p-5 lg:flex lg:h-full lg:min-h-0 lg:flex-col">
              <h2 className="mb-3 flex shrink-0 items-center gap-2 text-sm font-semibold text-foreground">
                <CalendarDays className="size-4 text-primary" aria-hidden />
                Eventos del{" "}
                {new Intl.DateTimeFormat("es", {
                  dateStyle: "long",
                  timeZone: "UTC",
                }).format(new Date(`${selectedDate}T00:00:00Z`))}
              </h2>
              <div className="lg:min-h-0 lg:flex-1 lg:overflow-y-auto">
                {!isSupabaseConfigured ? (
                  <p className="text-sm text-muted-foreground">
                    Configura Supabase para consultar tus planificaciones.
                  </p>
                ) : authLoading ? (
                  <p
                    role="status"
                    className="flex items-center gap-2 text-sm text-muted-foreground"
                  >
                    <Loader2
                      className="size-4 animate-spin motion-reduce:animate-none"
                      aria-hidden
                    />
                    Cargando sesiones…
                  </p>
                ) : authError ? (
                  <p role="alert" className="text-sm text-destructive">
                    No se pudo comprobar tu sesión. Vuelve a iniciar sesión.
                  </p>
                ) : !user ? (
                  <p className="text-sm text-muted-foreground">
                    Inicia sesión para consultar tus sesiones de estudio.
                  </p>
                ) : sessions.isPending || exams.isPending || subjects.isPending ? (
                  <p
                    role="status"
                    className="flex items-center gap-2 text-sm text-muted-foreground"
                  >
                    <Loader2
                      className="size-4 animate-spin motion-reduce:animate-none"
                      aria-hidden
                    />
                    Cargando calendario…
                  </p>
                ) : sessions.isError || exams.isError || subjects.isError ? (
                  <div role="alert" className="space-y-3 text-sm text-destructive">
                    <p>No se pudieron cargar los eventos de tu calendario.</p>
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      onClick={() => {
                        void sessions.refetch();
                        void exams.refetch();
                        void subjects.refetch();
                      }}
                    >
                      <RefreshCw className="size-3.5" aria-hidden />
                      Volver a cargar
                    </Button>
                  </div>
                ) : sessions.data?.length === 0 && calendarExams.length === 0 ? (
                  <p className="text-sm text-muted-foreground">
                    No hay sesiones ni exámenes en tu calendario.
                  </p>
                ) : selectedSessions.length === 0 && selectedExams.length === 0 ? (
                  <p className="text-sm text-muted-foreground">
                    No hay sesiones programadas para este día.
                  </p>
                ) : (
                  <ul className="space-y-2">
                    {selectedExams.map((exam) => (
                      <li
                        key={`exam-${exam.id}`}
                        className="rounded-xl border border-amber-500/30 bg-amber-500/[0.06] p-3"
                      >
                        <p className="text-[10px] font-bold uppercase tracking-wide text-amber-700 dark:text-amber-300">
                          Examen
                        </p>
                        <p className="mt-1 text-sm font-semibold [overflow-wrap:anywhere]">
                          {exam.name}
                        </p>
                        <p className="mt-1 text-xs text-muted-foreground">{exam.subject}</p>
                      </li>
                    ))}
                    {selectedSessions.map((session) => (
                      <li
                        key={session.id}
                        className="rounded-xl border border-border/70 bg-muted/30 p-3"
                      >
                        <p className="text-sm font-semibold [overflow-wrap:anywhere]">
                          {session.task}
                        </p>
                        <div className="mt-1 flex items-center justify-between gap-2 text-xs text-muted-foreground">
                          <span className="min-w-0 truncate">{session.subject}</span>
                          <span className="shrink-0 font-semibold tabular-nums text-foreground">
                            {session.minutes} min
                          </span>
                        </div>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            </div>
          </aside>
        </div>
      </div>
    </AppLayout>
  );
}
