import { ArrowDownRight, CalendarDays, Check, Loader2, RefreshCw, Save } from "lucide-react";
import { Button } from "@/components/ui/button";
import { formatPlanningDate } from "../civil-dates";
import { PlanDayCard } from "./PlanDayCard";
import { PlanSummary } from "./PlanSummary";
import { PlanReview, UnplannedWork } from "./PlanReview";
import { groupPlanningWarnings } from "./presentation";
import type { GeneratedPersistablePreview } from "./preview-data";

export function PlanProposalView({
  preview,
  stale,
  busy,
  onRegenerate,
  onConfigureAvailability,
  onSave,
  saving,
  saveMessage,
  saveError,
}: {
  preview: GeneratedPersistablePreview;
  stale: boolean;
  busy: boolean;
  onRegenerate: () => void;
  onConfigureAvailability: () => void;
  onSave: () => void;
  saving: boolean;
  saveMessage: string | null;
  saveError: string | null;
}) {
  const { proposal, snapshot } = preview;
  const critical = groupPlanningWarnings(proposal, snapshot).filter(
    (g) => g.severity === "warning",
  ).length;
  const empty = !snapshot.subjects.length
    ? "subjects"
    : !snapshot.tasks.length
      ? "tasks"
      : !proposal.tasks.length
        ? "done"
        : proposal.summary.known_capacity_minutes === 0
          ? "capacity"
          : null;
  return (
    <section className="min-w-0 space-y-4" aria-label="Propuesta semanal generada">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <p className="mb-1 text-[10px] font-medium uppercase tracking-widest text-muted-foreground">
            {saveMessage ? "Borrador guardado" : "Propuesta · Borrador sin guardar"}
          </p>
          <h2 className="flex items-center gap-2 text-base font-semibold">
            <CalendarDays className="size-4 text-primary" aria-hidden />
            Tu semana de estudio
          </h2>
          <p className="mt-1 text-xs text-muted-foreground">
            Del {formatPlanningDate(proposal.start_date)} al {formatPlanningDate(proposal.end_date)}
            .
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button
            type="button"
            size="sm"
            className="min-h-10 rounded-xl text-xs"
            onClick={onSave}
            disabled={busy || stale || saving || Boolean(saveMessage)}
          >
            {saving ? (
              <Loader2 className="size-3.5 animate-spin motion-reduce:animate-none" aria-hidden />
            ) : saveMessage ? (
              <Check className="size-3.5" aria-hidden />
            ) : (
              <Save className="size-3.5" aria-hidden />
            )}
            {saving ? "Guardando…" : saveMessage ? "Guardado" : "Guardar borrador"}
          </Button>
          <Button
            type="button"
            variant="outline"
            size="sm"
            className="min-h-10 rounded-xl text-xs"
            onClick={onRegenerate}
            disabled={busy}
          >
            <RefreshCw className="size-3.5" aria-hidden />
            Regenerar propuesta
          </Button>
        </div>
      </div>
      {saveMessage ? (
        <p
          role="status"
          aria-live="polite"
          className="rounded-xl bg-emerald-50 px-4 py-3 text-sm text-emerald-900 dark:bg-emerald-950/30 dark:text-emerald-200"
        >
          {saveMessage}
        </p>
      ) : saveError ? (
        <p role="alert" className="rounded-xl bg-destructive/10 px-4 py-3 text-sm text-destructive">
          {saveError}
        </p>
      ) : null}
      {stale ? (
        <div
          role="status"
          className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 dark:border-amber-900 dark:bg-amber-950/20"
        >
          <div>
            <p className="text-xs font-semibold">Esta propuesta puede estar desactualizada</p>
            <p className="mt-0.5 text-xs text-muted-foreground">
              Regenera para incluir los cambios; estas tarjetas conservan el resultado anterior.
            </p>
          </div>
          <button
            type="button"
            onClick={onRegenerate}
            disabled={busy}
            className="min-h-9 rounded px-1 text-xs font-semibold text-primary hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-50"
          >
            Actualizar semana
          </button>
        </div>
      ) : null}
      <PlanSummary summary={proposal.summary} />
      {empty ? (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-dashed border-border bg-card p-4">
          <div>
            <h3 className="text-sm font-medium">
              {empty === "subjects"
                ? "Todavía no tienes asignaturas"
                : empty === "tasks"
                  ? "Todavía no tienes tareas de estudio"
                  : empty === "done"
                    ? "Semana sin estudio pendiente"
                    : "No hay minutos disponibles"}
            </h3>
            <p className="mt-1 text-xs text-muted-foreground">
              {empty === "subjects"
                ? "Crea una asignatura y añade tus primeras tareas."
                : empty === "tasks"
                  ? "Añade una tarea con su estimación para preparar tu semana."
                  : empty === "done"
                    ? "No queda trabajo pendiente que distribuir."
                    : "Configura tu disponibilidad; los días sin definir no cuentan como tiempo libre."}
            </p>
          </div>
          {empty === "capacity" ? (
            <Button type="button" variant="outline" size="sm" onClick={onConfigureAvailability}>
              Configurar disponibilidad
            </Button>
          ) : empty !== "done" ? (
            <a
              href="/asignaturas"
              className="inline-flex min-h-10 items-center rounded-lg px-2 text-xs font-medium text-primary hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              {empty === "subjects" ? "Crear asignatura" : "Añadir tareas"}
            </a>
          ) : null}
        </div>
      ) : null}
      {critical ? (
        <a
          href="#planning-review"
          className="inline-flex min-h-9 items-center gap-1.5 rounded-md text-xs font-medium text-muted-foreground hover:text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          <span className="size-1.5 rounded-full bg-amber-500" aria-hidden />
          {critical} {critical === 1 ? "cosa que revisar" : "cosas que revisar"}
          <ArrowDownRight className="size-3.5" aria-hidden />
        </a>
      ) : null}
      <div className="grid items-start gap-4 xl:grid-cols-[minmax(0,1fr)_280px]">
        <div
          className="min-w-0 overflow-hidden rounded-2xl border border-border/80 bg-card shadow-soft"
          aria-label="Agenda de siete días"
        >
          {proposal.days.map((day) => (
            <PlanDayCard key={day.date} day={day} snapshot={snapshot} />
          ))}
        </div>
        <aside className="min-w-0 space-y-4">
          <UnplannedWork proposal={proposal} snapshot={snapshot} />
          <PlanReview
            proposal={proposal}
            snapshot={snapshot}
            onConfigureAvailability={onConfigureAvailability}
          />
        </aside>
      </div>
    </section>
  );
}
