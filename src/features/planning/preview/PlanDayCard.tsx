import { ChevronDown, Clock3 } from "lucide-react";
import { isoDays } from "../../availability/form-inputs";
import { formatPlanningDate } from "../civil-dates";
import type { PlannedDay } from "../engine/index";
import type { PlanningSnapshot } from "./preview-data";
import { displayText, formatMinutes, priorityLabel } from "./presentation";
import { BlockExplanation } from "./BlockExplanation";

export function PlanDayCard({ day, snapshot }: { day: PlannedDay; snapshot: PlanningSnapshot }) {
  const dayName = isoDays[day.iso_weekday - 1].label;
  const emptyLabel =
    day.available_minutes === null
      ? "Sin disponibilidad configurada"
      : day.available_minutes === 0
        ? "Sin estudio"
        : "Tiempo disponible";
  return (
    <article
      className="min-w-0 border-b border-border/70 last:border-b-0 md:grid md:grid-cols-[116px_minmax(0,1fr)]"
      aria-label={dayName + " " + formatPlanningDate(day.date)}
    >
      <header className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1 px-4 pt-4 md:block md:space-y-1.5 md:border-r md:border-border/50 md:py-4">
        <div>
          <h3 className="text-sm font-semibold">{dayName}</h3>
          <time className="text-xs text-muted-foreground" dateTime={day.date}>
            {formatPlanningDate(day.date)}
          </time>
        </div>
        {day.blocks.length ? (
          <p
            className="flex items-center gap-1 text-xs font-medium text-primary"
            aria-label={day.allocated_minutes + " minutos planificados"}
          >
            <Clock3 className="size-3" aria-hidden />
            {formatMinutes(day.allocated_minutes)}
          </p>
        ) : null}
      </header>
      <div
        className={
          "min-w-0 px-4 pb-3 pt-2 md:py-3 " +
          (!day.blocks.length ? "flex flex-wrap items-center justify-between gap-x-2" : "")
        }
      >
        {day.blocks.length ? (
          <ol className="grid items-start gap-2.5 lg:grid-cols-2">
            {day.blocks.map((block) => {
              const subject = snapshot.subjects.find((row) => row.id === block.subject_id);
              const task = snapshot.tasks.find((row) => row.id === block.task_id);
              const accent =
                subject && /^#(?:[0-9a-f]{3}|[0-9a-f]{6})$/i.test(subject.color)
                  ? subject.color
                  : undefined;
              const priority = priorityLabel(block.priority.score);
              return (
                <li
                  key={block.id}
                  data-planning-block="true"
                  className="min-w-0 rounded-xl border border-border/70 border-l-[3px] border-l-primary bg-muted/20 px-3 pt-2.5 shadow-[0_1px_2px_0_#00000003] transition-colors hover:bg-muted/40 motion-reduce:transition-none"
                  style={accent ? { borderLeftColor: accent } : undefined}
                >
                  <div className="flex items-start justify-between gap-2">
                    <p className="min-w-0 text-[11px] font-medium text-muted-foreground [overflow-wrap:anywhere]">
                      {displayText(subject?.name ?? "Asignatura no disponible")}
                    </p>
                    <span className="shrink-0 text-xs font-semibold tabular-nums">
                      {block.minutes} min
                    </span>
                  </div>
                  <h4 className="mt-1 text-[13px] font-semibold leading-snug [overflow-wrap:anywhere]">
                    {displayText(task?.title ?? "Tarea no disponible")}
                  </h4>
                  <span
                    className="mt-2 inline-flex items-center gap-1.5 text-[10px] font-medium text-muted-foreground"
                    aria-label={priority.full}
                  >
                    <span className="inline-flex h-3 items-end gap-0.5" aria-hidden>
                      {[1, 2, 3].map((bar) => (
                        <span
                          key={bar}
                          className={
                            "w-[3px] rounded-sm " +
                            (bar <= priority.bars ? "bg-primary/80" : "bg-border")
                          }
                          style={{ height: bar * 3 + 2 }}
                        />
                      ))}
                    </span>
                    {priority.label}
                  </span>
                  <BlockExplanation block={block} snapshot={snapshot} />
                </li>
              );
            })}
          </ol>
        ) : (
          <p className="py-1 text-sm text-muted-foreground">
            {emptyLabel}
            {day.available_minutes !== null ? (
              <span className="ml-1 text-xs text-muted-foreground/80">
                · {day.available_minutes === 0 ? "0 min" : "Sin estudio programado"}
              </span>
            ) : null}
          </p>
        )}
        <details className="group/capacity mt-1 text-[11px] text-muted-foreground">
          <summary className="inline-flex min-h-8 cursor-pointer list-none items-center gap-1 rounded focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring [&::-webkit-details-marker]:hidden">
            {!day.blocks.length
              ? "Detalles"
              : day.available_minutes === null
                ? "Disponibilidad sin definir"
                : day.available_minutes + " min disponibles"}
            <ChevronDown
              aria-hidden
              className="size-3 transition-transform group-open/capacity:rotate-180 motion-reduce:transition-none"
            />
          </summary>
          <dl className="mb-2 flex flex-wrap gap-x-4 gap-y-1">
            <div>
              <dt className="inline">Disponibles: </dt>
              <dd className="inline">
                {day.available_minutes === null ? "Sin definir" : day.available_minutes + " min"}
              </dd>
            </div>
            <div>
              <dt className="inline">Planificados: </dt>
              <dd className="inline">{day.allocated_minutes} min</dd>
            </div>
            <div>
              <dt className="inline">Libres: </dt>
              <dd className="inline">
                {day.unallocated_minutes === null
                  ? "Sin definir"
                  : day.unallocated_minutes + " min"}
              </dd>
            </div>
          </dl>
          <p className="mb-2">
            {day.capacity_source === "override"
              ? "Disponibilidad de una excepción para esta fecha."
              : day.capacity_source === "weekly"
                ? "Disponibilidad de tu semana habitual."
                : "No se ha supuesto tiempo libre para este día."}
          </p>
        </details>
      </div>
    </article>
  );
}
