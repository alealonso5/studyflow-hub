import { Progress } from "@/components/ui/progress";
import type { WeeklyPlanProposal } from "../engine/index";
import { formatMinutes } from "./presentation";
export function PlanSummary({ summary }: { summary: WeeklyPlanProposal["summary"] }) {
  const percent = summary.remaining_minutes
    ? Math.round((summary.scheduled_minutes / summary.remaining_minutes) * 100)
    : 0;
  return (
    <section
      aria-label="Resumen de la propuesta"
      className="rounded-2xl border border-border/80 bg-card p-4 shadow-soft sm:p-5"
    >
      <dl className="grid grid-cols-3 gap-3 sm:gap-6">
        {[
          { label: "Planificado", minutes: summary.scheduled_minutes, accent: "text-primary" },
          { label: "Trabajo pendiente", minutes: summary.remaining_minutes, accent: "" },
          {
            label: "Sin planificar",
            minutes: summary.unplanned_minutes,
            accent: summary.unplanned_minutes ? "text-amber-700 dark:text-amber-300" : "",
          },
        ].map((item) => (
          <div key={item.label} className="min-w-0">
            <dt className="text-[11px] font-medium text-muted-foreground sm:text-xs">
              {item.label}
            </dt>
            <dd
              className={
                "mt-1.5 text-lg font-semibold tracking-tight tabular-nums sm:text-2xl " +
                item.accent
              }
              aria-label={item.minutes + " minutos " + item.label.toLowerCase()}
            >
              {formatMinutes(item.minutes)}
            </dd>
          </div>
        ))}
      </dl>
      <div className="mt-4 flex flex-wrap items-center gap-x-4 gap-y-2 border-t border-border/60 pt-3">
        <div className="flex min-w-0 flex-1 items-center gap-3">
          <Progress
            className="h-1.5 min-w-12 max-w-48"
            value={percent}
            aria-valuenow={percent}
            aria-valuemin={0}
            aria-valuemax={100}
            aria-label="Cobertura de la propuesta"
          />
          <span className="text-xs text-muted-foreground">
            <strong className="font-semibold text-foreground">{percent}%</strong> de cobertura
          </span>
        </div>
        <p className="text-[11px] text-muted-foreground">Planificado, no estudiado.</p>
      </div>
      <p className="mt-2 text-[11px] text-muted-foreground">
        Capacidad conocida:{" "}
        <span aria-label={summary.known_capacity_minutes + " minutos de capacidad"}>
          {formatMinutes(summary.known_capacity_minutes)}
        </span>
        <span aria-hidden> · </span>
        {summary.undefined_days}{" "}
        {summary.undefined_days === 1 ? "día sin definir" : "días sin definir"}
      </p>
    </section>
  );
}
