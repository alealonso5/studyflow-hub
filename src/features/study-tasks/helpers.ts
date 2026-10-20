import type { StudyTask } from "./types";

/** Derived workload only; completed minutes remain the cumulative source of truth. */
export function getRemainingTaskMinutes(
  task: Pick<StudyTask, "estimated_minutes" | "completed_minutes" | "status">,
): number {
  if (task.status === "completed" || task.status === "cancelled") return 0;
  return Math.max(task.estimated_minutes - task.completed_minutes, 0);
}
