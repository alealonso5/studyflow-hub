import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { CalendarClock, Edit3, Loader2, Plus, Trash2 } from "lucide-react";
import { useState, type FormEvent } from "react";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { formatPlanningDate } from "../planning/civil-dates";
import {
  ConfirmPlanningDelete,
  PlanningEmpty,
  PlanningError,
  PlanningField,
  PlanningLoading,
  PlanningNotice,
} from "../planning/components/PlanningFeedback";
import {
  getFormErrors,
  getPlanningError,
  parseExamForm,
  type ExamFormValues,
} from "../planning/form-inputs";
import { examsQueryOptions, plannerMutationKey } from "../planning/query-options";
import { createExam, deleteExam, updateExam } from "./exams.api";
import { getExamTiming, sortExams } from "./presentation";
import type { CreateExamInput, Exam } from "./types";

export function ExamsManager({
  userId,
  subjectId,
  today,
  busy,
}: {
  userId: string;
  subjectId: string;
  today: string;
  busy: boolean;
}) {
  const client = useQueryClient();
  const options = examsQueryOptions(userId);
  const query = useQuery(options);
  const [editor, setEditor] = useState<{ id: string | null; values: ExamFormValues } | null>(null);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [deleting, setDeleting] = useState<Exam | null>(null);
  const [notice, setNotice] = useState("");
  const mutationKey = plannerMutationKey(userId, subjectId);
  const refresh = () => client.invalidateQueries({ queryKey: options.queryKey });
  const save = useMutation({
    mutationKey,
    mutationFn: ({ id, input }: { id: string | null; input: CreateExamInput }) => {
      const { subject_id: _subjectId, ...changes } = input;
      return id ? updateExam(userId, id, changes) : createExam(userId, input);
    },
    onSuccess: (_exam, variables) => {
      setEditor(null);
      setNotice(variables.id ? "Examen actualizado." : "Examen creado.");
    },
    onSettled: refresh,
  });
  const remove = useMutation({
    mutationKey,
    mutationFn: (id: string) => deleteExam(userId, id),
    onSuccess: () => {
      setDeleting(null);
      setNotice("Examen eliminado.");
    },
    onSettled: refresh,
  });

  const exams = sortExams(
    (query.data ?? []).filter((exam) => exam.subject_id === subjectId && exam.user_id === userId),
  );
  const upcoming = exams.filter((exam) => getExamTiming(exam.exam_date, today) !== "past");
  const past = exams.filter((exam) => getExamTiming(exam.exam_date, today) === "past");
  const sections = [
    { label: "Próximos y hoy", records: upcoming },
    { label: "Pasados", records: past },
  ];

  function edit(exam?: Exam) {
    save.reset();
    remove.reset();
    setNotice("");
    setErrors({});
    setEditor({
      id: exam?.id ?? null,
      values: {
        name: exam?.name ?? "",
        exam_date: exam?.exam_date ?? "",
        description: exam?.description ?? "",
      },
    });
  }
  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!editor || busy || save.isPending) return;
    const result = parseExamForm(subjectId, editor.values);
    if (!result.success) {
      setErrors(getFormErrors(result.error));
      return;
    }
    setErrors({});
    save.mutate({ id: editor.id, input: result.data });
  }
  function change(field: keyof ExamFormValues, value: string) {
    setEditor(
      (current) => current && { ...current, values: { ...current.values, [field]: value } },
    );
    setErrors((current) => ({ ...current, [field]: "" }));
  }

  return (
    <section className="space-y-4" aria-label="Gestión de exámenes">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-sm text-muted-foreground">
          Fechas de esta asignatura, ordenadas por fecha en cada sección.
        </p>
        <Button
          type="button"
          size="sm"
          className="rounded-xl"
          disabled={busy || Boolean(editor) || !query.isSuccess}
          onClick={() => edit()}
        >
          <Plus />
          Nuevo examen
        </Button>
      </div>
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
      ) : null}
      {editor ? (
        <form
          onSubmit={submit}
          noValidate
          className="space-y-4 rounded-2xl border border-border bg-muted/20 p-4"
        >
          <h3 className="font-semibold">{editor.id ? "Editar examen" : "Nuevo examen"}</h3>
          {save.isError ? <PlanningError message={getPlanningError(save.error)} /> : null}
          <fieldset disabled={busy} className="space-y-4">
            <PlanningField id="exam-name" label="Nombre" error={errors.name}>
              <Input
                autoFocus
                id="exam-name"
                value={editor.values.name}
                onChange={(event) => change("name", event.target.value)}
                aria-invalid={Boolean(errors.name)}
                aria-describedby={errors.name ? "exam-name-error" : undefined}
                placeholder="Nombre del examen"
              />
            </PlanningField>
            <PlanningField id="exam-date" label="Fecha" error={errors.exam_date}>
              <Input
                id="exam-date"
                type="date"
                value={editor.values.exam_date}
                onChange={(event) => change("exam_date", event.target.value)}
                aria-invalid={Boolean(errors.exam_date)}
                aria-describedby={errors.exam_date ? "exam-date-error" : undefined}
              />
            </PlanningField>
            <PlanningField
              id="exam-description"
              label="Descripción (opcional)"
              error={errors.description}
            >
              <Textarea
                id="exam-description"
                rows={3}
                value={editor.values.description}
                onChange={(event) => change("description", event.target.value)}
              />
            </PlanningField>
            <div className="flex flex-wrap justify-end gap-2">
              <Button
                type="button"
                variant="outline"
                onClick={() => {
                  setEditor(null);
                  save.reset();
                }}
              >
                Cancelar
              </Button>
              <Button type="submit">
                {save.isPending ? <Loader2 className="animate-spin" /> : null}Guardar examen
              </Button>
            </div>
          </fieldset>
        </form>
      ) : null}
      {query.isSuccess && !busy && exams.length === 0 ? (
        <PlanningEmpty>
          No hay exámenes todavía. Añade el primero con su fecha para organizar esta asignatura.
        </PlanningEmpty>
      ) : null}
      {query.isSuccess
        ? sections.map(({ label, records }) => {
            if (!records.length) return null;
            return (
              <div key={label} className="space-y-3">
                <h3 className="text-sm font-semibold">
                  {label} ({records.length})
                </h3>
                <ul className="space-y-3">
                  {records.map((exam) => {
                    const timing = getExamTiming(exam.exam_date, today);
                    return (
                      <li key={exam.id} className="rounded-2xl border border-border bg-card p-4">
                        <div className="flex items-start justify-between gap-3">
                          <div className="min-w-0 space-y-2">
                            <h4 className="break-words font-semibold">{exam.name}</h4>
                            <div className="flex flex-wrap items-center gap-2 text-sm text-muted-foreground">
                              <CalendarClock className="size-4" />
                              <time dateTime={exam.exam_date}>
                                {formatPlanningDate(exam.exam_date)}
                              </time>
                              <Badge variant={timing === "past" ? "secondary" : "outline"}>
                                {timing === "today"
                                  ? "Hoy"
                                  : timing === "past"
                                    ? "Pasado"
                                    : "Próximo"}
                              </Badge>
                            </div>
                          </div>
                          <div className="flex shrink-0 gap-1">
                            <Button
                              type="button"
                              size="icon"
                              variant="ghost"
                              aria-label={`Editar examen ${exam.name}`}
                              disabled={busy || Boolean(editor)}
                              onClick={() => edit(exam)}
                            >
                              <Edit3 />
                            </Button>
                            <Button
                              type="button"
                              size="icon"
                              variant="ghost"
                              aria-label={`Eliminar examen ${exam.name}`}
                              disabled={busy || Boolean(editor)}
                              onClick={() => {
                                remove.reset();
                                setDeleting(exam);
                                setNotice("");
                              }}
                            >
                              <Trash2 />
                            </Button>
                          </div>
                        </div>
                        {exam.description ? (
                          <p className="mt-3 whitespace-pre-wrap break-words text-sm text-muted-foreground">
                            {exam.description}
                          </p>
                        ) : null}
                      </li>
                    );
                  })}
                </ul>
              </div>
            );
          })
        : null}
      <ConfirmPlanningDelete
        name={deleting?.name ?? null}
        busy={busy}
        error={remove.isError ? getPlanningError(remove.error, "delete") : null}
        onCancel={() => {
          setDeleting(null);
          remove.reset();
        }}
        onConfirm={() => {
          if (deleting && !busy && !remove.isPending) remove.mutate(deleting.id);
        }}
      />
    </section>
  );
}
