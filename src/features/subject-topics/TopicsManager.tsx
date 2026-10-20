import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ArrowDown, ArrowUp, Edit3, Loader2, Plus, Trash2 } from "lucide-react";
import { useState, type FormEvent } from "react";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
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
  parseTopicForm,
  type TopicFormValues,
} from "../planning/form-inputs";
import { plannerMutationKey, topicsQueryOptions } from "../planning/query-options";
import {
  getNextTopicPosition,
  moveSubjectTopic,
  sortTopics,
  type TopicDirection,
} from "./ordering";
import { createSubjectTopic, deleteSubjectTopic, updateSubjectTopic } from "./subject-topics.api";
import type { CreateSubjectTopicInput, SubjectTopic } from "./types";

const ratingFields = [
  {
    key: "difficulty",
    label: "Dificultad",
    hint: "Cuánto esfuerzo requiere: 1 fácil, 5 muy difícil.",
  },
  {
    key: "importance",
    label: "Importancia",
    hint: "Qué peso tiene en la asignatura: 1 bajo, 5 muy alto.",
  },
  {
    key: "mastery_level",
    label: "Dominio (opcional)",
    hint: "Cuánto lo comprendes ahora: 1 inicial, 5 sólido.",
  },
] as const;

export function TopicsManager({
  userId,
  subjectId,
  busy,
}: {
  userId: string;
  subjectId: string;
  busy: boolean;
}) {
  const client = useQueryClient();
  const options = topicsQueryOptions(userId, subjectId);
  const query = useQuery(options);
  const [editor, setEditor] = useState<{ id: string | null; values: TopicFormValues } | null>(null);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [deleting, setDeleting] = useState<SubjectTopic | null>(null);
  const [notice, setNotice] = useState("");
  const mutationKey = plannerMutationKey(userId, subjectId);
  const refresh = () => client.invalidateQueries({ queryKey: options.queryKey });
  const topics = sortTopics(
    (query.data ?? []).filter(
      (topic) => topic.user_id === userId && topic.subject_id === subjectId,
    ),
  );
  const save = useMutation({
    mutationKey,
    mutationFn: ({ id, input }: { id: string | null; input: CreateSubjectTopicInput }) => {
      const { subject_id: _subjectId, ...changes } = input;
      return id
        ? updateSubjectTopic(userId, id, changes)
        : createSubjectTopic(userId, { ...input, position: getNextTopicPosition(topics) });
    },
    onSuccess: (_topic, variables) => {
      setEditor(null);
      setNotice(variables.id ? "Tema actualizado." : "Tema creado.");
    },
    onSettled: refresh,
  });
  const remove = useMutation({
    mutationKey,
    mutationFn: (id: string) => deleteSubjectTopic(userId, id),
    onSuccess: () => {
      setDeleting(null);
      setNotice("Tema eliminado.");
    },
    onSettled: refresh,
  });
  const move = useMutation({
    mutationKey,
    mutationFn: ({ id, direction }: { id: string; direction: TopicDirection }) =>
      moveSubjectTopic(userId, subjectId, topics, id, direction),
    onSuccess: () => setNotice("Orden del temario actualizado."),
    onSettled: refresh,
  });

  function edit(topic?: SubjectTopic) {
    save.reset();
    move.reset();
    setErrors({});
    setNotice("");
    setEditor({
      id: topic?.id ?? null,
      values: {
        title: topic?.title ?? "",
        difficulty: String(topic?.difficulty ?? 3),
        importance: String(topic?.importance ?? 3),
        mastery_level: topic?.mastery_level == null ? "" : String(topic.mastery_level),
      },
    });
  }
  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!editor || busy || save.isPending) return;
    const result = parseTopicForm(subjectId, editor.values);
    if (!result.success) {
      setErrors(getFormErrors(result.error));
      return;
    }
    setErrors({});
    save.mutate({ id: editor.id, input: result.data });
  }
  function change(field: keyof TopicFormValues, value: string) {
    setEditor(
      (current) => current && { ...current, values: { ...current.values, [field]: value } },
    );
    setErrors((current) => ({ ...current, [field]: "" }));
  }

  return (
    <section className="space-y-4" aria-label="Gestión del temario">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-sm text-muted-foreground">
          Organiza temas; el dominio no cambia el progreso de la asignatura.
        </p>
        <Button
          type="button"
          size="sm"
          className="rounded-xl"
          disabled={busy || Boolean(editor) || !query.isSuccess}
          onClick={() => edit()}
        >
          <Plus />
          Nuevo tema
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
      {move.isError ? (
        <PlanningError
          message={getPlanningError(move.error)}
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
          <h3 className="font-semibold">{editor.id ? "Editar tema" : "Nuevo tema"}</h3>
          {save.isError ? <PlanningError message={getPlanningError(save.error)} /> : null}
          <fieldset disabled={busy} className="space-y-4">
            <PlanningField id="topic-title" label="Nombre del tema" error={errors.title}>
              <Input
                autoFocus
                id="topic-title"
                value={editor.values.title}
                onChange={(event) => change("title", event.target.value)}
                aria-invalid={Boolean(errors.title)}
                aria-describedby={errors.title ? "topic-title-error" : undefined}
              />
            </PlanningField>
            <div className="grid gap-4 sm:grid-cols-3">
              {ratingFields.map((field) => (
                <PlanningField
                  key={field.key}
                  id={`topic-${field.key}`}
                  label={field.label}
                  hint={field.hint}
                  error={errors[field.key]}
                >
                  <Select
                    value={editor.values[field.key] || "unknown"}
                    disabled={busy}
                    onValueChange={(value) => change(field.key, value === "unknown" ? "" : value)}
                  >
                    <SelectTrigger
                      id={`topic-${field.key}`}
                      aria-invalid={Boolean(errors[field.key])}
                      aria-describedby={`topic-${field.key}-hint${errors[field.key] ? ` topic-${field.key}-error` : ""}`}
                    >
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      {field.key === "mastery_level" ? (
                        <SelectItem value="unknown">Sin evaluar</SelectItem>
                      ) : null}
                      {[1, 2, 3, 4, 5].map((value) => (
                        <SelectItem key={value} value={String(value)}>
                          {value} / 5
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </PlanningField>
              ))}
            </div>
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
                {save.isPending ? <Loader2 className="animate-spin" /> : null}Guardar tema
              </Button>
            </div>
          </fieldset>
        </form>
      ) : null}
      {query.isSuccess && !busy && topics.length === 0 ? (
        <PlanningEmpty>
          El temario está vacío. Añade tu primer tema; después podrás ajustar sus valoraciones y su
          orden.
        </PlanningEmpty>
      ) : null}
      {query.isSuccess && topics.length > 0 ? (
        <>
          <p className="text-xs text-muted-foreground">
            Usa las flechas para subir o bajar un tema. Dificultad = esfuerzo; importancia = peso;
            dominio = comprensión actual.
          </p>
          <ol className="space-y-3">
            {topics.map((topic, index) => (
              <li key={topic.id} className="rounded-2xl border border-border bg-card p-4">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <h3 className="min-w-0 flex-1 break-words font-semibold">
                    <span className="mr-2 text-muted-foreground">{index + 1}.</span>
                    {topic.title}
                  </h3>
                  <div className="flex shrink-0 gap-1">
                    <Button
                      type="button"
                      size="icon"
                      variant="ghost"
                      aria-label={`Subir tema ${topic.title}`}
                      disabled={busy || Boolean(editor) || index === 0}
                      onClick={() => {
                        setNotice("");
                        move.mutate({ id: topic.id, direction: "up" });
                      }}
                    >
                      <ArrowUp />
                    </Button>
                    <Button
                      type="button"
                      size="icon"
                      variant="ghost"
                      aria-label={`Bajar tema ${topic.title}`}
                      disabled={busy || Boolean(editor) || index === topics.length - 1}
                      onClick={() => {
                        setNotice("");
                        move.mutate({ id: topic.id, direction: "down" });
                      }}
                    >
                      <ArrowDown />
                    </Button>
                    <Button
                      type="button"
                      size="icon"
                      variant="ghost"
                      aria-label={`Editar tema ${topic.title}`}
                      disabled={busy || Boolean(editor)}
                      onClick={() => edit(topic)}
                    >
                      <Edit3 />
                    </Button>
                    <Button
                      type="button"
                      size="icon"
                      variant="ghost"
                      aria-label={`Eliminar tema ${topic.title}`}
                      disabled={busy || Boolean(editor)}
                      onClick={() => {
                        remove.reset();
                        setDeleting(topic);
                        setNotice("");
                      }}
                    >
                      <Trash2 />
                    </Button>
                  </div>
                </div>
                <dl className="mt-3 flex flex-wrap gap-x-5 gap-y-2 text-xs text-muted-foreground">
                  <div>
                    <dt className="inline">Dificultad: </dt>
                    <dd className="inline font-semibold text-foreground">{topic.difficulty}/5</dd>
                  </div>
                  <div>
                    <dt className="inline">Importancia: </dt>
                    <dd className="inline font-semibold text-foreground">{topic.importance}/5</dd>
                  </div>
                  <div>
                    <dt className="inline">Dominio: </dt>
                    <dd className="inline font-semibold text-foreground">
                      {topic.mastery_level == null ? "Sin evaluar" : `${topic.mastery_level}/5`}
                    </dd>
                  </div>
                </dl>
              </li>
            ))}
          </ol>
        </>
      ) : null}
      <ConfirmPlanningDelete
        name={deleting?.title ?? null}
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
