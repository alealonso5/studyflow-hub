import type { Exam } from "../exams/types";
import type { SubjectTopic } from "../subject-topics/types";
import type { CreateStudyTaskInput, StudyTask } from "./types";
import { createStudyTaskSchema } from "./validation";

export type TaskFormValues = {
  title: string;
  estimated_minutes: string;
  completed_minutes: string;
  importance: string;
  deadline: string;
  status: string;
  topic_id: string;
  exam_id: string;
};

export function taskFormValues(task?: StudyTask): TaskFormValues {
  return {
    title: task?.title ?? "",
    estimated_minutes: task ? String(task.estimated_minutes) : "",
    completed_minutes: String(task?.completed_minutes ?? 0),
    importance: String(task?.importance ?? 3),
    deadline: task?.deadline ?? "",
    status: task?.status ?? "pending",
    topic_id: task?.topic_id ?? "",
    exam_id: task?.exam_id ?? "",
  };
}

export function parseTaskForm(subjectId: string, values: TaskFormValues) {
  // Blank numbers must not silently become zero through Number("").
  const number = (value: string) => (value.trim() === "" ? Number.NaN : Number(value));
  return createStudyTaskSchema.safeParse(
    {
      subject_id: subjectId,
      title: values.title,
      estimated_minutes: number(values.estimated_minutes),
      completed_minutes: number(values.completed_minutes),
      importance: number(values.importance),
      deadline: values.deadline || null,
      status: values.status,
      topic_id: values.topic_id || null,
      exam_id: values.exam_id || null,
    },
    {
      errorMap: (issue, context) => {
        const field = issue.path[0];
        if (field === "estimated_minutes")
          return { message: "Introduce minutos enteros entre 1 y 2147483647." };
        if (field === "completed_minutes")
          return { message: "Introduce minutos enteros entre 0 y 2147483647." };
        return { message: context.defaultError };
      },
    },
  );
}

export function getTaskRelationErrors(
  userId: string,
  input: CreateStudyTaskInput,
  topics: SubjectTopic[],
  exams: Exam[],
): Record<string, string> {
  const errors: Record<string, string> = {};
  if (
    input.topic_id &&
    !topics.some(
      (row) =>
        row.id === input.topic_id && row.user_id === userId && row.subject_id === input.subject_id,
    )
  )
    errors.topic_id = "El tema ya no está disponible en esta asignatura. Elige otro o «Sin tema».";
  if (
    input.exam_id &&
    !exams.some(
      (row) =>
        row.id === input.exam_id && row.user_id === userId && row.subject_id === input.subject_id,
    )
  )
    errors.exam_id =
      "El examen ya no está disponible en esta asignatura. Elige otro o «Sin examen».";
  return errors;
}

export function getTaskError(error: unknown): string {
  const message = error instanceof Error ? error.message : "No se pudo completar la operación.";
  return /foreign key|23503/i.test(message)
    ? `No se pudo guardar la relación: comprueba que la asignatura, el tema y el examen siguen existiendo y te pertenecen. Actualiza las listas antes de volver a guardar. Detalle: ${message}`
    : message;
}
