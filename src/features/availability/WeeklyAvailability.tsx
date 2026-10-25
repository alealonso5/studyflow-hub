import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState, type FormEvent } from "react";
import { Edit3, Loader2, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  ConfirmPlanningDelete,
  PlanningEmpty,
  PlanningError,
  PlanningField,
  PlanningLoading,
  PlanningNotice,
} from "../planning/components/PlanningFeedback";
import { deleteStudyAvailability, setStudyAvailability } from "./availability.api";
import { formatAvailableMinutes, isoDays, parseWeeklyAvailabilityForm } from "./form-inputs";
import { availabilityMutationKey, weeklyAvailabilityQueryOptions } from "./query-options";
import type { IsoWeekday, SetStudyAvailabilityInput, StudyAvailability } from "./types";

export function WeeklyAvailability({ userId, busy }: { userId: string; busy: boolean }) {
  const client = useQueryClient();
  const options = weeklyAvailabilityQueryOptions(userId);
  const query = useQuery(options);
  const rows = (query.data ?? []).filter((row) => row.user_id === userId);
  const [editor, setEditor] = useState<{ day: IsoWeekday; minutes: string } | null>(null);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [deleting, setDeleting] = useState<StudyAvailability | null>(null);
  const mutationKey = availabilityMutationKey(userId);
  const refresh = () => client.invalidateQueries({ queryKey: options.queryKey });
  const save = useMutation({
    mutationKey,
    mutationFn: (input: SetStudyAvailabilityInput) => setStudyAvailability(userId, input),
    onSuccess: () => {
      setEditor(null);
      setNotice("Día guardado. Los demás días no han cambiado.");
    },
    onSettled: refresh,
  });
  const remove = useMutation({
    mutationKey,
    mutationFn: (day: IsoWeekday) => deleteStudyAvailability(userId, day),
    onSuccess: () => {
      setDeleting(null);
      setNotice("Día sin definir. Sus excepciones por fecha se conservan.");
    },
    onSettled: refresh,
  });
  const locked = busy || save.isPending || remove.isPending;
  function edit(day: IsoWeekday) {
    setEditor({
      day,
      minutes: rows.find((row) => row.iso_weekday === day)?.available_minutes.toString() ?? "",
    });
    setError("");
    setNotice("");
    save.reset();
    remove.reset();
  }
  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!editor || locked) return;
    const parsed = parseWeeklyAvailabilityForm(editor.day, editor.minutes);
    if (!parsed.success) {
      setError(parsed.error.issues[0].message);
      return;
    }
    setError("");
    save.mutate(parsed.data);
  }
  return (
    <section className="min-w-0 space-y-4" aria-label="Disponibilidad semanal">
      <p className="text-sm text-muted-foreground">
        Guarda cada día por separado. Introduce minutos exactos: 60 min = 1 hora. Cero significa que
        ese día no estudias.
      </p>
      <PlanningNotice message={notice} />
      {query.isPending ? (
        <PlanningLoading />
      ) : query.isError ? (
        <PlanningError
          message={query.error.message}
          onRetry={() => {
            void query.refetch();
          }}
        />
      ) : (
        <>
          <div className="rounded-2xl bg-primary-soft p-4">
            <p className="font-semibold">
              Total semanal guardado:{" "}
              {formatAvailableMinutes(
                rows.reduce((total, row) => total + row.available_minutes, 0),
                false,
              )}
            </p>
            <p className="mt-1 text-xs text-muted-foreground">
              {rows.length}/7 días definidos. El total suma solo días definidos, sin excepciones por
              fecha.
            </p>
          </div>
          {rows.length === 0 ? (
            <PlanningEmpty>
              Aún no has configurado tu semana. Pulsa Configurar en un día; los demás seguirán sin
              definir.
            </PlanningEmpty>
          ) : null}
          {save.isError ? <PlanningError message={save.error.message} /> : null}
          <ul className="divide-y divide-border rounded-2xl border border-border bg-card">
            {isoDays.map(({ value, label }) => {
              const row = rows.find((item) => item.iso_weekday === value);
              const editing = editor?.day === value;
              const inputId = "availability-minutes-" + value;
              return (
                <li key={value} className="space-y-3 p-4">
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div>
                      <h3 className="text-sm font-semibold">{label}</h3>
                      <p className="text-sm text-muted-foreground">
                        {formatAvailableMinutes(row?.available_minutes ?? null)}
                      </p>
                    </div>
                    <div className="flex gap-1">
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        className="rounded-xl"
                        disabled={locked || Boolean(editor)}
                        onClick={() => edit(value)}
                        aria-label={(row ? "Editar " : "Configurar ") + label.toLowerCase()}
                      >
                        <Edit3 />
                        {row ? "Editar" : "Configurar"}
                      </Button>
                      {row ? (
                        <Button
                          type="button"
                          size="icon"
                          variant="ghost"
                          aria-label={"Dejar sin definir " + label.toLowerCase()}
                          disabled={locked || Boolean(editor)}
                          onClick={() => {
                            setDeleting(row);
                            remove.reset();
                            setNotice("");
                          }}
                        >
                          <Trash2 />
                        </Button>
                      ) : null}
                    </div>
                  </div>
                  {editing ? (
                    <form noValidate onSubmit={submit}>
                      <fieldset disabled={locked} className="space-y-3">
                        <PlanningField
                          id={inputId}
                          label={"Minutos para " + label.toLowerCase()}
                          error={error}
                          hint="Entre 0 y 1440 minutos enteros. Dejar el campo vacío no guarda un cero."
                        >
                          <Input
                            autoFocus
                            id={inputId}
                            type="number"
                            min={0}
                            max={1440}
                            step={1}
                            value={editor.minutes}
                            onChange={(event) => {
                              setEditor({ ...editor, minutes: event.target.value });
                              setError("");
                            }}
                            aria-invalid={Boolean(error)}
                            aria-describedby={
                              inputId + "-hint" + (error ? " " + inputId + "-error" : "")
                            }
                          />
                        </PlanningField>
                        <div className="flex flex-wrap justify-end gap-2">
                          <Button
                            type="button"
                            variant="outline"
                            onClick={() => {
                              setEditor(null);
                              setError("");
                              save.reset();
                            }}
                          >
                            Cancelar
                          </Button>
                          <Button type="submit">
                            {save.isPending ? <Loader2 className="animate-spin" /> : null}Guardar{" "}
                            {label.toLowerCase()}
                          </Button>
                        </div>
                      </fieldset>
                    </form>
                  ) : null}
                </li>
              );
            })}
          </ul>
        </>
      )}
      <ConfirmPlanningDelete
        name={deleting ? isoDays[deleting.iso_weekday - 1].label : null}
        busy={locked}
        error={remove.isError ? remove.error.message : null}
        description="El día volverá a estar sin definir, no a cero. Las excepciones de fechas concretas no se eliminarán."
        onCancel={() => {
          setDeleting(null);
          remove.reset();
        }}
        onConfirm={() => {
          if (deleting && !locked) remove.mutate(deleting.iso_weekday);
        }}
      />
    </section>
  );
}
