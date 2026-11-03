import type { QueryClient, QueryKey } from "@tanstack/react-query";

const planningSources = new Set([
  "subjects",
  "exams",
  "subject-topics",
  "study-tasks",
  "study-availability",
  "availability-overrides",
]);
export function isPlanningSourceQuery(key: QueryKey, userId: string): boolean {
  return typeof key[0] === "string" && planningSources.has(key[0]) && key[1] === userId;
}
/** Conservative: invalidations and successful source refreshes may make the proposal old. */
export function observePlanningChanges(client: QueryClient, userId: string, onChange: () => void) {
  return client.getQueryCache().subscribe((event) => {
    if (
      event.type === "updated" &&
      isPlanningSourceQuery(event.query.queryKey, userId) &&
      (event.action.type === "invalidate" || event.action.type === "success")
    )
      onChange();
  });
}
export function isPreviewStale(
  generatedDate: string,
  selectedDate: string,
  generatedRevision: number,
  currentRevision: number,
) {
  return generatedDate !== selectedDate || generatedRevision !== currentRevision;
}
