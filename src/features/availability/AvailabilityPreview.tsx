import { useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { formatPlanningDate } from "../planning/civil-dates";
import {
  PlanningError,
  PlanningField,
  PlanningLoading,
} from "../planning/components/PlanningFeedback";
import { formatAvailableMinutes, isoDays } from "./form-inputs";
import { addCivilDays, getSevenDayAvailability } from "./helpers";
import { availabilityOverridesQueryOptions, weeklyAvailabilityQueryOptions } from "./query-options";

export function AvailabilityPreview({
  userId,
  today,
  busy,
}: {
  userId: string;
  today: string;
  busy: boolean;
}) {
  const [start, setStart] = useState(today);
  let end: string | null = null;
  try {
    end = addCivilDays(start, 6);
  } catch {
    /* Invalid date/range stays a form error. */
  }
  const weeklyQuery = useQuery(weeklyAvailabilityQueryOptions(userId));
  const overridesQuery = useQuery({
    ...availabilityOverridesQueryOptions(userId, end ? start : "0001-01-01", end ?? "0001-01-01"),
    enabled: Boolean(end && userId),
  });
  const ready = Boolean(end && weeklyQuery.isSuccess && overridesQuery.isSuccess);
  const days = ready
    ? getSevenDayAvailability(
        start,
        (weeklyQuery.data ?? []).filter((row) => row.user_id === userId),
        (overridesQuery.data ?? []).filter((row) => row.user_id === userId),
      )
    : [];
  const error = weeklyQuery.error ?? overridesQuery.error;
  const total = days.reduce((sum, row) => sum + (row.available_minutes ?? 0), 0);
  return (
    <section
      className="space-y-4 border-t border-border pt-5"
      aria-label="Disponibilidad efectiva de siete días"
    >
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h3 className="font-semibold">Tu disponibilidad en siete días</h3>
          <p className="mt-1 text-sm text-muted-foreground">
            Cada excepción tiene prioridad sobre tu semana habitual.
          </p>
        </div>
        <PlanningField
          id="availability-start"
          label="Fecha inicial"
          error={
            !end
              ? "Elige una fecha válida que permita mostrar siete días, hasta el 25/12/9999."
              : undefined
          }
        >
          <Input
            id="availability-start"
            type="date"
            min="0001-01-01"
            max="9999-12-25"
            value={start}
            disabled={busy}
            onChange={(event) => setStart(event.target.value)}
            aria-invalid={!end}
            aria-describedby={!end ? "availability-start-error" : undefined}
          />
        </PlanningField>
      </div>
      {end && error ? (
        <PlanningError
          message={error.message}
          onRetry={() => {
            void weeklyQuery.refetch();
            void overridesQuery.refetch();
          }}
        />
      ) : end && (weeklyQuery.isPending || overridesQuery.isPending) ? (
        <PlanningLoading />
      ) : null}
      {ready ? (
        <>
          <p role="status" className="text-sm text-muted-foreground">
            Total definido en estas fechas: {formatAvailableMinutes(total, false)}.{" "}
            {days.filter((day) => day.source === "undefined").length} días sin definir; no se asume
            tiempo libre para ellos.
          </p>
          <ul className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
            {days.map((day) => (
              <li
                key={day.date}
                className="space-y-2 rounded-2xl border border-border bg-muted/20 p-3"
              >
                <h4 className="text-sm font-semibold">
                  {isoDays[day.iso_weekday - 1].label} ·{" "}
                  <time dateTime={day.date}>{formatPlanningDate(day.date)}</time>
                </h4>
                <p className="font-semibold">{formatAvailableMinutes(day.available_minutes)}</p>
                <Badge variant={day.source === "override" ? "default" : "secondary"}>
                  {day.source === "override"
                    ? "Excepción"
                    : day.source === "weekly"
                      ? "Semana habitual"
                      : "Sin definir"}
                </Badge>
              </li>
            ))}
          </ul>
        </>
      ) : null}
    </section>
  );
}
