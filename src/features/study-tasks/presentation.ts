import type { StudyTask, StudyTaskStatus } from "./types";

export const taskStatusLabels: Record<StudyTaskStatus, string> = {
  pending: "Pendiente",
  in_progress: "En progreso",
  completed: "Completada",
  cancelled: "Cancelada",
};

export type TaskFilter = "all" | StudyTaskStatus;
export type TaskOrder = "deadline" | "importance" | "created";

export function selectStudyTasks(
  tasks: StudyTask[],
  userId: string,
  subjectId: string,
  filter: TaskFilter = "all",
  order: TaskOrder = "deadline",
): StudyTask[] {
  const compare = (a: string, b: string) => (a < b ? -1 : a > b ? 1 : 0);
  const deadline = (a: StudyTask, b: StudyTask) =>
    compare(a.deadline ?? "9999-99-99", b.deadline ?? "9999-99-99");
  return tasks
    .filter(
      (task) =>
        task.user_id === userId &&
        task.subject_id === subjectId &&
        (filter === "all" || task.status === filter),
    )
    .sort((a, b) => {
      const primary =
        order === "importance"
          ? b.importance - a.importance || deadline(a, b)
          : order === "deadline"
            ? deadline(a, b)
            : 0;
      return primary || compare(a.created_at, b.created_at) || compare(a.id, b.id);
    });
}

/** Recorded work compared with the estimate; status is independent of this ratio. */
export function getTaskProgressPercent(
  task: Pick<StudyTask, "estimated_minutes" | "completed_minutes">,
) {
  return Math.min(
    100,
    Math.max(0, Math.round((task.completed_minutes / task.estimated_minutes) * 100)),
  );
}
