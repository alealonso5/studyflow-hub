import { createFileRoute, Link } from "@tanstack/react-router";
import { Plus, FileText, CalendarClock, ArrowRight } from "lucide-react";

import { AppLayout, PageHeader } from "@/components/layout/AppLayout";
import { cn } from "@/lib/utils";
import { subjectColorMap } from "@/lib/subject-colors";
import { subjects } from "@/lib/mock-data";

export const Route = createFileRoute("/asignaturas")({
  head: () => ({
    meta: [
      { title: "Asignaturas · Academia" },
      { name: "description", content: "Todas tus asignaturas con su progreso, documentos y próximos exámenes." },
    ],
  }),
  component: Asignaturas,
});

function Asignaturas() {
  return (
    <AppLayout>
      <PageHeader
        title="Asignaturas"
        subtitle="Tu progreso por asignatura este cuatrimestre."
        action={
          <button className="inline-flex items-center gap-2 rounded-xl bg-primary px-4 py-2.5 text-sm font-semibold text-primary-foreground shadow-primary transition-transform hover:scale-[1.03] active:scale-95">
            <Plus className="size-4" /> Añadir
          </button>
        }
      />

      <div className="grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-3">
        {subjects.map((s) => {
          const c = subjectColorMap[s.color];
          const pct = Math.round((s.topicsDone / s.topicsTotal) * 100);
          return (
            <div key={s.id} className="card-lift flex flex-col rounded-3xl bg-card p-6 shadow-card ring-1 ring-border">
              <div className="flex items-start justify-between">
                <div className={cn("grid size-12 place-items-center rounded-2xl text-base font-bold", c.soft, c.text)}>
                  {s.code}
                </div>
                {s.nextExam ? (
                  <span className="inline-flex items-center gap-1 rounded-full bg-destructive-soft px-2.5 py-1 text-[11px] font-semibold text-destructive">
                    <CalendarClock className="size-3" /> {s.nextExam}
                  </span>
                ) : (
                  <span className="inline-flex items-center gap-1 rounded-full bg-success-soft px-2.5 py-1 text-[11px] font-semibold text-success">
                    Al día
                  </span>
                )}
              </div>

              <h3 className="mt-4 text-lg font-bold tracking-tight text-foreground">{s.name}</h3>
              <p className="mt-1 flex items-center gap-1.5 text-xs text-muted-foreground">
                <FileText className="size-3.5" /> {s.docs} documentos
              </p>

              <div className="mt-5">
                <div className="mb-1.5 flex items-center justify-between text-xs">
                  <span className="text-muted-foreground">{s.topicsDone}/{s.topicsTotal} temas</span>
                  <span className="font-semibold text-foreground">{pct}%</span>
                </div>
                <div className="h-2 w-full overflow-hidden rounded-full bg-muted">
                  <div className={cn("h-full rounded-full transition-[width] duration-700", c.bar)} style={{ width: `${pct}%` }} />
                </div>
              </div>

              <Link
                to="/documentos"
                className="mt-5 inline-flex items-center justify-center gap-1.5 rounded-xl bg-secondary px-4 py-2.5 text-sm font-semibold text-secondary-foreground transition-colors hover:bg-accent hover:text-accent-foreground"
              >
                Ver documentos <ArrowRight className="size-4" />
              </Link>
            </div>
          );
        })}
      </div>
    </AppLayout>
  );
}
