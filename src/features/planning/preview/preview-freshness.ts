import type { QueryClient, QueryKey } from "@tanstack/react-query";
import type { PlanningSnapshot } from "./preview-data";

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
function sameRows(left: unknown, right: unknown): boolean {
  if (left === right) return true;
  if (!Array.isArray(left) || !Array.isArray(right)) return false;
  const expectedKeys =
    right[0] && typeof right[0] === "object" && !Array.isArray(right[0])
      ? Object.keys(right[0])
      : undefined;
  const ordered = (rows: unknown[]) =>
    [...rows].sort((a, b) => {
      const key = (row: unknown) =>
        row && typeof row === "object" && "id" in row ? String(row.id) : "";
      return key(a).localeCompare(key(b));
    });
  const canonical = (_key: string, value: unknown) =>
    value && typeof value === "object" && !Array.isArray(value)
      ? Object.fromEntries(
          Object.entries(value)
            .filter(([key]) => !expectedKeys || expectedKeys.includes(key))
            .sort(([a], [b]) => a.localeCompare(b)),
        )
      : value;
  return JSON.stringify(ordered(left), canonical) === JSON.stringify(ordered(right), canonical);
}
/** Compare the query's scope with the already-read snapshot, not cache timestamps. */
function matchesSnapshot(
  key: QueryKey,
  data: unknown,
  snapshot: PlanningSnapshot,
): boolean | undefined {
  if (!Array.isArray(data)) return undefined;
  const subjectId = typeof key[2] === "string" ? key[2] : undefined;
  switch (key[0]) {
    case "subjects":
      return sameRows(data, snapshot.subjects);
    case "exams":
      return sameRows(
        data,
        snapshot.exams.filter((row) => !subjectId || row.subject_id === subjectId),
      );
    case "subject-topics":
      return sameRows(
        data,
        snapshot.topics.filter((row) => !subjectId || row.subject_id === subjectId),
      );
    case "study-tasks":
      return sameRows(
        data,
        snapshot.tasks.filter((row) => !subjectId || row.subject_id === subjectId),
      );
    case "study-availability":
      return sameRows(data, snapshot.weekly);
    case "availability-overrides": {
      if (typeof key[2] !== "string" || typeof key[3] !== "string") return undefined;
      const start = key[2] > snapshot.startDate ? key[2] : snapshot.startDate;
      const end = key[3] < snapshot.endDate ? key[3] : snapshot.endDate;
      const inRange = (row: { availability_date: string }) =>
        row.availability_date >= start && row.availability_date <= end;
      return sameRows(data.filter(inRange), snapshot.overrides.filter(inRange));
    }
    default:
      return undefined;
  }
}
/** Invalidations are change signals; equal successful reads are only cache refreshes. */
export function observePlanningChanges(
  client: QueryClient,
  userId: string,
  onChange: () => void,
  getSnapshot: () => PlanningSnapshot | null = () => null,
) {
  const previous = new Map(
    client
      .getQueryCache()
      .getAll()
      .map((query) => [query.queryHash, query.state.data]),
  );
  return client.getQueryCache().subscribe((event) => {
    if (event.type === "removed") {
      previous.delete(event.query.queryHash);
      return;
    }
    if (event.type !== "updated" || !isPlanningSourceQuery(event.query.queryKey, userId)) return;
    if (event.action.type === "invalidate") {
      onChange();
      return;
    }
    if (event.action.type !== "success") return;
    const data = event.query.state.data;
    const old = previous.get(event.query.queryHash);
    previous.set(event.query.queryHash, data);
    const snapshot = getSnapshot();
    const matches =
      snapshot?.userId === userId
        ? matchesSnapshot(event.query.queryKey, data, snapshot)
        : undefined;
    if (matches === true || (matches === undefined && sameRows(old, data))) return;
    onChange();
  });
}
export function observePlanningPresence(
  windowTarget: Pick<Window, "addEventListener" | "removeEventListener">,
  documentTarget: Pick<Document, "addEventListener" | "removeEventListener" | "visibilityState">,
  onPossibleExternalChange: () => void,
) {
  const focus = () => onPossibleExternalChange();
  const visible = () => {
    if (documentTarget.visibilityState === "visible") onPossibleExternalChange();
  };
  windowTarget.addEventListener("focus", focus);
  documentTarget.addEventListener("visibilitychange", visible);
  return () => {
    windowTarget.removeEventListener("focus", focus);
    documentTarget.removeEventListener("visibilitychange", visible);
  };
}
export class PreviewChangedDuringGenerationError extends Error {
  constructor() {
    super(
      "Los datos han cambiado mientras preparábamos la semana. Espera a que termine el guardado y vuelve a generar.",
    );
    this.name = "PreviewChangedDuringGenerationError";
  }
}
/** One instance per mounted user's workspace. No grace periods or blanket resets. */
export function createPreviewFreshness(onChange: (revision: number) => void) {
  let revision = 0,
    sourceRevision = 0,
    generating = false;
  const markSourceChanged = () => {
    sourceRevision++;
    onChange(++revision);
  };
  const markPossibleExternalChange = () => {
    if (!generating) onChange(++revision);
  };
  return {
    markSourceChanged,
    markPossibleExternalChange,
    async generate<T>(read: () => Promise<T>): Promise<{ preview: T; revision: number }> {
      generating = true;
      try {
        for (let attempt = 0; attempt < 3; attempt++) {
          const before = sourceRevision;
          const preview = await read();
          if (before === sourceRevision) return { preview, revision };
        }
        throw new PreviewChangedDuringGenerationError();
      } finally {
        generating = false;
      }
    },
  };
}
export function isPreviewStale(
  generatedDate: string,
  selectedDate: string,
  generatedRevision: number,
  currentRevision: number,
) {
  return generatedDate !== selectedDate || generatedRevision !== currentRevision;
}
