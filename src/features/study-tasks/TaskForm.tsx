import type { FormEvent } from "react";
import { ChevronDown, Loader2 } from "lucide-react";

import { Button } from "@/components/ui/button";
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import type { Exam } from "../exams/types";
import { formatPlanningDate } from "../planning/civil-dates";
import { PlanningField } from "../planning/components/PlanningFeedback";
import type { SubjectTopic } from "../subject-topics/types";
import type { TaskFormValues } from "./form-inputs";
import { taskStatusLabels } from "./presentation";

export function TaskSelect({
  id,
  value,
  onChange,
  options,
  disabled,
  error,
}: {
  id: string;
  value: string;
  onChange: (value: string) => void;
  options: { value: string; label: string }[];
  disabled?: boolean;
  error?: string;
}) {
  return (
    <Select value={value} onValueChange={onChange} disabled={disabled}>
      <SelectTrigger
        id={id}
        aria-invalid={Boolean(error)}
        aria-describedby={error ? `${id}-error` : undefined}
      >
        <SelectValue />
      </SelectTrigger>
      <SelectContent>
        {options.map((option) => (
          <SelectItem key={option.value} value={option.value}>
            {option.label}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}

export function TaskForm({
  values,
  errors,
  editing,
  disabled,
  saving,
  subjectName,
  topics,
  exams,
  topicsReady,
  examsReady,
  advanced,
  onAdvancedChange,
  onChange,
  onSubmit,
  onCancel,
}: {
  values: TaskFormValues;
  errors: Record<string, string>;
  editing: boolean;
  disabled: boolean;
  saving: boolean;
  subjectName: string;
  topics: SubjectTopic[];
  exams: Exam[];
  topicsReady: boolean;
  examsReady: boolean;
  advanced: boolean;
  onAdvancedChange: (open: boolean) => void;
  onChange: (field: keyof TaskFormValues, value: string) => void;
  onSubmit: (event: FormEvent<HTMLFormElement>) => void;
  onCancel: () => void;
}) {
  function input(
    field: "title" | "estimated_minutes" | "completed_minutes" | "deadline",
    label: string,
    type = "text",
    hint?: string,
  ) {
    const id = `task-${field}`;
    return (
      <PlanningField id={id} label={label} error={errors[field]} hint={hint}>
        <Input
          id={id}
          type={type}
          autoFocus={field === "title"}
          value={values[field]}
          min={field === "estimated_minutes" ? 1 : field === "completed_minutes" ? 0 : undefined}
          step={type === "number" ? 1 : undefined}
          onChange={(event) => onChange(field, event.target.value)}
          aria-invalid={Boolean(errors[field])}
          aria-describedby={
            [hint ? `${id}-hint` : "", errors[field] ? `${id}-error` : ""]
              .filter(Boolean)
              .join(" ") || undefined
          }
        />
      </PlanningField>
    );
  }
  const associations = [
    {
      field: "topic_id" as const,
      label: "Tema (opcional)",
      none: "Sin tema",
      ready: topicsReady,
      options: topics.map((topic) => ({ value: topic.id, label: topic.title })),
    },
    {
      field: "exam_id" as const,
      label: "Examen (opcional)",
      none: "Sin examen",
      ready: examsReady,
      options: exams.map((exam) => ({
        value: exam.id,
        label: `${exam.name} · ${formatPlanningDate(exam.exam_date)}`,
      })),
    },
  ];
  return (
    <form
      noValidate
      onSubmit={onSubmit}
      className="space-y-4 rounded-2xl border border-border bg-muted/20 p-4"
    >
      <h3 className="font-semibold">{editing ? "Editar tarea" : "Nueva tarea"}</h3>
      <p className="break-words text-sm text-muted-foreground">Asignatura: {subjectName}</p>
      <fieldset disabled={disabled} className="min-w-0 space-y-4">
        {input("title", "Título")}
        {input("estimated_minutes", "Duración estimada (minutos)", "number")}
        {editing
          ? input(
              "completed_minutes",
              "Minutos completados",
              "number",
              "Total acumulado registrado manualmente; puede superar la estimación. No se suma al valor anterior.",
            )
          : null}
        {editing ? (
          <PlanningField id="task-status" label="Estado" error={errors.status}>
            <TaskSelect
              id="task-status"
              value={values.status}
              onChange={(value) => onChange("status", value)}
              disabled={disabled}
              error={errors.status}
              options={Object.entries(taskStatusLabels).map(([value, label]) => ({ value, label }))}
            />
          </PlanningField>
        ) : null}
        <Collapsible open={advanced} onOpenChange={onAdvancedChange}>
          <CollapsibleTrigger asChild>
            <Button
              type="button"
              variant="ghost"
              className="max-w-full whitespace-normal text-left"
              disabled={disabled}
            >
              <ChevronDown className="shrink-0" />
              {advanced ? "Ocultar detalles" : "Añadir detalles y progreso (opcional)"}
            </Button>
          </CollapsibleTrigger>
          <CollapsibleContent className="space-y-4 pt-4">
            {!editing ? (
              <>
                {input(
                  "completed_minutes",
                  "Minutos completados",
                  "number",
                  "Total acumulado manual. Por defecto, 0 minutos.",
                )}
                <PlanningField id="task-status" label="Estado" error={errors.status}>
                  <TaskSelect
                    id="task-status"
                    value={values.status}
                    onChange={(value) => onChange("status", value)}
                    disabled={disabled}
                    error={errors.status}
                    options={Object.entries(taskStatusLabels).map(([value, label]) => ({
                      value,
                      label,
                    }))}
                  />
                </PlanningField>
              </>
            ) : null}
            <PlanningField
              id="task-importance"
              label="Importancia académica"
              error={errors.importance}
              hint="De 1 (menor peso) a 5 (mayor peso). Por defecto, 3."
            >
              <TaskSelect
                id="task-importance"
                value={values.importance}
                onChange={(value) => onChange("importance", value)}
                disabled={disabled}
                error={errors.importance}
                options={[1, 2, 3, 4, 5].map((value) => ({
                  value: String(value),
                  label: String(value),
                }))}
              />
            </PlanningField>
            {input("deadline", "Fecha límite (opcional)", "date")}
            {associations.map(({ field, label, none, ready, options }) => {
              const missing =
                values[field] &&
                (!ready || !options.some((option) => option.value === values[field]));
              return (
                <PlanningField
                  key={field}
                  id={`task-${field}`}
                  label={label}
                  error={errors[field]}
                  hint={
                    !ready
                      ? "Lista no disponible todavía. Puedes dejar la tarea sin vincular; reintenta la carga para elegir un registro."
                      : undefined
                  }
                >
                  <TaskSelect
                    id={`task-${field}`}
                    value={values[field] || "none"}
                    onChange={(value) => onChange(field, value === "none" ? "" : value)}
                    disabled={disabled}
                    error={errors[field]}
                    options={[
                      { value: "none", label: none },
                      ...(missing
                        ? [
                            {
                              value: values[field],
                              label:
                                "Vínculo actual no disponible (no se cambiará automáticamente)",
                            },
                          ]
                        : []),
                      ...(ready ? options : []),
                    ]}
                  />
                </PlanningField>
              );
            })}
          </CollapsibleContent>
        </Collapsible>
        <p className="text-xs text-muted-foreground">
          El estado y los minutos se registran por separado. Completar o cancelar deja el trabajo
          pendiente a cero sin alterar los minutos registrados.
        </p>
        <div className="flex flex-wrap justify-end gap-2">
          <Button type="button" variant="outline" onClick={onCancel}>
            Cancelar
          </Button>
          <Button type="submit">
            {saving ? <Loader2 className="animate-spin" /> : null}Guardar tarea
          </Button>
        </div>
      </fieldset>
    </form>
  );
}
