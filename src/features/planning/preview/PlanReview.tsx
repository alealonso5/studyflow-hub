import { ArrowUpRight, ChevronDown, SlidersHorizontal } from "lucide-react";
import type { WeeklyPlanProposal } from "../engine/index";
import type { PlanningSnapshot } from "./preview-data";
import {
  displayText,
  formatMinutes,
  groupPlanningWarnings,
  type ReviewGroup,
} from "./presentation";
import { formatPlanningDate } from "../civil-dates";

export function PlanReview({
  proposal,
  snapshot,
  onConfigureAvailability,
}: {
  proposal: WeeklyPlanProposal;
  snapshot: PlanningSnapshot;
  onConfigureAvailability: () => void;
}) {
  const groups = groupPlanningWarnings(proposal, snapshot);
  const critical = groups.filter((group) => group.severity === "warning");
  const information = groups.filter((group) => group.severity === "info");
  function action(group: ReviewGroup) {
    const className =
      "mt-2 inline-flex min-h-9 items-center gap-1 rounded-md text-xs font-medium text-primary hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring";
    return group.action === "availability" ? (
      <button type="button" onClick={onConfigureAvailability} className={className}>
        Configurar disponibilidad <SlidersHorizontal className="size-3" aria-hidden />
      </button>
    ) : (
      <a href="/asignaturas" className={className} aria-label="Revisar tareas en Asignaturas">
        Revisar tareas <ArrowUpRight className="size-3" aria-hidden />
      </a>
    );
  }
  return (
    <section
      id="planning-review"
      aria-label="Cosas que revisar"
      className="scroll-mt-6 rounded-2xl border border-border/80 bg-card p-4 shadow-soft"
    >
      <div className="mb-1 flex items-center justify-between gap-2">
        <h2 className="text-sm font-semibold">Cosas que revisar</h2>
        {critical.length ? (
          <span className="rounded-full bg-amber-100 px-2 py-0.5 text-[11px] font-medium text-amber-800 dark:bg-amber-950 dark:text-amber-200">
            {critical.length}
          </span>
        ) : null}
      </div>
      {critical.length ? (
        <div className="divide-y divide-border/60">
          {critical.map((group) => (
            <div key={group.key} className="py-3">
              <h3 className="text-xs font-semibold">{group.title}</h3>
              <p className="mt-1 text-xs leading-relaxed text-muted-foreground [overflow-wrap:anywhere]">
                {displayText(group.description)}
              </p>
              {action(group)}
            </div>
          ))}
        </div>
      ) : (
        <p className="py-3 text-xs text-muted-foreground">
          No hay advertencias importantes para esta propuesta.
        </p>
      )}
      {information.length ? (
        <details className="group/info border-t border-border/60">
          <summary className="flex min-h-11 cursor-pointer list-none items-center justify-between gap-2 rounded-md text-xs font-medium text-muted-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring [&::-webkit-details-marker]:hidden">
            Información adicional ({information.reduce((sum, g) => sum + g.warnings.length, 0)}{" "}
            avisos)
            <ChevronDown
              className="size-3.5 shrink-0 transition-transform group-open/info:rotate-180 motion-reduce:transition-none"
              aria-hidden
            />
          </summary>
          <div className="divide-y divide-border/60">
            {information.map((group) => (
              <div className="py-3" key={group.key}>
                <h3 className="text-xs font-semibold">{group.title}</h3>
                <p className="mt-1 text-xs leading-relaxed text-muted-foreground">
                  {group.description}
                </p>
                {action(group)}
              </div>
            ))}
          </div>
        </details>
      ) : null}
      {proposal.warnings.length ? (
        <details className="border-t border-border/60">
          <summary className="cursor-pointer rounded-md py-3 text-[11px] text-muted-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
            Detalles del motor ({proposal.warnings.length})
          </summary>
          <ol className="space-y-3 pb-2 text-xs text-muted-foreground [overflow-wrap:anywhere]">
            {proposal.warnings.map((warning, index) => {
              const task = snapshot.tasks.find((t) => t.id === warning.task_id);
              return (
                <li key={index} className="space-y-1">
                  <code className="text-[10px]">{warning.code}</code>
                  {task ? (
                    <p className="font-medium text-foreground">{displayText(task.title)}</p>
                  ) : null}
                  <p>{displayText(warning.message)}</p>
                  {warning.date ? <p>Fecha: {formatPlanningDate(warning.date)}</p> : null}
                  {warning.shortfall_minutes !== undefined ? (
                    <p>{warning.shortfall_minutes} min de déficit indicado</p>
                  ) : null}
                </li>
              );
            })}
          </ol>
        </details>
      ) : null}
    </section>
  );
}
export function UnplannedWork({
  proposal,
  snapshot,
}: {
  proposal: WeeklyPlanProposal;
  snapshot: PlanningSnapshot;
}) {
  if (!proposal.unplanned.length) return null;
  return (
    <section
      className="rounded-2xl border border-amber-200/70 bg-amber-50/40 p-4 dark:border-amber-900 dark:bg-amber-950/10"
      aria-label="Trabajo sin planificar"
    >
      <h2 className="text-sm font-semibold">Trabajo que queda sin planificar</h2>
      <p className="mt-1 text-xs text-muted-foreground">
        {formatMinutes(proposal.summary.unplanned_minutes)} fuera de esta propuesta.
      </p>
      <ul className="mt-3 space-y-3">
        {proposal.unplanned.map((work) => {
          const task = snapshot.tasks.find((t) => t.id === work.task_id);
          const subject = snapshot.subjects.find((s) => s.id === work.subject_id);
          return (
            <li key={work.task_id} className="min-w-0 space-y-1 [overflow-wrap:anywhere]">
              <p className="text-[11px] text-muted-foreground">
                {displayText(subject?.name ?? "Asignatura no disponible")}
              </p>
              <div className="flex items-start justify-between gap-2">
                <h3 className="text-xs font-medium">
                  {displayText(task?.title ?? "Tarea no disponible")}
                </h3>
                <span
                  className="shrink-0 text-xs font-semibold"
                  aria-label={work.unplanned_minutes + " min sin planificar"}
                >
                  {formatMinutes(work.unplanned_minutes)}
                </span>
              </div>
              <details>
                <summary className="min-h-8 cursor-pointer rounded text-[11px] text-muted-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
                  Ver motivo
                </summary>
                <p className="mt-1 text-xs text-muted-foreground">
                  {work.reason === "outside_allowed_dates"
                    ? "Sin fechas permitidas dentro de esta semana."
                    : work.reason === "deadline_capacity_shortfall"
                      ? "No cabe todo el trabajo antes de su plazo o examen."
                      : "Queda trabajo fuera de estos siete días; no se afirma que un plazo posterior sea inviable."}
                </p>
                <p className="mt-1 text-[11px] text-muted-foreground">
                  {work.scheduled_minutes} min planificados de {work.remaining_minutes} min
                  pendientes.
                </p>
              </details>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
