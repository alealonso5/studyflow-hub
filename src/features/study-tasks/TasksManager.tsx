import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Edit3, Plus, Trash2 } from "lucide-react";
import { useState, type FormEvent } from "react";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Progress } from "@/components/ui/progress";
import { sortExams } from "../exams/presentation";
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
import {
  examsQueryOptions,
  plannerMutationKey,
  tasksQueryOptions,
  topicsQueryOptions,
} from "../planning/query-options";
import { sortTopics } from "../subject-topics/ordering";
import {
  getTaskError,
  getTaskRelationErrors,
  parseTaskForm,
  taskFormValues,
  type TaskFormValues,
} from "./form-inputs";
import { getRemainingTaskMinutes } from "./helpers";
import {
  getTaskProgressPercent,
  selectStudyTasks,
  taskStatusLabels,
  type TaskFilter,
  type TaskOrder,
} from "./presentation";
import { createStudyTask, deleteStudyTask, updateStudyTask } from "./study-tasks.api";
import { TaskForm, TaskSelect } from "./TaskForm";
import type { CreateStudyTaskInput, StudyTask } from "./types";

export function TasksManager({
  userId,
  subjectId,
  subjectName,
  busy,
}: {
  userId: string;
  subjectId: string;
  subjectName: string;
  busy: boolean;
}) {
  const client = useQueryClient();
  const options = tasksQueryOptions(userId, subjectId);
  const query = useQuery(options);
  const topicsQuery = useQuery(topicsQueryOptions(userId, subjectId));
  const examsQuery = useQuery(examsQueryOptions(userId));
  const topics = sortTopics(
    (topicsQuery.data ?? []).filter(
      (row) => row.user_id === userId && row.subject_id === subjectId,
    ),
  );
  const exams = sortExams(
    (examsQuery.data ?? []).filter((row) => row.user_id === userId && row.subject_id === subjectId),
  );
  const [editor, setEditor] = useState<{ id: string | null; values: TaskFormValues } | null>(null);
  const [advanced, setAdvanced] = useState(false);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [deleting, setDeleting] = useState<StudyTask | null>(null);
  const [notice, setNotice] = useState("");
  const [filter, setFilter] = useState<TaskFilter>("all");
  const [order, setOrder] = useState<TaskOrder>("deadline");
  const mutationKey = plannerMutationKey(userId, subjectId);
  const refresh = () => client.invalidateQueries({ queryKey: options.queryKey });
  const save = useMutation({
    mutationKey,
    mutationFn: ({ id, input }: { id: string | null; input: CreateStudyTaskInput }) => {
      const { subject_id: _subjectId, ...changes } = input;
      return id ? updateStudyTask(userId, id, changes) : createStudyTask(userId, input);
    },
    onSuccess: (_task, variables) => {
      setEditor(null);
      setFilter("all");
      setNotice(variables.id ? "Tarea actualizada." : "Tarea creada.");
    },
    onSettled: refresh,
  });
  const remove = useMutation({
    mutationKey,
    mutationFn: (id: string) => deleteStudyTask(userId, id),
    onSuccess: () => {
      setDeleting(null);
      setNotice("Tarea eliminada.");
    },
    onSettled: refresh,
  });
  const locked = busy || save.isPending || remove.isPending;
  const tasks = selectStudyTasks(query.data ?? [], userId, subjectId, filter, order);
  const allTasks = selectStudyTasks(query.data ?? [], userId, subjectId);

  function edit(task?: StudyTask) {
    save.reset();
    remove.reset();
    setNotice("");
    setErrors({});
    setAdvanced(Boolean(task));
    setEditor({ id: task?.id ?? null, values: taskFormValues(task) });
  }
  function change(field: keyof TaskFormValues, value: string) {
    setEditor(
      (current) => current && { ...current, values: { ...current.values, [field]: value } },
    );
    setErrors((current) => ({ ...current, [field]: "" }));
  }
  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!editor || locked) return;
    const parsed = parseTaskForm(subjectId, editor.values);
    if (!parsed.success) {
      setErrors(getFormErrors(parsed.error));
      setAdvanced(true);
      return;
    }
    const relationErrors = getTaskRelationErrors(userId, parsed.data, topics, exams);
    if (parsed.data.topic_id && !topicsQuery.isSuccess)
      relationErrors.topic_id =
        "Carga o reintenta la lista de temas antes de guardar este vínculo, o selecciona «Sin tema».";
    if (parsed.data.exam_id && !examsQuery.isSuccess)
      relationErrors.exam_id =
        "Carga o reintenta la lista de exámenes antes de guardar este vínculo, o selecciona «Sin examen».";
    if (Object.keys(relationErrors).length) {
      setErrors(relationErrors);
      setAdvanced(true);
      return;
    }
    setErrors({});
    save.mutate({ id: editor.id, input: parsed.data });
  }

  return (
    <section className="min-w-0 space-y-4" aria-label="Gestión de tareas">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-sm text-muted-foreground">
          Organiza el trabajo y registra tus minutos manualmente.
        </p>
        <Button
          type="button"
          size="sm"
          className="rounded-xl"
          disabled={locked || Boolean(editor) || !query.isSuccess}
          onClick={() => edit()}
        >
          <Plus />
          Nueva tarea
        </Button>
      </div>
      <PlanningNotice message={notice} />
      {query.isPending ? (
        <PlanningLoading />
      ) : query.isError ? (
        <PlanningError
          message={getTaskError(query.error)}
          onRetry={() => {
            void query.refetch();
          }}
        />
      ) : null}
      {editor && topicsQuery.isError ? (
        <PlanningError
          message={`No se pudieron cargar los temas. ${topicsQuery.error.message}`}
          onRetry={() => {
            void topicsQuery.refetch();
          }}
        />
      ) : null}
      {editor && examsQuery.isError ? (
        <PlanningError
          message={`No se pudieron cargar los exámenes. ${examsQuery.error.message}`}
          onRetry={() => {
            void examsQuery.refetch();
          }}
        />
      ) : null}
      {editor && save.isError ? (
        <PlanningError
          message={getTaskError(save.error)}
          retryLabel="Actualizar temas y exámenes"
          onRetry={
            /foreign key|23503/i.test(save.error.message)
              ? () => {
                  void topicsQuery.refetch();
                  void examsQuery.refetch();
                }
              : undefined
          }
        />
      ) : null}
      {editor ? (
        <TaskForm
          values={editor.values}
          errors={errors}
          editing={Boolean(editor.id)}
          disabled={locked}
          saving={save.isPending}
          subjectName={subjectName}
          topics={topics}
          exams={exams}
          topicsReady={topicsQuery.isSuccess}
          examsReady={examsQuery.isSuccess}
          advanced={advanced}
          onAdvancedChange={setAdvanced}
          onChange={change}
          onSubmit={submit}
          onCancel={() => {
            setEditor(null);
            save.reset();
            setErrors({});
          }}
        />
      ) : null}
      {query.isSuccess ? (
        <>
          <div className="grid min-w-0 gap-3 sm:grid-cols-2">
            <PlanningField id="tasks-filter" label="Filtrar por estado">
              <TaskSelect
                id="tasks-filter"
                value={filter}
                onChange={(value) => setFilter(value as TaskFilter)}
                disabled={locked}
                options={[
                  { value: "all", label: "Todos los estados" },
                  ...Object.entries(taskStatusLabels).map(([value, label]) => ({ value, label })),
                ]}
              />
            </PlanningField>
            <PlanningField id="tasks-order" label="Ordenar tareas">
              <TaskSelect
                id="tasks-order"
                value={order}
                onChange={(value) => setOrder(value as TaskOrder)}
                disabled={locked}
                options={[
                  { value: "deadline", label: "Fecha límite (más próxima)" },
                  { value: "importance", label: "Importancia (mayor primero)" },
                  { value: "created", label: "Creación (más antigua)" },
                ]}
              />
            </PlanningField>
          </div>
          <p className="text-xs text-muted-foreground" role="status">
            {tasks.length} de {allTasks.length} tareas
          </p>
          {!locked && tasks.length === 0 ? (
            <PlanningEmpty>
              {allTasks.length === 0
                ? "Todavía no hay tareas. Crea la primera con un título y su duración estimada; no necesitas tema ni examen."
                : "No hay tareas con este estado. Elige otro filtro para ver las demás."}
            </PlanningEmpty>
          ) : null}
          <ul className="space-y-3">
            {tasks.map((task) => {
              const percent = getTaskProgressPercent(task);
              const topic = topics.find((row) => row.id === task.topic_id);
              const exam = exams.find((row) => row.id === task.exam_id);
              return (
                <li
                  key={task.id}
                  className="space-y-3 rounded-2xl border border-border bg-card p-4"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0 space-y-2">
                      <h3 className="break-words font-semibold">{task.title}</h3>
                      <div className="flex flex-wrap gap-2">
                        <Badge variant={task.status === "completed" ? "default" : "secondary"}>
                          {taskStatusLabels[task.status]}
                        </Badge>
                        <Badge variant="outline">Importancia: {task.importance}/5</Badge>
                      </div>
                    </div>
                    <div className="flex shrink-0 gap-1">
                      <Button
                        type="button"
                        size="icon"
                        variant="ghost"
                        aria-label={`Editar tarea ${task.title}`}
                        disabled={locked || Boolean(editor)}
                        onClick={() => edit(task)}
                      >
                        <Edit3 />
                      </Button>
                      <Button
                        type="button"
                        size="icon"
                        variant="ghost"
                        aria-label={`Eliminar tarea ${task.title}`}
                        disabled={locked || Boolean(editor)}
                        onClick={() => {
                          remove.reset();
                          setDeleting(task);
                          setNotice("");
                        }}
                      >
                        <Trash2 />
                      </Button>
                    </div>
                  </div>
                  <dl className="grid grid-cols-3 gap-2 text-sm">
                    <div>
                      <dt className="text-xs text-muted-foreground">Estimados</dt>
                      <dd className="break-words">{task.estimated_minutes} min</dd>
                    </div>
                    <div>
                      <dt className="text-xs text-muted-foreground">Completados</dt>
                      <dd className="break-words">{task.completed_minutes} min</dd>
                    </div>
                    <div>
                      <dt className="text-xs text-muted-foreground">Pendientes</dt>
                      <dd className="break-words">{getRemainingTaskMinutes(task)} min</dd>
                    </div>
                  </dl>
                  <Progress
                    value={percent}
                    aria-valuenow={percent}
                    aria-valuemin={0}
                    aria-valuemax={100}
                    aria-label={`Trabajo registrado de ${task.title}`}
                    aria-valuetext={`${task.completed_minutes} de ${task.estimated_minutes} minutos estimados. Estado: ${taskStatusLabels[task.status]}.`}
                  />
                  <p className="text-xs text-muted-foreground">
                    {percent}% de la estimación registrado
                    {task.completed_minutes > task.estimated_minutes
                      ? " · Has superado la estimación."
                      : "."}
                  </p>
                  <div className="space-y-1 break-words text-sm text-muted-foreground">
                    <p>
                      Fecha límite:{" "}
                      {task.deadline ? (
                        <time dateTime={task.deadline}>{formatPlanningDate(task.deadline)}</time>
                      ) : (
                        "Sin fecha"
                      )}
                    </p>
                    <p>
                      Tema: {task.topic_id ? (topic?.title ?? "Vínculo no disponible") : "Sin tema"}
                    </p>
                    <p>
                      Examen:{" "}
                      {task.exam_id ? (exam?.name ?? "Vínculo no disponible") : "Sin examen"}
                    </p>
                  </div>
                </li>
              );
            })}
          </ul>
        </>
      ) : null}
      <ConfirmPlanningDelete
        name={deleting?.title ?? null}
        busy={locked}
        error={remove.isError ? getTaskError(remove.error) : null}
        description="Se eliminará solo esta tarea; su asignatura, tema y examen se conservan."
        onCancel={() => {
          setDeleting(null);
          remove.reset();
        }}
        onConfirm={() => {
          if (deleting && !locked) remove.mutate(deleting.id);
        }}
      />
    </section>
  );
}
