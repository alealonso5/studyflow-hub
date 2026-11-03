import { BookOpen, ChevronDown, Clock3, Info } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible";
import { formatPlanningDate } from "../civil-dates";
import { isoDays } from "../../availability/form-inputs";
import type { PlannedDay } from "../engine";
import type { PlanningSnapshot } from "./preview-data";

export function PlanDayCard({ day, snapshot }: { day: PlannedDay; snapshot: PlanningSnapshot }) {
  const status =
    day.available_minutes === null
      ? "Sin disponibilidad configurada"
      : day.available_minutes === 0
        ? "Sin estudio"
        : day.blocks.length
          ? "Estudio propuesto"
          : "Tiempo disponible";
  return (
    <article
      className="min-w-0 overflow-hidden rounded-3xl bg-card shadow-card ring-1 ring-border"
      aria-label={isoDays[day.iso_weekday - 1].label + " " + formatPlanningDate(day.date)}
    >
      <div className="space-y-3 border-b border-border bg-muted/20 p-5">
        <div className="flex flex-wrap items-start justify-between gap-2">
          <div>
            <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
              {isoDays[day.iso_weekday - 1].label}
            </p>
            <h3 className="mt-1 font-bold">
              <time dateTime={day.date}>{formatPlanningDate(day.date)}</time>
            </h3>
          </div>
          <Badge
            variant={day.blocks.length ? "default" : "secondary"}
            className="max-w-full whitespace-normal"
          >
            {status}
          </Badge>
        </div>
        <dl className="grid grid-cols-3 gap-2 text-sm">
          <div>
            <dt className="text-xs text-muted-foreground">Disponibles</dt>
            <dd className="break-words font-semibold">
              {day.available_minutes === null ? "Sin definir" : day.available_minutes + " min"}
            </dd>
          </div>
          <div>
            <dt className="text-xs text-muted-foreground">Planificados</dt>
            <dd className="break-words font-semibold">{day.allocated_minutes} min</dd>
          </div>
          <div>
            <dt className="text-xs text-muted-foreground">Libres</dt>
            <dd className="break-words font-semibold">
              {day.unallocated_minutes === null ? "Sin definir" : day.unallocated_minutes + " min"}
            </dd>
          </div>
        </dl>
        <p className="text-xs text-muted-foreground">
          {day.capacity_source === "override"
            ? "Disponibilidad de una excepción para esta fecha."
            : day.capacity_source === "weekly"
              ? "Disponibilidad de tu semana habitual."
              : "No se ha supuesto tiempo libre para este día."}
        </p>
      </div>
      {day.blocks.length ? (
        <ol className="space-y-3 p-4">
          {day.blocks.map((block) => {
            const subject = snapshot.subjects.find((row) => row.id === block.subject_id);
            const task = snapshot.tasks.find((row) => row.id === block.task_id);
            const topic = snapshot.topics.find((row) => row.id === block.topic_id);
            const accent =
              subject && /^#(?:[0-9a-f]{3}|[0-9a-f]{6})$/i.test(subject.color)
                ? subject.color
                : undefined;
            return (
              <li
                key={block.id}
                className="min-w-0 space-y-3 rounded-2xl border border-l-4 border-border border-l-primary bg-background/70 p-4"
                style={accent ? { borderLeftColor: accent } : undefined}
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="flex min-w-0 items-center gap-2 text-xs font-semibold text-muted-foreground">
                    <BookOpen className="size-3.5 shrink-0" />
                    <span className="break-words">
                      {subject?.name ?? "Asignatura no disponible"}
                    </span>
                  </span>
                  <span className="flex shrink-0 items-center gap-1 text-sm font-semibold">
                    <Clock3 className="size-3.5" />
                    {block.minutes} min
                  </span>
                </div>
                <h4 className="break-words font-semibold">
                  {task?.title ?? "Tarea no disponible"}
                </h4>
                {topic ? (
                  <p className="break-words text-xs text-muted-foreground">Tema: {topic.title}</p>
                ) : null}
                <p className="text-xs text-muted-foreground">
                  Prioridad:{" "}
                  {new Intl.NumberFormat("es", { maximumFractionDigits: 6 }).format(
                    block.priority.score,
                  )}
                  /100
                </p>
                <Collapsible>
                  <CollapsibleTrigger asChild>
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      className="h-auto max-w-full justify-start whitespace-normal px-0 text-left text-xs"
                    >
                      <Info className="size-3.5 shrink-0" />
                      Por qué se recomienda
                      <ChevronDown className="size-3.5 shrink-0" />
                    </Button>
                  </CollapsibleTrigger>
                  <CollapsibleContent>
                    <ul className="mt-2 space-y-2 border-t border-border pt-3 text-xs text-muted-foreground">
                      {block.explanation.map((message, index) => (
                        <li key={index} className="break-words">
                          {message}
                        </li>
                      ))}
                    </ul>
                  </CollapsibleContent>
                </Collapsible>
              </li>
            );
          })}
        </ol>
      ) : (
        <p className="p-5 text-sm text-muted-foreground">
          {day.available_minutes === null
            ? "Configura este día en Tu disponibilidad para poder utilizarlo al regenerar."
            : day.available_minutes === 0
              ? "No se propone trabajo en un día con cero minutos."
              : "Hay tiempo libre, pero el motor no ha asignado tareas para esta fecha."}
        </p>
      )}
    </article>
  );
}
