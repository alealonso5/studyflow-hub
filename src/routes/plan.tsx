import { useState } from "react";
import { createFileRoute } from "@tanstack/react-router";
import { Check, Plus } from "lucide-react";

import { AppLayout, PageHeader } from "@/components/layout/AppLayout";
import { cn } from "@/lib/utils";
import { studyPlanWeeks } from "@/lib/mock-data";
import { AvailabilitySettings } from "@/features/availability/AvailabilitySettings";

export const Route = createFileRoute("/plan")({
  head: () => ({
    meta: [
      { title: "Plan de estudio · Academia" },
      {
        name: "description",
        content: "Tu plan de estudio semanal con tareas por asignatura y progreso.",
      },
    ],
  }),
  component: Plan,
});

function Plan() {
  const [done, setDone] = useState<Record<string, boolean>>(() => {
    const initial: Record<string, boolean> = {};
    studyPlanWeeks.forEach((w) => w.tasks.forEach((t) => (initial[t.id] = t.done)));
    return initial;
  });

  const toggle = (id: string) => setDone((d) => ({ ...d, [id]: !d[id] }));

  return (
    <AppLayout>
      <PageHeader
        title="Plan de estudio"
        subtitle="Organiza tu semana y marca lo que vas completando."
        action={
          <button className="inline-flex items-center gap-2 rounded-xl bg-primary px-4 py-2.5 text-sm font-semibold text-primary-foreground shadow-primary transition-transform hover:scale-[1.03] active:scale-95">
            <Plus className="size-4" /> Nueva tarea
          </button>
        }
      />

      <div className="space-y-6">
        <AvailabilitySettings />
        <p className="text-sm text-muted-foreground">
          Las semanas siguientes son una demostración del plan; todavía no se generan a partir de tu
          disponibilidad.
        </p>
        {studyPlanWeeks.map((week) => {
          const total = week.tasks.length;
          const completed = week.tasks.filter((t) => done[t.id]).length;
          const pct = Math.round((completed / total) * 100);
          return (
            <div
              key={week.week}
              className="overflow-hidden rounded-3xl bg-card shadow-card ring-1 ring-border"
            >
              <div className="flex flex-wrap items-center justify-between gap-4 border-b border-border p-6">
                <div>
                  <h3 className="text-lg font-bold tracking-tight text-foreground">{week.week}</h3>
                  <p className="text-xs text-muted-foreground">{week.range}</p>
                </div>
                <div className="flex items-center gap-3">
                  <div className="h-2 w-32 overflow-hidden rounded-full bg-muted">
                    <div
                      className="h-full rounded-full bg-success transition-[width] duration-500"
                      style={{ width: `${pct}%` }}
                    />
                  </div>
                  <span className="text-sm font-semibold text-foreground">
                    {completed}/{total}
                  </span>
                </div>
              </div>

              <div className="divide-y divide-border">
                {week.tasks.map((t) => {
                  const checked = done[t.id];
                  return (
                    <button
                      key={t.id}
                      onClick={() => toggle(t.id)}
                      className="flex w-full items-center gap-4 p-4 text-left transition-colors hover:bg-muted/50"
                    >
                      <span
                        className={cn(
                          "grid size-6 shrink-0 place-items-center rounded-md border-2 transition-colors",
                          checked
                            ? "border-success bg-success text-success-foreground"
                            : "border-border bg-card",
                        )}
                      >
                        {checked ? <Check className="size-4" strokeWidth={3} /> : null}
                      </span>
                      <div className="min-w-0 flex-1">
                        <p
                          className={cn(
                            "truncate text-sm font-medium",
                            checked ? "text-muted-foreground line-through" : "text-foreground",
                          )}
                        >
                          {t.topic}
                        </p>
                        <p className="truncate text-xs text-muted-foreground">{t.subject}</p>
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>
          );
        })}
      </div>
    </AppLayout>
  );
}
