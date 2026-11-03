import { AlertTriangle, CalendarDays, ChevronDown, Info } from "lucide-react";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible";
import { Progress } from "@/components/ui/progress";
import { formatPlanningDate } from "../civil-dates";
import { PlanningEmpty } from "../components/PlanningFeedback";
import type { PlanningWarning } from "../engine";
import { PlanDayCard } from "./PlanDayCard";
import type { GeneratedPlanningPreview } from "./preview-data";

export function PlanProposalView({
  preview,
  stale,
  busy,
  onRegenerate,
}: {
  preview: GeneratedPlanningPreview;
  stale: boolean;
  busy: boolean;
  onRegenerate: () => void;
}) {
  const { proposal, snapshot } = preview;
  const summary = proposal.summary;
  const percent = summary.remaining_minutes
    ? Math.round((summary.scheduled_minutes / summary.remaining_minutes) * 100)
    : 0;
  const important = proposal.warnings.filter((warning) => warning.severity === "warning");
  const information = proposal.warnings.filter((warning) => warning.severity === "info");
  const taskName = (id?: string) => snapshot.tasks.find((task) => task.id === id)?.title;
  function warningList(warnings: PlanningWarning[]) {
    return (
      <ul className="space-y-3 text-sm">
        {warnings.map((warning, index) => (
          <li key={index} className="break-words">
            {taskName(warning.task_id) ? (
              <span className="font-semibold">{taskName(warning.task_id)}: </span>
            ) : null}
            {warning.message}
          </li>
        ))}
      </ul>
    );
  }
  return (
    <section className="min-w-0 space-y-6" aria-label="Propuesta semanal generada">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <Badge variant="outline">Propuesta temporal · No guardada</Badge>
          <h2 className="mt-2 flex items-center gap-2 text-lg font-bold">
            <CalendarDays className="size-5 shrink-0 text-primary" />
            Tu propuesta de siete días
          </h2>
          <p className="mt-1 text-sm text-muted-foreground">
            Del {formatPlanningDate(proposal.start_date)} al {formatPlanningDate(proposal.end_date)}
            .
          </p>
        </div>
        <Button
          type="button"
          variant="outline"
          className="rounded-xl"
          disabled={busy}
          onClick={onRegenerate}
        >
          Regenerar propuesta
        </Button>
      </div>
      {stale ? (
        <Alert variant="destructive" role="status" className="rounded-2xl">
          <AlertTriangle className="size-4" />
          <AlertTitle>Esta propuesta puede estar desactualizada</AlertTitle>
          <AlertDescription>
            La fecha, los datos o la sesión de consulta han cambiado. Regenera para obtener una
            propuesta actualizada; estas tarjetas conservan el resultado anterior.
          </AlertDescription>
        </Alert>
      ) : (
        <p role="status" className="text-sm text-success">
          Propuesta generada con los datos leídos al pulsar Generar mi plan. No se actualiza
          automáticamente.
        </p>
      )}
      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-5">
        {[
          ["Estudio pendiente", summary.remaining_minutes + " min"],
          ["Planificado", summary.scheduled_minutes + " min"],
          ["Sin planificar", summary.unplanned_minutes + " min"],
          ["Capacidad conocida", summary.known_capacity_minutes + " min"],
          ["Días sin definir", String(summary.undefined_days)],
        ].map(([label, value]) => (
          <div
            key={label}
            className="min-w-0 rounded-2xl bg-card p-4 shadow-card ring-1 ring-border"
          >
            <p className="text-xs font-medium text-muted-foreground">{label}</p>
            <p className="mt-2 break-words text-xl font-bold">{value}</p>
          </div>
        ))}
      </div>
      <div className="space-y-2 rounded-2xl bg-muted/30 p-4">
        <div className="flex flex-wrap justify-between gap-2 text-xs text-muted-foreground">
          <span>Cobertura del trabajo pendiente</span>
          <span>{percent}% planificado</span>
        </div>
        <Progress
          value={percent}
          aria-valuenow={percent}
          aria-valuemin={0}
          aria-valuemax={100}
          aria-label="Cobertura de la propuesta"
        />
        <p className="text-xs text-muted-foreground">
          Son minutos propuestos, no tiempo realmente estudiado ni progreso completado.
        </p>
      </div>
      {snapshot.subjects.length === 0 ? (
        <PlanningEmpty>
          Todavía no tienes asignaturas.{" "}
          <a className="font-semibold text-primary underline" href="/asignaturas">
            Crea una asignatura
          </a>{" "}
          para organizar tus tareas.
        </PlanningEmpty>
      ) : snapshot.tasks.length === 0 ? (
        <PlanningEmpty>
          Todavía no tienes tareas de estudio.{" "}
          <a className="font-semibold text-primary underline" href="/asignaturas">
            Añade tareas desde una asignatura
          </a>{" "}
          y vuelve a generar.
        </PlanningEmpty>
      ) : proposal.tasks.length === 0 ? (
        <PlanningEmpty>
          No hay trabajo pendiente: las tareas están completadas, canceladas o ya tienen todo el
          tiempo estimado registrado.
        </PlanningEmpty>
      ) : null}
      {summary.remaining_minutes > 0 && summary.known_capacity_minutes === 0 ? (
        <PlanningEmpty>
          No hay minutos disponibles en estas fechas. Revisa Tu disponibilidad y regenera; los días
          sin definir no se consideran tiempo libre.
        </PlanningEmpty>
      ) : null}
      {important.length ? (
        <Alert variant="destructive" className="rounded-2xl">
          <AlertTriangle className="size-4" />
          <AlertTitle>Advertencias importantes ({important.length})</AlertTitle>
          <AlertDescription className="mt-3">{warningList(important)}</AlertDescription>
        </Alert>
      ) : null}
      {information.length ? (
        <Collapsible className="rounded-2xl border border-border bg-secondary/30 p-4">
          <CollapsibleTrigger asChild>
            <Button
              type="button"
              variant="ghost"
              className="h-auto max-w-full justify-start whitespace-normal text-left"
            >
              <Info className="size-4 shrink-0" />
              Información adicional ({information.length})
              <ChevronDown className="size-4 shrink-0" />
            </Button>
          </CollapsibleTrigger>
          <CollapsibleContent className="pt-3 text-muted-foreground">
            {warningList(information)}
          </CollapsibleContent>
        </Collapsible>
      ) : null}
      <div className="grid items-start gap-5 lg:grid-cols-2">
        {proposal.days.map((day) => (
          <PlanDayCard key={day.date} day={day} snapshot={snapshot} />
        ))}
      </div>
      {proposal.unplanned.length ? (
        <section className="space-y-3" aria-label="Trabajo sin planificar">
          <h2 className="text-lg font-bold">Trabajo que queda sin planificar</h2>
          <ul className="grid gap-3 sm:grid-cols-2">
            {proposal.unplanned.map((work) => (
              <li
                key={work.task_id}
                className="space-y-2 rounded-2xl border border-border bg-card p-4"
              >
                <p className="break-words text-xs font-semibold text-muted-foreground">
                  {snapshot.subjects.find((subject) => subject.id === work.subject_id)?.name ??
                    "Asignatura no disponible"}
                </p>
                <h3 className="break-words font-semibold">
                  {taskName(work.task_id) ?? "Tarea no disponible"}
                </h3>
                <p className="text-sm font-semibold">{work.unplanned_minutes} min sin planificar</p>
                <p className="text-xs text-muted-foreground">
                  {work.scheduled_minutes} min planificados de {work.remaining_minutes} min
                  pendientes.
                </p>
                <p className="text-xs text-muted-foreground">
                  {work.reason === "outside_allowed_dates"
                    ? "No quedan fechas permitidas dentro de este horizonte."
                    : work.reason === "deadline_capacity_shortfall"
                      ? "No cabe todo el trabajo antes de su plazo o examen."
                      : "Queda trabajo fuera de la capacidad de estos siete días; no se afirma que un plazo posterior sea inviable."}
                </p>
              </li>
            ))}
          </ul>
        </section>
      ) : null}
    </section>
  );
}
