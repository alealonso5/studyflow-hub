import type { ZodError } from "zod";

import { createExamSchema } from "../exams/validation";
import { createSubjectTopicSchema } from "../subject-topics/validation";

export type ExamFormValues = { name: string; exam_date: string; description: string };
export type TopicFormValues = {
  title: string;
  difficulty: string;
  importance: string;
  mastery_level: string;
};

export function parseExamForm(subjectId: string, values: ExamFormValues) {
  return createExamSchema.safeParse({
    subject_id: subjectId,
    name: values.name,
    exam_date: values.exam_date,
    description: values.description.trim() || null,
  });
}

export function parseTopicForm(subjectId: string, values: TopicFormValues) {
  return createSubjectTopicSchema.safeParse({
    subject_id: subjectId,
    title: values.title,
    difficulty: Number(values.difficulty),
    importance: Number(values.importance),
    mastery_level: values.mastery_level === "" ? null : Number(values.mastery_level),
  });
}

export function getFormErrors(error: ZodError): Record<string, string> {
  const errors: Record<string, string> = {};
  for (const issue of error.issues) {
    const field = String(issue.path[0] ?? "form");
    errors[field] ??= ["difficulty", "importance", "mastery_level"].includes(field)
      ? "Selecciona un valor entero entre 1 y 5."
      : issue.message;
  }
  return errors;
}

export function getPlanningError(error: unknown, operation: "save" | "delete" = "save"): string {
  const message = error instanceof Error ? error.message : "No se pudo completar la operación.";
  if (operation === "delete" && /foreign key|23503/i.test(message)) {
    return `No se puede eliminar: hay tareas vinculadas. Primero deben desvincularse; esta pantalla no modifica tareas. Detalle: ${message}`;
  }
  return message;
}
