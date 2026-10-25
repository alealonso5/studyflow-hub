import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState, type FormEvent } from "react";
import { Edit3, Loader2, Plus, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { formatPlanningDate } from "../planning/civil-dates";
import {
  ConfirmPlanningDelete,
  PlanningEmpty,
  PlanningError,
  PlanningField,
  PlanningLoading,
  PlanningNotice,
} from "../planning/components/PlanningFeedback";
import { getFormErrors } from "../planning/form-inputs";
import { deleteAvailabilityOverride, setAvailabilityOverride } from "./availability.api";
import { formatAvailableMinutes, getMonthRange, parseOverrideForm } from "./form-inputs";
import { availabilityMutationKey, availabilityOverridesQueryOptions } from "./query-options";
import type { AvailabilityOverride, SetAvailabilityOverrideInput } from "./types";

export function AvailabilityExceptions({
  userId,
  today,
  busy,
}: {
  userId: string;
  today: string;
  busy: boolean;
}) {
  const client = useQueryClient();
  const [month, setMonth] = useState(today.slice(0, 7));
  let range: { start: string; end: string } | null = null;
  try {
    range = getMonthRange(month);
  } catch {
    /* An incomplete month does not launch a query. */
  }
  const options = availabilityOverridesQueryOptions(
    userId,
    range?.start ?? "0001-01-01",
    range?.end ?? "0001-01-01",
  );
  const query = useQuery({ ...options, enabled: Boolean(range && userId) });
  const rows = (query.data ?? [])
    .filter(
      (row) =>
        row.user_id === userId &&
        range &&
        row.availability_date >= range.start &&
        row.availability_date <= range.end,
    )
    .sort((a, b) => a.availability_date.localeCompare(b.availability_date));
  const [editor, setEditor] = useState<{ editing: boolean; date: string; minutes: string } | null>(
    null,
  );
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [deleting, setDeleting] = useState<AvailabilityOverride | null>(null);
  const [notice, setNotice] = useState("");
  const refresh = () => client.invalidateQueries({ queryKey: ["availability-overrides", userId] });
  const mutationKey = availabilityMutationKey(userId);
  const save = useMutation({
    mutationKey,
    mutationFn: (input: SetAvailabilityOverrideInput) => setAvailabilityOverride(userId, input),
    onSuccess: (_row, input) => {
      setEditor(null);
      setMonth(input.availability_date.slice(0, 7));
      setNotice("Excepción guardada. La semana habitual no ha cambiado.");
    },
    onSettled: refresh,
  });
  const remove = useMutation({
    mutationKey,
    mutationFn: (date: string) => deleteAvailabilityOverride(userId, date),
    onSuccess: () => {
      setDeleting(null);
      setNotice(
        "Excepción eliminada. Vuelve a aplicarse la semana habitual; si el día no está definido, seguirá sin definir.",
      );
    },
    onSettled: refresh,
  });
  const locked = busy || save.isPending || remove.isPending;
  function edit(row?: AvailabilityOverride) {
    save.reset();
    remove.reset();
    setErrors({});
    setNotice("");
    setEditor({
      editing: Boolean(row),
      date: row?.availability_date ?? (today.startsWith(month) ? today : (range?.start ?? "")),
      minutes: row?.available_minutes.toString() ?? "",
    });
  }
  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!editor || locked) return;
    const parsed = parseOverrideForm(editor.date, editor.minutes);
    if (!parsed.success) {
      setErrors(getFormErrors(parsed.error));
      return;
    }
    setErrors({});
    save.mutate(parsed.data);
  }
  return (
    <section className="min-w-0 space-y-4" aria-label="Excepciones por fecha">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <PlanningField
          id="availability-month"
          label="Mes de las excepciones"
          error={!range ? "Selecciona un mes válido." : undefined}
        >
          <Input
            id="availability-month"
            type="month"
            min="0001-01"
            max="9999-12"
            value={month}
            disabled={locked || Boolean(editor)}
            onChange={(event) => setMonth(event.target.value)}
            aria-invalid={!range}
            aria-describedby={!range ? "availability-month-error" : undefined}
          />
        </PlanningField>
        <Button
          type="button"
          size="sm"
          className="rounded-xl"
          disabled={locked || Boolean(editor) || !range || !query.isSuccess}
          onClick={() => edit()}
        >
          <Plus />
          Nueva excepción
        </Button>
      </div>
      <p className="text-sm text-muted-foreground">
        Una excepción sustituye solo esa fecha, también con 0 minutos. Selecciona otro mes para
        consultar fechas pasadas o futuras.
      </p>
      <PlanningNotice message={notice} />
      {range && query.isPending ? (
        <PlanningLoading />
      ) : range && query.isError ? (
        <PlanningError
          message={query.error.message}
          onRetry={() => {
            void query.refetch();
          }}
        />
      ) : null}
      {editor ? (
        <form
          noValidate
          onSubmit={submit}
          className="space-y-4 rounded-2xl border border-border bg-muted/20 p-4"
        >
          <h3 className="font-semibold">
            {editor.editing ? "Editar excepción" : "Nueva excepción"}
          </h3>
          {save.isError ? <PlanningError message={save.error.message} /> : null}
          <fieldset disabled={locked} className="min-w-0 space-y-4">
            <PlanningField
              id="availability-date"
              label="Fecha de la excepción"
              error={errors.availability_date}
              hint={
                editor.editing
                  ? "Para usar otra fecha, crea otra excepción y elimina esta si ya no la necesitas."
                  : undefined
              }
            >
              <Input
                autoFocus={!editor.editing}
                id="availability-date"
                type="date"
                min="0001-01-01"
                max="9999-12-31"
                value={editor.date}
                readOnly={editor.editing}
                onChange={(event) => {
                  setEditor({ ...editor, date: event.target.value });
                  setErrors((old) => ({ ...old, availability_date: "" }));
                }}
                aria-invalid={Boolean(errors.availability_date)}
                aria-describedby={
                  [
                    editor.editing ? "availability-date-hint" : "",
                    errors.availability_date ? "availability-date-error" : "",
                  ]
                    .filter(Boolean)
                    .join(" ") || undefined
                }
              />
            </PlanningField>
            <PlanningField
              id="exception-minutes"
              label="Minutos para esta fecha"
              error={errors.available_minutes}
              hint="Entre 0 y 1440 minutos enteros; 0 significa sin estudio."
            >
              <Input
                autoFocus={editor.editing}
                id="exception-minutes"
                type="number"
                min={0}
                max={1440}
                step={1}
                value={editor.minutes}
                onChange={(event) => {
                  setEditor({ ...editor, minutes: event.target.value });
                  setErrors((old) => ({ ...old, available_minutes: "" }));
                }}
                aria-invalid={Boolean(errors.available_minutes)}
                aria-describedby={
                  "exception-minutes-hint" +
                  (errors.available_minutes ? " exception-minutes-error" : "")
                }
              />
            </PlanningField>
            <p className="text-xs text-muted-foreground">
              Solo hay una excepción por fecha. Guardar crea o sustituye los minutos de esa fecha,
              sin sumar ni duplicar.
            </p>
            <div className="flex flex-wrap justify-end gap-2">
              <Button
                type="button"
                variant="outline"
                onClick={() => {
                  setEditor(null);
                  save.reset();
                  setErrors({});
                }}
              >
                Cancelar
              </Button>
              <Button type="submit">
                {save.isPending ? <Loader2 className="animate-spin" /> : null}Guardar excepción
              </Button>
            </div>
          </fieldset>
        </form>
      ) : null}
      {range && query.isSuccess && !locked && rows.length === 0 ? (
        <PlanningEmpty>
          No hay excepciones en este mes. Añade una fecha si tu disponibilidad cambia respecto a la
          semana habitual.
        </PlanningEmpty>
      ) : null}
      {range && query.isSuccess ? (
        <ul className="space-y-3">
          {rows.map((row) => (
            <li
              key={row.id}
              className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-border bg-card p-4"
            >
              <div>
                <h3 className="font-semibold">
                  <time dateTime={row.availability_date}>
                    {formatPlanningDate(row.availability_date)}
                  </time>
                </h3>
                <p className="text-sm text-muted-foreground">
                  {formatAvailableMinutes(row.available_minutes)}
                </p>
              </div>
              <div className="flex gap-1">
                <Button
                  type="button"
                  size="icon"
                  variant="ghost"
                  aria-label={"Editar excepción " + formatPlanningDate(row.availability_date)}
                  disabled={locked || Boolean(editor)}
                  onClick={() => edit(row)}
                >
                  <Edit3 />
                </Button>
                <Button
                  type="button"
                  size="icon"
                  variant="ghost"
                  aria-label={"Eliminar excepción " + formatPlanningDate(row.availability_date)}
                  disabled={locked || Boolean(editor)}
                  onClick={() => {
                    remove.reset();
                    setDeleting(row);
                    setNotice("");
                  }}
                >
                  <Trash2 />
                </Button>
              </div>
            </li>
          ))}
        </ul>
      ) : null}
      <ConfirmPlanningDelete
        name={deleting ? "Excepción del " + formatPlanningDate(deleting.availability_date) : null}
        busy={locked}
        error={remove.isError ? remove.error.message : null}
        description="Se recuperará la disponibilidad semanal de ese día. Si no está configurada, quedará sin definir. La semana habitual no se modificará."
        onCancel={() => {
          setDeleting(null);
          remove.reset();
        }}
        onConfirm={() => {
          if (deleting && !locked) remove.mutate(deleting.availability_date);
        }}
      />
    </section>
  );
}
